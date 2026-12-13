package dev.salamiclient.gametest;

import com.google.gson.JsonObject;
import dev.salamiclient.friends.AudioDevices;
import dev.salamiclient.friends.CallAudio;
import dev.salamiclient.friends.CallCodec;
import dev.salamiclient.friends.CallJitterBuffer;
import dev.salamiclient.friends.CallMachine;
import dev.salamiclient.friends.CallProtocol;
import dev.salamiclient.friends.CallSocket;
import dev.salamiclient.friends.Calls;
import dev.salamiclient.gui.CallOverlay;
import dev.salamiclient.gui.FriendsScreen;
import dev.salamiclient.gui.ModSettingsScreen;
import dev.salamiclient.modules.social.FriendsModule;
import dev.salamiclient.setting.DeviceSetting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Anrufe unter Freunden (docs/CALLS.md) ohne Mikrofon und ohne Salami-Server: Frame-Kodierung,
 * Opus hin und zurück, Puffer gegen Paketverlust, Zustandsautomat, Begrenzung der Haltung, der
 * WebSocket gegen einen kleinen Testserver – und die Anzeige im Spiel und im Freunde-Menü mit einem
 * nachgestellten Gespräch.
 */
public final class SalamiCallsGameTest implements FabricClientGameTest {
	private static final UUID FRIEND = UUID.fromString("0f9a3c52-7d1e-4b8a-9c66-2f1d5e8a7b40");
	private static final String CALL_ID = "0123456789abcdef";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		frames();
		opus();
		jitter();
		machine();
		poses();
		socket();
		devices();
		display(context);
	}

	// ------------------------------------------------------------------ Frame-Kodierung

	private static void frames() {
		byte[] opus = {10, 20, 30, 40};
		byte[] frame = CallProtocol.audioFrame(0xABCD, opus, opus.length);
		check(Arrays.equals(frame, new byte[] {1, (byte) 0xAB, (byte) 0xCD, 10, 20, 30, 40}), "Audio frame is not 1, seq BE, opus");
		CallProtocol.Audio parsed = CallProtocol.parseAudio(frame);
		check(parsed != null && parsed.sequence() == 0xABCD && Arrays.equals(parsed.opus(), opus), "Audio frame does not round-trip");
		// Sequenznummer läuft über
		CallProtocol.Audio wrapped = CallProtocol.parseAudio(CallProtocol.audioFrame(0x1_0005, opus, opus.length));
		check(wrapped != null && wrapped.sequence() == 5, "Sequence number does not wrap at 16 bit");
		// Grenzen: höchstens 1500 Byte, nur Art 1, nicht leer
		check(CallProtocol.audioFrame(1, new byte[1497], 1497) != null, "1500 byte frame rejected");
		check(CallProtocol.audioFrame(1, new byte[1498], 1498) == null, "1501 byte frame accepted");
		check(CallProtocol.audioFrame(1, opus, 0) == null, "Empty packet accepted");
		check(CallProtocol.parseAudio(new byte[] {2, 0, 0, 1}) == null, "Unknown binary kind accepted");
		check(CallProtocol.parseAudio(new byte[] {1, 0, 0}) == null, "Frame without packet accepted");
		check(CallProtocol.parseAudio(new byte[1501]) == null, "Oversized frame accepted");
		check(CallProtocol.parseAudio((ByteBuffer) null) == null, "null frame accepted");
		// Teil eines größeren Puffers (so liefert es der WebSocket)
		ByteBuffer slice = ByteBuffer.wrap(new byte[] {9, 9, 1, 0, 7, 55, 9}, 2, 4);
		CallProtocol.Audio sliced = CallProtocol.parseAudio(slice);
		check(sliced != null && sliced.sequence() == 7 && sliced.opus().length == 1 && sliced.opus()[0] == 55, "Frame inside a larger buffer misread");

		// Steuer-Nachrichten wie im Vertrag
		JsonObject auth = CallProtocol.parse(CallProtocol.auth("tok\"en"));
		check(auth != null && "auth".equals(CallProtocol.type(auth)) && "tok\"en".equals(auth.get("token").getAsString()), "auth message wrong");
		JsonObject call = CallProtocol.parse(CallProtocol.call(FRIEND));
		check(call != null && "call".equals(CallProtocol.type(call)) && FRIEND.toString().equals(call.get("to").getAsString()), "call message wrong");
		JsonObject answer = CallProtocol.parse(CallProtocol.answer(CALL_ID));
		check(answer != null && "answer".equals(CallProtocol.type(answer)) && CALL_ID.equals(answer.get("callId").getAsString()), "answer message wrong");
		check("{\"type\":\"hangup\"}".equals(CallProtocol.hangup()), "hangup message wrong");
		check("{\"type\":\"cam\",\"on\":true}".equals(CallProtocol.camera(true)), "cam message wrong");
		check("{\"type\":\"mute\",\"on\":false}".equals(CallProtocol.mute(false)), "mute message wrong");
		// kaputtes JSON: null statt Ausnahme
		for (String broken : new String[] {"", "{", "[1,2]", "null", "\"text\"", "{\"type\":", "x".repeat(5000)}) {
			check(CallProtocol.parse(broken) == null, "Broken text accepted: " + broken.substring(0, Math.min(10, broken.length())));
		}
		check(CallProtocol.parse(null) == null, "null text accepted");
		check("other".equals(CallProtocol.reason("<script>")) && "busy".equals(CallProtocol.reason("busy")) && "other".equals(CallProtocol.reason(null)),
			"End reasons are not limited to the known ones");
	}

	// ------------------------------------------------------------------ Opus

	private static void opus() {
		CallCodec sender = new CallCodec();
		CallCodec receiver = new CallCodec();
		int frames = 50;
		short[] in = new short[CallProtocol.FRAME_SAMPLES];
		short[] out = new short[CallProtocol.FRAME_SAMPLES];
		long bytes = 0;
		double inEnergy = 0;
		double outEnergy = 0;
		int crossings = 0;
		int counted = 0;
		short previous = 0;
		for (int f = 0; f < frames; f++) {
			for (int i = 0; i < in.length; i++) {
				double t = (f * in.length + i) / (double) CallProtocol.SAMPLE_RATE;
				in[i] = (short) (Math.sin(2 * Math.PI * 440 * t) * 9000);
			}
			byte[] packet = sender.encode(in);
			check(packet != null && packet.length > 0, "Opus did not encode frame " + f);
			check(CallProtocol.audioFrame(f, packet, packet.length) != null, "Opus packet does not fit a frame: " + packet.length);
			bytes += packet.length;
			// über die Leitung: Frame bauen und wieder lesen
			CallProtocol.Audio wire = CallProtocol.parseAudio(CallProtocol.audioFrame(f, packet, packet.length));
			check(receiver.decode(wire.opus(), out) == CallProtocol.FRAME_SAMPLES, "Opus did not decode 20 ms");
			if (f >= 10) { // Einschwingen überspringen
				for (int i = 0; i < out.length; i++) {
					inEnergy += in[i] * (double) in[i];
					outEnergy += out[i] * (double) out[i];
					if (previous < 0 && out[i] >= 0) {
						crossings++;
					}
					previous = out[i];
				}
				counted += out.length;
			}
		}
		double kbit = bytes * 8 / (frames * 0.02) / 1000;
		check(kbit > 6 && kbit < 40, "Opus bitrate is not around 24 kbit/s: " + kbit);
		double ratio = Math.sqrt(outEnergy / inEnergy);
		check(ratio > 0.6 && ratio < 1.5, "Decoded tone has the wrong loudness: factor " + ratio);
		double hertz = crossings / (counted / (double) CallProtocol.SAMPLE_RATE);
		check(Math.abs(hertz - 440) < 15, "Decoded tone is not 440 Hz: " + hertz);
		check(CallCodec.level(out, out.length) > 0.5f, "Level of a loud tone too low");
		check(CallCodec.level(new short[CallProtocol.FRAME_SAMPLES], CallProtocol.FRAME_SAMPLES) == 0f, "Level of silence is not 0");

		// Paketverlust überbrücken, Müll verkraften – nie eine Ausnahme, immer 20 ms
		check(receiver.decode(null, out) == CallProtocol.FRAME_SAMPLES, "Loss concealment failed");
		check(receiver.decode(new byte[] {(byte) 0xFF, 1, 2, 3, 4, 5}, out) == CallProtocol.FRAME_SAMPLES, "Garbage packet not handled");
		check(receiver.decode(new byte[0], out) == CallProtocol.FRAME_SAMPLES, "Empty packet not handled");
		byte[] again = sender.encode(in);
		check(again != null && receiver.decode(again, out) == CallProtocol.FRAME_SAMPLES, "Decoder did not recover after garbage");

		short[] loud = {30000, -30000, 100};
		CallCodec.gain(loud, loud.length, 2f);
		check(loud[0] == Short.MAX_VALUE && loud[1] == Short.MIN_VALUE && loud[2] == 200, "Gain overflows");
	}

	// ------------------------------------------------------------------ Puffer

	private static void jitter() {
		CallJitterBuffer buffer = new CallJitterBuffer(3, 8);
		check(buffer.pop().kind() == CallJitterBuffer.Kind.EMPTY, "Empty buffer returned something");
		buffer.push(10, packet(10));
		buffer.push(11, packet(11));
		check(buffer.pop().kind() == CallJitterBuffer.Kind.EMPTY, "Playback started before the target fill");
		// vertauscht angekommen
		buffer.push(13, packet(13));
		buffer.push(12, packet(12));
		for (int seq = 10; seq <= 13; seq++) {
			CallJitterBuffer.Result result = buffer.pop();
			check(result.kind() == CallJitterBuffer.Kind.PACKET && result.opus()[0] == seq, "Packets not in order at " + seq);
		}
		// Lücke: 14 fehlt, 15 und 16 sind da
		buffer.push(15, packet(15));
		buffer.push(16, packet(16));
		check(buffer.pop().kind() == CallJitterBuffer.Kind.LOST, "Missing packet not reported as lost");
		check(buffer.pop().opus()[0] == 15 && buffer.pop().opus()[0] == 16, "Packets after a gap wrong");
		// zu spät gekommenes Paket fällt weg
		buffer.push(17, packet(17));
		buffer.push(14, packet(14));
		check(buffer.late() == 1 && buffer.pop().opus()[0] == 17, "Late packet was played");
		check(buffer.pop().kind() == CallJitterBuffer.Kind.EMPTY, "Drained buffer not empty");
		check(buffer.lost() == 1, "Loss counter wrong: " + buffer.lost());

		// Überlauf der Sequenznummer 65535 → 0
		CallJitterBuffer wrap = new CallJitterBuffer(2, 8);
		wrap.push(65534, packet(1));
		wrap.push(65535, packet(2));
		wrap.push(0, packet(3));
		wrap.push(1, packet(4));
		for (int expected = 1; expected <= 4; expected++) {
			CallJitterBuffer.Result result = wrap.pop();
			check(result.kind() == CallJitterBuffer.Kind.PACKET && result.opus()[0] == expected, "Sequence wrap-around broke the order at " + expected);
		}

		// Stau: nie mehr als max Pakete (Verzögerung bleibt klein), die neuesten bleiben
		CallJitterBuffer burst = new CallJitterBuffer(2, 5);
		for (int seq = 0; seq < 40; seq++) {
			burst.push(seq, packet(seq));
		}
		check(burst.size() == 5, "Buffer grew beyond its maximum: " + burst.size());
		check(burst.pop().opus()[0] == 35, "Buffer did not keep the newest packets");
		// die Gegenseite fängt neu an (z. B. nach Stummschaltung mit neuer Zählung): kein Hängenbleiben
		burst.push(30_000, packet(1));
		burst.push(30_001, packet(2));
		boolean recovered = false;
		for (int i = 0; i < 10 && !recovered; i++) {
			CallJitterBuffer.Result result = burst.pop();
			recovered = result.kind() == CallJitterBuffer.Kind.PACKET && result.opus()[0] == 1;
		}
		check(recovered, "Buffer did not recover after a sequence jump");
	}

	private static byte[] packet(int marker) {
		return new byte[] {(byte) marker};
	}

	// ------------------------------------------------------------------ Zustandsautomat

	private static void machine() {
		long now = 1_000_000L;
		// --- eigener Anruf: wählen → klingelt → verbunden → der andere legt auf
		CallMachine m = new CallMachine();
		check(m.idle() && !m.microphoneAllowed() && !m.usesSocket(), "New machine is not idle");
		check(!m.accept(now) && !m.decline() && !m.hangup() && !m.setMuted(true) && !m.setCamera(true), "Idle machine accepted an action");
		check(m.dial(FRIEND, "Mia", now) && m.phase() == CallMachine.Phase.DIALING && m.usesSocket(), "dial did not start");
		check(!m.dial(FRIEND, "Mia", now) && !m.incoming(CALL_ID, FRIEND, "Mia", now), "Second call accepted while dialing");
		check(!m.microphoneAllowed(), "Microphone allowed while dialing");
		check(!m.onMessage(json("{\"type\":\"wat\",\"x\":1}"), now) && m.phase() == CallMachine.Phase.DIALING, "Unknown message type changed the state");
		check(!m.onMessage(json("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"" + CALL_ID + "\"}"), now), "connected accepted before ringing");
		check(m.onMessage(json("{\"type\":\"state\",\"state\":\"ringing\",\"callId\":\"" + CALL_ID + "\",\"peer\":{\"uuid\":\"" + FRIEND + "\",\"name\":\"Mia\"}}"), now)
			&& m.phase() == CallMachine.Phase.RINGING && CALL_ID.equals(m.callId()), "ringing not handled");
		check(!m.microphoneAllowed() && !m.setMuted(true), "Microphone or mute available while ringing");
		check(!m.onMessage(json("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"ffffffffffffffff\"}"), now)
			&& m.phase() == CallMachine.Phase.RINGING, "connected for another call accepted");
		now += 4_000;
		check(m.onMessage(json("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"" + CALL_ID + "\",\"peer\":{\"uuid\":\"" + UUID.randomUUID() + "\",\"name\":\"Eve\"}}"), now)
			&& m.phase() == CallMachine.Phase.CONNECTED, "connected not handled");
		check(FRIEND.equals(m.peer()) && "Mia".equals(m.peerName()), "Server could swap the call partner");
		check(m.microphoneAllowed(), "Microphone not allowed in a connected call");
		check(m.seconds(now + 65_500) == 65, "Call duration wrong");
		// Stumm, Kamera, Haltung
		check(m.setMuted(true) && m.muted() && !m.setMuted(true) && m.setMuted(false), "Mute toggle wrong");
		check(m.setCamera(true) && m.camera(), "Camera toggle wrong");
		m.onMessage(json("{\"type\":\"pose\",\"yaw\":45}"), now);
		check(m.peerPose().yaw() == 0f && m.peerPoseAt() == 0, "Pose accepted although the peer camera is off");
		check(m.onMessage(json("{\"type\":\"cam\",\"on\":true}"), now) && m.peerCamera(), "Peer camera not switched on");
		m.onMessage(json("{\"type\":\"pose\",\"yaw\":45,\"pitch\":-20,\"sneak\":true}"), now + 5);
		check(m.peerPose().yaw() == 45f && m.peerPose().pitch() == -20f && m.peerPose().sneak() && m.peerPoseAt() == now + 5, "Pose not stored");
		check(m.onMessage(json("{\"type\":\"mute\",\"on\":true}"), now) && m.peerMuted(), "Peer mute not shown");
		check(m.onMessage(json("{\"type\":\"cam\",\"on\":\"yes\"}"), now) && !m.peerCamera() && m.peerPose().yaw() == 0f, "Broken cam message switched the camera on");
		check(!m.onRingEnded(CALL_ID, "answered") && m.phase() == CallMachine.Phase.CONNECTED, "SSE 'answered' ended the running call");
		check(m.onMessage(json("{\"type\":\"state\",\"state\":\"ended\",\"reason\":\"hangup\"}"), now) && m.idle(), "ended not handled");
		check("hangup".equals(m.lastEnd()) && "Mia".equals(m.lastPeerName()) && m.endedCount() == 1, "End reason not kept");
		check(!m.microphoneAllowed() && !m.muted() && !m.camera() && !m.peerCamera() && m.peer() == null, "State not cleared after the call");
		check(!m.onMessage(json("{\"type\":\"cam\",\"on\":true}"), now) && !m.peerCamera(), "Message after the end changed the state");

		// --- Absagen des Servers
		for (String reason : new String[] {"not_friends", "offline", "unavailable", "busy", "self", "rate"}) {
			CallMachine refused = new CallMachine();
			refused.dial(FRIEND, "Mia", now);
			check(refused.onMessage(json("{\"type\":\"state\",\"state\":\"ended\",\"reason\":\"" + reason + "\"}"), now) && refused.idle()
				&& reason.equals(refused.lastEnd()), "Refusal not handled: " + reason);
		}

		// --- angerufen werden: klingelt → annehmen → verbunden → selbst auflegen
		CallMachine in = new CallMachine();
		check(!in.incoming(null, FRIEND, "Mia", now) && !in.incoming(CALL_ID, null, "Mia", now), "Incomplete ring accepted");
		check(in.incoming(CALL_ID, FRIEND, "Mia", now) && in.phase() == CallMachine.Phase.INCOMING, "Incoming call not ringing");
		check(!in.usesSocket() && !in.microphoneAllowed(), "Ringing call opened the socket or microphone");
		check(!in.incoming("aaaaaaaaaaaaaaaa", UUID.randomUUID(), "Eve", now) && FRIEND.equals(in.peer()), "Second caller replaced the first");
		check(!in.onRingEnded("aaaaaaaaaaaaaaaa", "canceled") && in.phase() == CallMachine.Phase.INCOMING, "End of another call stopped the ringing");
		check(in.accept(now) && in.phase() == CallMachine.Phase.ANSWERING && in.usesSocket() && !in.microphoneAllowed(), "accept wrong");
		check(in.onMessage(json("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"" + CALL_ID + "\"}"), now) && in.microphoneAllowed(), "Answered call not connected");
		check(in.hangup() && in.idle() && "local".equals(in.lastEnd()) && !in.microphoneAllowed(), "hangup wrong");

		// --- klingeln: ablehnen, Anrufer gibt auf, Zeit läuft ab
		CallMachine declined = new CallMachine();
		declined.incoming(CALL_ID, FRIEND, "Mia", now);
		check(!declined.hangup() && declined.decline() && declined.idle() && "local".equals(declined.lastEnd()), "Own decline was not silent");
		CallMachine canceled = new CallMachine();
		canceled.incoming(CALL_ID, FRIEND, "Mia", now);
		check(canceled.onRingEnded(CALL_ID, "canceled") && canceled.idle() && "missed".equals(canceled.lastEnd()), "Canceled ring not shown as missed");
		// auf einem anderen Gerät abgelehnt/angenommen → still; Zeit beim Server abgelaufen → verpasst
		for (String[] pair : new String[][] {{"declined", "local"}, {"answered", "local"}, {"timeout", "missed"}, {"removed", "removed"}}) {
			CallMachine other = new CallMachine();
			other.incoming(CALL_ID, FRIEND, "Mia", now);
			check(other.onRingEnded(CALL_ID, pair[0]) && other.idle() && pair[1].equals(other.lastEnd()), "SSE end of a ringing call wrong: " + pair[0]);
		}
		CallMachine silent = new CallMachine();
		silent.incoming(CALL_ID, FRIEND, "Mia", now);
		check(!silent.tick(now + 30_000) && silent.tick(now + 41_000) && silent.idle() && "missed".equals(silent.lastEnd()), "Ringing never times out");
		CallMachine stuck = new CallMachine();
		stuck.dial(FRIEND, "Mia", now);
		check(!stuck.tick(now + 5_000) && stuck.tick(now + 16_000) && "connection".equals(stuck.lastEnd()), "Dialing never times out");

		// --- Verbindung weg
		CallMachine lost = new CallMachine();
		lost.incoming(CALL_ID, FRIEND, "Mia", now);
		check(!lost.onSocketClosed(), "Socket close ended a call that only rings");
		lost.accept(now);
		lost.onMessage(json("{\"type\":\"state\",\"state\":\"connected\"}"), now);
		check(lost.onSocketClosed() && lost.idle() && "peer_lost".equals(lost.lastEnd()), "Lost connection not handled");
		// kaputte Nachrichten: nie eine Ausnahme
		CallMachine robust = new CallMachine();
		robust.dial(FRIEND, "Mia", now);
		for (String broken : new String[] {"{}", "{\"type\":5}", "{\"type\":\"state\"}", "{\"type\":\"state\",\"state\":[1]}",
			"{\"type\":\"state\",\"state\":\"ringing\"}", "{\"type\":\"state\",\"state\":\"ringing\",\"callId\":{\"a\":1}}",
			"{\"type\":\"pose\",\"yaw\":\"links\"}", "{\"type\":\"state\",\"state\":\"ringing\",\"callId\":\"" + CALL_ID + "\",\"peer\":7}"}) {
			robust.onMessage(json(broken), now);
		}
		robust.onMessage(null, now);
		check(robust.phase() == CallMachine.Phase.RINGING, "Only the last (valid) ringing message should have counted, phase " + robust.phase());
	}

	private static JsonObject json(String text) {
		JsonObject json = CallProtocol.parse(text);
		check(json != null, "Test message is not JSON: " + text);
		return json;
	}

	// ------------------------------------------------------------------ Haltung

	private static void poses() {
		CallProtocol.Pose rest = CallProtocol.Pose.parse(json("{\"type\":\"pose\"}"));
		check(rest.equals(CallProtocol.Pose.REST), "Missing fields are not the rest pose");
		check(CallProtocol.Pose.parse(null).equals(CallProtocol.Pose.REST), "null pose is not the rest pose");
		CallProtocol.Pose wild = CallProtocol.Pose.parse(json(
			"{\"type\":\"pose\",\"yaw\":1e9,\"pitch\":-400,\"body\":-90,\"swing\":7,\"sneak\":1,\"walk\":-3,\"level\":2.5,\"emote\":\"../../etc/passwd\"}"));
		check(wild.yaw() == 90f && wild.pitch() == -90f && wild.body() == 270f && wild.swing() == 1f && !wild.sneak() && wild.walk() == 0f
			&& wild.level() == 1f && wild.emote() == null, "Pose not clamped: " + wild);
		CallProtocol.Pose odd = CallProtocol.Pose.parse(json(
			"{\"type\":\"pose\",\"yaw\":\"12\",\"pitch\":[1],\"body\":725.5,\"swing\":null,\"sneak\":\"true\",\"walk\":{},\"level\":true,\"emote\":42}"));
		check(odd.yaw() == 0f && odd.pitch() == 0f && Math.abs(odd.body() - 5.5f) < 0.01f && odd.swing() == 0f && !odd.sneak() && odd.walk() == 0f
			&& odd.level() == 0f && odd.emote() == null, "Wrongly typed pose fields not ignored: " + odd);
		CallProtocol.Pose nan = new CallProtocol.Pose(Float.NaN, Float.POSITIVE_INFINITY, Float.NaN, Float.NEGATIVE_INFINITY, true, Float.NaN, Float.NaN,
			"x".repeat(100)).clamped();
		check(nan.yaw() == 0f && nan.pitch() == 90f && nan.body() == 0f && nan.swing() == 0f && nan.walk() == 0f && nan.level() == 0f && nan.emote() == null,
			"NaN/infinite pose not clamped: " + nan);
		// senden und wieder lesen; der Frame bleibt unter 512 Byte
		CallProtocol.Pose sent = new CallProtocol.Pose(-33.33f, 12.5f, 359.96f, 0.5f, true, 0.25f, 0.8f, "wave");
		String message = sent.toMessage();
		check(message.getBytes(StandardCharsets.UTF_8).length <= CallProtocol.MAX_TEXT_BYTES, "Pose message too long: " + message.length());
		CallProtocol.Pose back = CallProtocol.Pose.parse(json(message));
		check(Math.abs(back.yaw() + 33.3f) < 0.01f && back.pitch() == 12.5f && back.body() == 0f && back.swing() == 0.5f && back.sneak()
			&& back.walk() == 0.25f && back.level() == 0.8f && "wave".equals(back.emote()), "Pose does not round-trip: " + message);
		String worst = new CallProtocol.Pose(-89.9f, -89.9f, 359.9f, 0.99f, false, 0.99f, 0.99f, "a".repeat(32)).toMessage();
		check(worst.getBytes(StandardCharsets.UTF_8).length <= CallProtocol.MAX_TEXT_BYTES, "Longest pose message too long: " + worst.length());
		check(json(CallProtocol.Pose.REST.toMessage()).get("emote").isJsonNull(), "Pose without emote does not send null");
		check("0:07".equals(CallOverlay.duration(7)) && "12:05".equals(CallOverlay.duration(725)) && "1:00:09".equals(CallOverlay.duration(3609)),
			"Call duration format wrong");
	}

	// ------------------------------------------------------------------ WebSocket gegen einen Testserver

	/**
	 * Ein Mini-Server spielt den Anfang eines Anrufs: erwartet {@code auth}, antwortet {@code ready}, schickt
	 * einen Ton-Frame in zwei Teilen zurück und schließt nach {@code hangup}.
	 */
	private static void socket() {
		List<String> serverTexts = new ArrayList<>();
		List<byte[]> serverBinary = new ArrayList<>();
		CompletableFuture<Void> serverDone = new CompletableFuture<>();
		try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			Thread thread = new Thread(() -> {
				try (Socket client = server.accept()) {
					client.setSoTimeout(15_000);
					serve(client, serverTexts, serverBinary);
					serverDone.complete(null);
				} catch (Throwable t) {
					serverDone.completeExceptionally(t);
				}
			}, "Salami Call Test Server");
			thread.setDaemon(true);
			thread.start();

			URI base = URI.create("http://127.0.0.1:" + server.getLocalPort() + "/");
			check(CallSocket.address(base).toString().equals("ws://127.0.0.1:" + server.getLocalPort() + "/v1/friends/call"), "WebSocket address wrong");
			check(CallSocket.address(URI.create("https://capes.example.org/api/")).toString().equals("wss://capes.example.org/api/v1/friends/call"),
				"Secure WebSocket address wrong");

			CompletableFuture<String> ready = new CompletableFuture<>();
			CompletableFuture<CallProtocol.Audio> echoed = new CompletableFuture<>();
			CompletableFuture<Integer> closed = new CompletableFuture<>();
			int[] closeCalls = {0};
			CallSocket[] holder = new CallSocket[1];
			CompletableFuture<CallSocket> opened = new CompletableFuture<>();
			byte[] opus = new byte[300];
			for (int i = 0; i < opus.length; i++) {
				opus[i] = (byte) (i * 7);
			}
			holder[0] = CallSocket.open(HttpClient.newHttpClient(), CallSocket.address(base), new CallSocket.Handler() {
				@Override
				public void onOpen() {
					opened.thenAccept(socket -> socket.send(CallProtocol.auth("test-token")));
				}

				@Override
				public void onText(String text) {
					ready.complete(text);
				}

				@Override
				public void onBinary(ByteBuffer frame) {
					echoed.complete(CallProtocol.parseAudio(frame));
				}

				@Override
				public void onClosed(int code, Throwable failure) {
					closeCalls[0]++;
					closed.complete(code);
				}
			});
			opened.complete(holder[0]);
			JsonObject hello = json(await(ready, "ready from the test server"));
			check("ready".equals(CallProtocol.type(hello)), "First server message is not ready");
			// viele Sendungen direkt hintereinander: die Warteschlange muss sie nacheinander schicken (WebSocket erlaubt nur eine)
			holder[0].send(CallProtocol.call(FRIEND));
			holder[0].send(CallProtocol.audioFrame(0xFFFE, opus, opus.length));
			for (int i = 0; i < 20; i++) {
				holder[0].send(new CallProtocol.Pose(i, 0, 0, 0, false, 0, 0, null).toMessage());
			}
			CallProtocol.Audio audio = await(echoed, "echoed audio frame");
			check(audio != null && audio.sequence() == 0xFFFE && Arrays.equals(audio.opus(), opus), "Audio frame damaged on the wire (fragmented echo)");
			holder[0].send(CallProtocol.hangup());
			holder[0].close();
			await(closed, "close");
			await(serverDone, "test server");
			check(holder[0].isClosed(), "Socket not closed");
			check(serverTexts.size() == 23, "Server got " + serverTexts.size() + " text frames instead of 23");
			check("auth".equals(CallProtocol.type(json(serverTexts.get(0)))) && serverTexts.get(0).contains("test-token"), "First message is not auth");
			check("call".equals(CallProtocol.type(json(serverTexts.get(1)))), "Second message is not call");
			for (int i = 0; i < 20; i++) {
				check(CallProtocol.Pose.parse(json(serverTexts.get(2 + i))).yaw() == i, "Messages arrived out of order at " + i);
			}
			check("hangup".equals(CallProtocol.type(json(serverTexts.get(22)))), "Last message is not hangup");
			check(serverBinary.size() == 1 && serverBinary.get(0).length == 303 && serverBinary.get(0)[0] == 1, "Server did not get the audio frame");
			try {
				Thread.sleep(700);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
			check(closeCalls[0] == 1, "onClosed called " + closeCalls[0] + " times");
		} catch (IOException e) {
			throw new AssertionError("Test server failed", e);
		}

		// Kein Server: onClosed mit Fehler, kein Hängen
		CompletableFuture<Throwable> refused = new CompletableFuture<>();
		int port;
		try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			port = free.getLocalPort();
		} catch (IOException e) {
			throw new AssertionError(e);
		}
		CallSocket dead = CallSocket.open(HttpClient.newHttpClient(), URI.create("ws://127.0.0.1:" + port + "/v1/friends/call"), new CallSocket.Handler() {
			@Override
			public void onOpen() {
				refused.completeExceptionally(new AssertionError("Connected to a closed port"));
			}

			@Override
			public void onText(String text) {}

			@Override
			public void onBinary(ByteBuffer frame) {}

			@Override
			public void onClosed(int code, Throwable failure) {
				refused.complete(failure);
			}
		});
		check(await(refused, "refused connection") != null && dead.isClosed(), "Refused connection not reported as failure");
		dead.send("ignored");
		dead.close();
	}

	private static <T> T await(CompletableFuture<T> future, String what) {
		try {
			return future.get(15, TimeUnit.SECONDS);
		} catch (Exception e) {
			throw new AssertionError("Timed out or failed waiting for " + what, e);
		}
	}

	/** Server-Seite: Handshake, dann Frames lesen, bis {@code hangup} kommt. */
	private static void serve(Socket client, List<String> texts, List<byte[]> binary) throws Exception {
		InputStream rawIn = client.getInputStream();
		OutputStream out = client.getOutputStream();
		StringBuilder request = new StringBuilder();
		while (request.indexOf("\r\n\r\n") < 0) {
			int b = rawIn.read();
			if (b < 0) {
				throw new IOException("Verbindung vor dem Handshake zu");
			}
			request.append((char) b);
		}
		String key = null;
		for (String line : request.toString().split("\r\n")) {
			if (line.toLowerCase(java.util.Locale.ROOT).startsWith("sec-websocket-key:")) {
				key = line.substring(line.indexOf(':') + 1).trim();
			}
		}
		check(key != null && request.toString().startsWith("GET /v1/friends/call "), "Not a WebSocket request for /v1/friends/call");
		check(!request.toString().contains("test-token"), "Token sent in the request instead of the first message");
		String accept = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1")
			.digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII)));
		out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n")
			.getBytes(StandardCharsets.US_ASCII));
		out.flush();
		DataInputStream in = new DataInputStream(rawIn);
		while (true) {
			int first = in.readUnsignedByte();
			int second = in.readUnsignedByte();
			int opcode = first & 0x0F;
			check((second & 0x80) != 0, "Client frame not masked");
			int length = second & 0x7F;
			if (length == 126) {
				length = in.readUnsignedShort();
			}
			check(length < 4000, "Unexpectedly long frame");
			byte[] mask = new byte[4];
			in.readFully(mask);
			byte[] payload = new byte[length];
			in.readFully(payload);
			for (int i = 0; i < length; i++) {
				payload[i] ^= mask[i % 4];
			}
			if (opcode == 1) {
				String text = new String(payload, StandardCharsets.UTF_8);
				texts.add(text);
				String type = CallProtocol.type(json(text));
				if (type.equals("auth")) {
					frame(out, 0x81, "{\"type\":\"ready\",\"uuid\":\"x\",\"name\":\"Tester\"}".getBytes(StandardCharsets.UTF_8));
				} else if (type.equals("hangup")) {
					frame(out, 0x88, new byte[] {0x03, (byte) 0xE8});
				}
			} else if (opcode == 2) {
				binary.add(payload);
				// in zwei Teilen zurück: der Client muss sie wieder zusammensetzen
				int half = payload.length / 2;
				frame(out, 0x02, Arrays.copyOfRange(payload, 0, half));
				frame(out, 0x80, Arrays.copyOfRange(payload, half, payload.length));
			} else if (opcode == 8) {
				return;
			}
		}
	}

	private static void frame(OutputStream out, int first, byte[] payload) throws IOException {
		out.write(first);
		if (payload.length < 126) {
			out.write(payload.length);
		} else {
			out.write(126);
			out.write(payload.length >>> 8);
			out.write(payload.length);
		}
		out.write(payload);
		out.flush();
	}

	// ------------------------------------------------------------------ Anzeige

	/** Nachgestelltes Gespräch (ohne Netz, ohne Ton): Hinweis im Spiel und Karte im Freunde-Menü zeichnen ohne Fehler. */
	/** Geräteauswahl: Standard zuerst, gemerktes Gerät bleibt, Wechsel mitten im Gespräch ohne Absturz. */
	private static void devices() {
		DeviceSetting setting = new DeviceSetting("microphone", () -> List.of("Headset", "Webcam"));
		check(setting.choices().equals(List.of("", "Headset", "Webcam")), "Device choices wrong: " + setting.choices());
		setting.set("Webcam");
		setting.cycle(1);
		check(setting.get().isEmpty(), "Cycling past the last device does not return to the default");
		setting.fromJson(new com.google.gson.JsonPrimitive("Unplugged"));
		check(setting.choices().equals(List.of("", "Headset", "Webcam", "Unplugged")), "Unplugged device dropped");
		check("Primärer Treiber".equals(AudioDevices.repair("PrimÃ¤rer Treiber")) && "Primärer".equals(AudioDevices.repair("Primärer"))
			&& "Mic (Realtek)".equals(AudioDevices.repair("Mic (Realtek)")), "Device name repair wrong");

		CallAudio audio = new CallAudio(frame -> {});
		audio.start();
		try {
			for (int i = 0; i < 6; i++) {
				audio.setDevices(i % 2 == 0 ? "Unplugged" : "", i % 2 == 0 ? "" : "Unplugged");
				Thread.sleep(60);
			}
		} catch (InterruptedException e) {
			throw new AssertionError(e);
		} finally {
			audio.stop();
		}
		for (int i = 0; i < 40; i++) {
			if (Thread.getAllStackTraces().keySet().stream().noneMatch(t -> t.getName().startsWith("Salami Call "))) {
				return;
			}
			try {
				Thread.sleep(50);
			} catch (InterruptedException e) {
				throw new AssertionError(e);
			}
		}
		throw new AssertionError("Call audio threads still running after stop");
	}

	private static void display(ClientGameTestContext context) {
		CallMachine machine = Calls.machineForTests();
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			context.waitTicks(10);
			long now = System.currentTimeMillis();
			check(context.computeOnClient(c -> machine.incoming(CALL_ID, FRIEND, "Mia", now)), "Could not simulate an incoming call");
			context.waitTicks(10);
			check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.INCOMING && Calls.ownLevel() == 0f), "Ringing call not shown or microphone active");
			context.takeScreenshot("salami-calls-01-incoming");
			context.setScreen(() -> new FriendsScreen(null));
			context.waitTicks(5);
			context.takeScreenshot("salami-calls-02-incoming-menu");
			context.setScreen(() -> null);

			context.runOnClient(c -> {
				machine.accept(System.currentTimeMillis());
				machine.onMessage(json("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"" + CALL_ID + "\"}"), System.currentTimeMillis() - 83_000);
				machine.onMessage(json("{\"type\":\"cam\",\"on\":true}"), System.currentTimeMillis());
				machine.onMessage(json("{\"type\":\"mute\",\"on\":true}"), System.currentTimeMillis());
				Calls.toggleMute();
				Calls.toggleCamera();
			});
			for (int i = 0; i < 12; i++) {
				float yaw = -60 + i * 10;
				context.runOnClient(c -> machine.onMessage(json(new CallProtocol.Pose(yaw, yaw / 3, yaw * 2, 0.4f, yaw > 0, 0.8f, 0.9f, null).toMessage()),
					System.currentTimeMillis()));
				context.waitTicks(2);
			}
			check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.CONNECTED && Calls.muted() && Calls.cameraOn() && Calls.peerCameraOn()
				&& Calls.peerMuted() && Calls.seconds() >= 83), "Simulated call not connected");
			Calls.FigureView view = context.computeOnClient(c -> Calls.figure());
			check(view.yaw() > 20 && view.yaw() <= 90 && view.level() > 0.3f && view.sneak(), "Figure does not follow the pose: " + view);
			Calls.FigureView own = context.computeOnClient(c -> Calls.ownFigure(c));
			check(own.turn() == 0f && Math.abs(own.yaw()) <= 90 && Math.abs(own.pitch()) <= 90, "Own camera preview wrong: " + own);
			context.takeScreenshot("salami-calls-03-connected");
			context.setScreen(() -> new FriendsScreen(null));
			context.waitTicks(5);
			context.takeScreenshot("salami-calls-04-connected-menu");
			context.setScreen(() -> {
				FriendsModule friends = FriendsModule.instance();
				ModSettingsScreen settings = new ModSettingsScreen(dev.salamiclient.SalamiClient.get().modules(), friends, null);
				settings.scrollTo(friends.microphoneSetting());
				return settings;
			});
			context.waitTicks(10);
			check(context.computeOnClient(c -> ((ModSettingsScreen) c.screen).openDropdown(FriendsModule.instance().microphoneSetting())) != null,
				"Microphone list does not open");
			context.waitTicks(3);
			context.takeScreenshot("salami-calls-05-microphone");
			context.setScreen(() -> null);
			check(context.computeOnClient(c -> dev.salamiclient.SalamiClient.get().modules().get(dev.salamiclient.modules.social.FriendsModule.class).isEnabled()),
				"Friends module crashed while drawing the call");

			context.runOnClient(c -> Calls.hangup());
			context.waitTicks(3);
			check(context.computeOnClient(c -> Calls.idle() && Calls.ownLevel() == 0f), "Call not ended by hangup");
		} finally {
			context.runOnClient(c -> Calls.hangup());
		}
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
