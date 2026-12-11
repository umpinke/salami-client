package dev.salamiclient.friends;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;

import java.util.UUID;

/**
 * Zustandsautomat eines Anrufs nach {@code docs/CALLS.md} – ohne Netz, Ton und Minecraft, damit er
 * sich prüfen lässt. {@link Calls} füttert ihn mit Eingaben (Knöpfe, Server-Nachrichten, Zeit) und
 * führt aus, was sich daraus ergibt (Verbindung öffnen, Mikrofon an/aus).
 *
 * <p>Es gibt höchstens einen Anruf. Das Mikrofon darf nur in {@link Phase#CONNECTED} offen sein.
 */
public final class CallMachine {
	public enum Phase {
		IDLE,
		/** Eigener Anruf: Verbindung wird aufgebaut, der Server hat noch nicht geantwortet. */
		DIALING,
		/** Eigener Anruf klingelt beim Freund. */
		RINGING,
		/** Ein Freund ruft an (es klingelt hier); noch keine Verbindung, kein Mikrofon. */
		INCOMING,
		/** Angenommen: Verbindung wird aufgebaut. */
		ANSWERING,
		/** Gespräch läuft. */
		CONNECTED
	}

	/** Ohne Antwort des Servers gilt der Aufbau nach dieser Zeit als gescheitert. */
	static final long CONNECT_TIMEOUT_MS = 15_000L;
	/** Der Server beendet das Klingeln nach 30 s; kommt das nicht an, räumt der Client etwas später selbst auf. */
	static final long RING_TIMEOUT_MS = 40_000L;

	private Phase phase = Phase.IDLE;
	private @Nullable String callId;
	private @Nullable UUID peer;
	private String peerName = "";
	private long since;
	private long connectedAt;
	private boolean muted;
	private boolean camera;
	private boolean peerMuted;
	private boolean peerCamera;
	private CallProtocol.Pose peerPose = CallProtocol.Pose.REST;
	private long peerPoseAt;
	/** Grund des letzten Endes ({@link CallProtocol#reason}) oder {@code null}. */
	private @Nullable String lastEnd;
	private String lastPeerName = "";
	private int ended;

	// ------------------------------------------------------------------ Abfragen

	public Phase phase() {
		return phase;
	}

	public boolean idle() {
		return phase == Phase.IDLE;
	}

	/** Braucht dieser Zustand die WebSocket-Verbindung? */
	public boolean usesSocket() {
		return phase == Phase.DIALING || phase == Phase.RINGING || phase == Phase.ANSWERING || phase == Phase.CONNECTED;
	}

	/** Einzige Bedingung, unter der das Mikrofon offen sein darf. */
	public boolean microphoneAllowed() {
		return phase == Phase.CONNECTED;
	}

	public @Nullable String callId() {
		return callId;
	}

	public @Nullable UUID peer() {
		return peer;
	}

	public String peerName() {
		return peerName;
	}

	public boolean muted() {
		return muted;
	}

	public boolean camera() {
		return camera;
	}

	public boolean peerMuted() {
		return peerMuted;
	}

	public boolean peerCamera() {
		return peerCamera;
	}

	public CallProtocol.Pose peerPose() {
		return peerPose;
	}

	/** Zeitpunkt der letzten Haltung des anderen (0 = noch keine). */
	public long peerPoseAt() {
		return peerPoseAt;
	}

	/** Dauer des Gesprächs in Sekunden (0, solange es nicht läuft). */
	public long seconds(long now) {
		return phase == Phase.CONNECTED ? Math.max(0, (now - connectedAt) / 1000) : 0;
	}

	public @Nullable String lastEnd() {
		return lastEnd;
	}

	public String lastPeerName() {
		return lastPeerName;
	}

	/** Zählt jedes Ende hoch (Oberfläche merkt daran, dass etwas passiert ist). */
	public int endedCount() {
		return ended;
	}

	// ------------------------------------------------------------------ Eigene Eingaben

	/** Freund anrufen. {@code false}, wenn schon ein Anruf läuft oder klingelt. */
	public boolean dial(UUID friend, String name, long now) {
		if (phase != Phase.IDLE) {
			return false;
		}
		start(Phase.DIALING, null, friend, name, now);
		return true;
	}

	/** SSE-Ereignis „es klingelt“. {@code false}, wenn gerade schon etwas läuft (der Server meldet dem Anrufer dann „besetzt“). */
	public boolean incoming(@Nullable String id, @Nullable UUID from, @Nullable String name, long now) {
		if (phase != Phase.IDLE || id == null || from == null) {
			return false;
		}
		start(Phase.INCOMING, id, from, name != null ? name : "?", now);
		return true;
	}

	/** Klingelnden Anruf annehmen: ab jetzt wird die Verbindung aufgebaut. */
	public boolean accept(long now) {
		if (phase != Phase.INCOMING) {
			return false;
		}
		phase = Phase.ANSWERING;
		since = now;
		return true;
	}

	/** Klingelnden Anruf ablehnen (still: abgelehnt hat man ja selbst). */
	public boolean decline() {
		if (phase != Phase.INCOMING) {
			return false;
		}
		end("local");
		return true;
	}

	/** Auflegen bzw. eigenen Anruf abbrechen. */
	public boolean hangup() {
		if (phase == Phase.IDLE || phase == Phase.INCOMING) {
			return false;
		}
		end("local");
		return true;
	}

	/** Stumm umschalten (nur im Gespräch); liefert, ob sich etwas geändert hat. */
	public boolean setMuted(boolean on) {
		if (phase != Phase.CONNECTED || muted == on) {
			return false;
		}
		muted = on;
		return true;
	}

	/** Kamera umschalten (nur im Gespräch). */
	public boolean setCamera(boolean on) {
		if (phase != Phase.CONNECTED || camera == on) {
			return false;
		}
		camera = on;
		return true;
	}

	// ------------------------------------------------------------------ Vom Server

	/**
	 * Text-Nachricht über den WebSocket. Unbekannte Arten werden ignoriert.
	 *
	 * @return {@code true}, wenn sich der Zustand geändert hat
	 */
	public boolean onMessage(@Nullable JsonObject message, long now) {
		if (message == null || !usesSocket()) {
			return false;
		}
		switch (CallProtocol.type(message)) {
			case "state" -> {
				return onState(message, now);
			}
			case "cam" -> {
				if (phase == Phase.CONNECTED) {
					peerCamera = CallProtocol.flag(message, "on");
					if (!peerCamera) {
						peerPose = CallProtocol.Pose.REST;
						peerPoseAt = 0;
					}
					return true;
				}
			}
			case "mute" -> {
				if (phase == Phase.CONNECTED) {
					peerMuted = CallProtocol.flag(message, "on");
					return true;
				}
			}
			case "pose" -> {
				// nur bei eingeschalteter Kamera – sonst könnte die Gegenseite die Figur ungefragt zeigen
				if (phase == Phase.CONNECTED && peerCamera) {
					peerPose = CallProtocol.Pose.parse(message);
					peerPoseAt = now;
				}
			}
			default -> {
				// "ready" behandelt Calls; Unbekanntes ignorieren
			}
		}
		return false;
	}

	private boolean onState(JsonObject message, long now) {
		String state = FriendsApi.string(message, "state");
		if (state == null) {
			return false;
		}
		String id = CallProtocol.callId(message);
		switch (state) {
			case "ringing" -> {
				if (phase != Phase.DIALING || id == null) {
					return false;
				}
				callId = id;
				readPeer(message);
				phase = Phase.RINGING;
				since = now;
				return true;
			}
			case "connected" -> {
				if (phase != Phase.RINGING && phase != Phase.ANSWERING) {
					return false;
				}
				if (id != null && callId != null && !id.equals(callId)) {
					return false; // anderer Anruf
				}
				readPeer(message);
				phase = Phase.CONNECTED;
				since = now;
				connectedAt = now;
				return true;
			}
			case "ended" -> {
				if (id != null && callId != null && !id.equals(callId)) {
					return false;
				}
				end(CallProtocol.reason(FriendsApi.string(message, "reason")));
				return true;
			}
			default -> {
				return false;
			}
		}
	}

	/** Der Server darf den Namen nennen, aber nicht den Gesprächspartner austauschen. */
	private void readPeer(JsonObject message) {
		JsonElement value = message.get("peer");
		if (value == null || !value.isJsonObject()) {
			return;
		}
		JsonObject json = value.getAsJsonObject();
		UUID uuid = FriendsApi.uuid(json, "uuid");
		String name = FriendsApi.name(json, "name");
		if (uuid != null && uuid.equals(peer) && name != null && peerName.isEmpty()) {
			peerName = name;
		}
	}

	/** SSE-Ereignis {@code call … ended}: betrifft nur einen Anruf, der hier noch klingelt. */
	public boolean onRingEnded(@Nullable String id, @Nullable String reason) {
		if (phase != Phase.INCOMING || id == null || !id.equals(callId)) {
			return false;
		}
		end(ringEnd(CallProtocol.reason(reason)));
		return true;
	}

	/**
	 * Grund aus Sicht des Angerufenen: Abgelehnt oder angenommen hat er selbst (auf einem anderen Gerät) →
	 * still; nicht angenommen oder vom Anrufer abgebrochen → „Verpasster Anruf“.
	 */
	static String ringEnd(String reason) {
		return switch (reason) {
			case "answered", "declined", "local" -> "local";
			case "timeout", "canceled" -> "missed";
			default -> reason;
		};
	}

	/** Die WebSocket-Verbindung ist zu (oder kam nicht zustande). */
	public boolean onSocketClosed() {
		if (!usesSocket()) {
			return false;
		}
		end(phase == Phase.CONNECTED ? "peer_lost" : "connection");
		return true;
	}

	/** Zeitüberwachung, falls der Server schweigt. */
	public boolean tick(long now) {
		long waited = now - since;
		switch (phase) {
			case DIALING, ANSWERING -> {
				if (waited > CONNECT_TIMEOUT_MS) {
					end("connection");
					return true;
				}
			}
			case RINGING, INCOMING -> {
				if (waited > RING_TIMEOUT_MS) {
					end(phase == Phase.INCOMING ? "missed" : "timeout");
					return true;
				}
			}
			default -> {
				// IDLE, CONNECTED: nichts
			}
		}
		return false;
	}

	// ------------------------------------------------------------------ intern

	private void start(Phase next, @Nullable String id, UUID friend, String name, long now) {
		phase = next;
		callId = id;
		peer = friend;
		peerName = name;
		since = now;
		connectedAt = 0;
		muted = false;
		camera = false;
		peerMuted = false;
		peerCamera = false;
		peerPose = CallProtocol.Pose.REST;
		peerPoseAt = 0;
	}

	private void end(String reason) {
		lastEnd = reason;
		lastPeerName = peerName;
		ended++;
		phase = Phase.IDLE;
		callId = null;
		peer = null;
		peerName = "";
		muted = false;
		camera = false;
		peerMuted = false;
		peerCamera = false;
		peerPose = CallProtocol.Pose.REST;
		peerPoseAt = 0;
	}
}
