package dev.salamiclient.friends;

import com.google.gson.JsonObject;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.modules.social.FriendsModule;
import dev.salamiclient.util.Chat;
import dev.salamiclient.util.Sounds;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.util.Mth;
import org.jetbrains.annotations.Nullable;

import java.nio.ByteBuffer;
import java.util.UUID;

/**
 * Anrufe unter Freunden im Spiel (Vertrag: {@code docs/CALLS.md}): Sprachanruf über den Salami-Server
 * und die „Kamera“, die nur die Haltung der eigenen Figur überträgt – nie ein echtes Bild.
 *
 * <p>Läuft wie {@link Friends} auf dem Client-Thread ({@link #tick} jeden Tick, auch im Hauptmenü);
 * der Zustand steckt in {@link CallMachine}, diese Klasse führt aus, was daraus folgt: WebSocket
 * öffnen und schließen, Ton starten und stoppen, klingeln. Das Mikrofon ist nur offen, solange
 * {@link CallMachine#microphoneAllowed()} gilt – also nie beim Klingeln; aufgezeichnet wird nichts.
 */
public final class Calls {
	/** Geglättete Haltung der Figur des anderen, fertig zum Zeichnen. {@code turn}: Körperdrehung zur Kamera in Grad. */
	public record FigureView(float yaw, float pitch, float turn, float swing, boolean sneak, float walk, float level) {
		public static final FigureView REST = new FigureView(0, 0, 0, 0, false, 0, 0);
	}

	private static final int RING_EVERY_TICKS = 40;
	private static final int POSE_EVERY_TICKS = 20 / CallProtocol.POSE_PER_SECOND;
	/** Kommt so lange keine Haltung, steht die Figur wieder ruhig. */
	private static final long POSE_STALE_MS = 3_000L;
	private static final long NOTICE_MS = 6_000L;

	private static final CallMachine machine = new CallMachine();
	private static @Nullable CallSocket socket;
	private static volatile @Nullable CallAudio audio;
	/** Nachricht, die nach der Anmeldung ({@code ready}) rausgeht: {@code call} oder {@code answer}. */
	private static @Nullable String pending;
	private static int seenEnded;
	private static int ticks;
	private static @Nullable Component notice;
	private static long noticeUntil;
	private static boolean audioWarned;

	// Glättung der Figur
	private static float shownYaw;
	private static float shownPitch;
	private static float shownSwing;
	private static float shownWalk;
	private static float shownLevel;
	private static float bodyReference;
	private static float shownTurn;
	private static long shownAt;

	private Calls() {}

	// ------------------------------------------------------------------ Abfragen (Oberfläche)

	public static CallMachine.Phase phase() {
		return machine.phase();
	}

	public static boolean idle() {
		return machine.idle();
	}

	public static @Nullable UUID peer() {
		return machine.peer();
	}

	public static String peerName() {
		return machine.peerName();
	}

	public static long seconds() {
		return machine.seconds(System.currentTimeMillis());
	}

	public static boolean muted() {
		return machine.muted();
	}

	public static boolean cameraOn() {
		return machine.camera();
	}

	public static boolean peerMuted() {
		return machine.peerMuted();
	}

	public static boolean peerCameraOn() {
		return machine.peerCamera();
	}

	/** Eigene Sprechlautstärke 0…1 (0 ohne Gespräch oder stumm). */
	public static float ownLevel() {
		CallAudio current = audio;
		return current != null ? current.ownLevel() : 0f;
	}

	/** Sprechlautstärke des anderen: gemessen am empfangenen Ton, sonst das, was seine Kamera meldet. */
	public static float peerLevel() {
		CallAudio current = audio;
		float heard = current != null ? current.peerLevel() : 0f;
		return Math.max(heard, machine.peerCamera() ? machine.peerPose().level() : 0f);
	}

	/** {@code true}, wenn im Gespräch kein Mikrofon gefunden wurde (man hört dann nur zu). */
	public static boolean microphoneMissing() {
		CallAudio current = audio;
		return current != null && Boolean.FALSE.equals(current.microphoneWorks());
	}

	/** Kurze Rückmeldung für das Freunde-Menü (Anruf beendet, besetzt …) oder {@code null}. */
	public static @Nullable Component notice() {
		if (notice != null && System.currentTimeMillis() > noticeUntil) {
			notice = null;
		}
		return notice;
	}

	/** Darf dieser Freund jetzt angerufen werden? */
	public static boolean canCall(Friends.@Nullable Friend friend) {
		return friend != null && friend.callable() && machine.idle() && Friends.status() == Friends.Status.ONLINE;
	}

	/** Haltung der Figur des anderen für dieses Bild (geglättet); Ruhehaltung ohne Kamera. */
	public static FigureView figure() {
		long now = System.currentTimeMillis();
		CallProtocol.Pose target = machine.peerCamera() && now - machine.peerPoseAt() < POSE_STALE_MS ? machine.peerPose() : CallProtocol.Pose.REST;
		float dt = shownAt == 0 ? 1f : Math.min(1f, (now - shownAt) / 1000f);
		shownAt = now;
		float k = 1f - (float) Math.exp(-dt * 14f);
		shownYaw += (target.yaw() - shownYaw) * k;
		shownPitch += (target.pitch() - shownPitch) * k;
		shownSwing += (target.swing() - shownSwing) * k;
		shownWalk += (target.walk() - shownWalk) * k;
		float level = peerLevel();
		shownLevel += (level - shownLevel) * (level > shownLevel ? 1f - (float) Math.exp(-dt * 30f) : 1f - (float) Math.exp(-dt * 6f));
		// Die Kamera steht vor der Figur: gezeigt wird nicht die Himmelsrichtung, sondern wie weit sich der
		// Körper gerade weggedreht hat – die Bezugsrichtung zieht langsam nach.
		float delta = Mth.wrapDegrees(target.body() - bodyReference);
		bodyReference = CallProtocol.wrap360(bodyReference + delta * (1f - (float) Math.exp(-dt * 1.6f)));
		float turn = CallProtocol.range(Mth.wrapDegrees(target.body() - bodyReference), -50, 50);
		shownTurn += (turn - shownTurn) * k;
		return new FigureView(shownYaw, shownPitch, shownTurn, shownSwing, target.sneak(), shownWalk, shownLevel);
	}

	/**
	 * Eigene „Kamera“ als Vorschau: dieselbe Haltung, die gerade an den Freund geht ({@link #ownPose}),
	 * damit man im Spiel sieht, was der andere sieht. Ohne Körperdrehung (die zeigt nur die Gegenseite).
	 */
	public static FigureView ownFigure(Minecraft mc) {
		CallProtocol.Pose pose = ownPose(mc);
		return new FigureView(pose.yaw(), pose.pitch(), 0f, pose.swing(), pose.sneak(), pose.walk(), pose.level());
	}

	// ------------------------------------------------------------------ Aktionen

	/** Freund anrufen (aus dem Freunde-Menü). */
	public static void call(UUID friendId) {
		Friends.Friend friend = Friends.friend(friendId);
		if (friend == null || !machine.idle()) {
			return;
		}
		if (Friends.status() != Friends.Status.ONLINE || Friends.currentToken() == null) {
			setNotice(Component.translatable("salami.friends.notice.not_connected"));
			return;
		}
		if (!friend.callable()) {
			setNotice(Component.translatable("salami.calls.end.unavailable", friend.name()));
			return;
		}
		if (machine.dial(friend.uuid(), friend.name(), System.currentTimeMillis())) {
			notice = null;
			open(CallProtocol.call(friend.uuid()));
		}
	}

	/** Klingelnden Anruf annehmen – erst jetzt wird verbunden, das Mikrofon öffnet sich mit dem Gespräch. */
	public static void accept() {
		String id = machine.callId();
		if (id != null && machine.accept(System.currentTimeMillis())) {
			open(CallProtocol.answer(id));
		}
	}

	public static void decline() {
		String id = machine.callId();
		if (id == null || !machine.decline()) {
			return;
		}
		seenEnded = machine.endedCount(); // eigenes Ablehnen nicht melden
		FriendsApi api = Friends.currentApi();
		String token = Friends.currentToken();
		if (api != null && token != null) {
			api.declineCall(token, id).whenComplete((ok, failure) -> {
				if (failure != null) {
					SalamiClient.LOG.debug("Anruf ablehnen fehlgeschlagen: {}", FriendsApi.unwrap(failure).toString());
				}
			});
		}
	}

	/** Auflegen, eigenen Anruf abbrechen oder (beim Klingeln) ablehnen. */
	public static void hangup() {
		if (machine.phase() == CallMachine.Phase.INCOMING) {
			decline();
			return;
		}
		if (!machine.hangup()) {
			return;
		}
		seenEnded = machine.endedCount();
		CallSocket current = socket;
		socket = null;
		pending = null;
		if (current != null) {
			current.send(CallProtocol.hangup());
			current.close();
		}
		sync();
	}

	public static void toggleMute() {
		if (machine.setMuted(!machine.muted())) {
			send(CallProtocol.mute(machine.muted()));
			CallAudio current = audio;
			if (current != null) {
				current.setMuted(machine.muted());
			}
		}
	}

	public static void toggleCamera() {
		if (machine.setCamera(!machine.camera())) {
			send(CallProtocol.camera(machine.camera()));
		}
	}

	// ------------------------------------------------------------------ Laufzeit

	/** Jeden Client-Tick (aus {@link Friends#tick}). */
	static void tick(Minecraft mc) {
		ticks++;
		FriendsModule module = FriendsModule.instance();
		if (module == null || !module.isEnabled()) {
			if (!machine.idle()) {
				hangup();
			}
			return;
		}
		if (machine.idle() && socket == null && audio == null) {
			return;
		}
		machine.tick(System.currentTimeMillis());
		sync();
		switch (machine.phase()) {
			case INCOMING -> {
				if (module.ringtone() && ticks % RING_EVERY_TICKS == 0) {
					ring(true);
				}
			}
			case DIALING, RINGING -> {
				if (module.ringtone() && ticks % (RING_EVERY_TICKS * 2) == 0) {
					ring(false);
				}
			}
			case CONNECTED -> {
				CallAudio current = audio;
				if (current != null) {
					current.setGains(module.micGain(), module.speakerGain());
					current.setDevices(module.microphone(), module.speaker());
					current.setMuted(machine.muted());
					if (!audioWarned && Boolean.FALSE.equals(current.microphoneWorks())) {
						audioWarned = true;
						Chat.warn("salami.calls.no_microphone");
						setNotice(Component.translatable("salami.calls.no_microphone"));
					}
				}
				if (machine.camera() && ticks % POSE_EVERY_TICKS == 0) {
					send(ownPose(mc).toMessage());
				}
			}
			default -> {
				// ANSWERING, IDLE
			}
		}
	}

	/** Modul aus oder Server gewechselt: alles beenden. */
	static void reset() {
		if (!machine.idle()) {
			hangup();
		}
	}

	/** SSE-Ereignis {@code call} der Live-Verbindung. */
	static void onEvent(Minecraft mc, JsonObject event) {
		FriendsModule module = FriendsModule.instance();
		String state = FriendsApi.string(event, "state");
		String id = CallProtocol.callId(event);
		if (state == null || id == null) {
			return;
		}
		if (state.equals("ended")) {
			if (machine.onRingEnded(id, FriendsApi.string(event, "reason"))) {
				sync();
			}
			return;
		}
		if (!state.equals("ringing") || module == null || !module.acceptCalls()) {
			return;
		}
		// Nur Freunde dürfen klingeln – und der Name kommt aus der eigenen Liste, nicht aus dem Ereignis
		UUID from = FriendsApi.uuid(event, "from");
		Friends.Friend friend = from != null ? Friends.friend(from) : null;
		if (friend == null) {
			return;
		}
		if (machine.incoming(id, friend.uuid(), friend.name(), System.currentTimeMillis())) {
			notice = null;
			ticks = 0;
			if (module.ringtone()) {
				ring(true);
			}
			if (mc.screen == null) {
				if (module.acceptKey().isBound() && module.declineKey().isBound()) {
					Chat.infoLong("salami.calls.chat.incoming_keys", friend.name(), module.acceptKey().label(), module.declineKey().label());
				} else {
					Chat.infoLong("salami.calls.chat.incoming", friend.name(), SalamiClient.menuKeyName());
				}
			}
		}
	}

	/** Bringt Verbindung und Ton in Einklang mit dem Zustand und meldet ein Ende. */
	private static void sync() {
		if (!machine.usesSocket() && socket != null) {
			CallSocket current = socket;
			socket = null;
			pending = null;
			current.close();
		}
		CallAudio current = audio;
		if (machine.microphoneAllowed() && current == null) {
			start();
		} else if (!machine.microphoneAllowed() && current != null) {
			audio = null;
			current.stop();
		}
		if (machine.endedCount() != seenEnded) {
			seenEnded = machine.endedCount();
			String reason = machine.lastEnd() != null ? machine.lastEnd() : "other";
			String name = machine.lastPeerName().isEmpty() ? "?" : machine.lastPeerName();
			if (!reason.equals("answered") && !reason.equals("local")) {
				Component text = Component.translatable("salami.calls.end." + reason, name);
				setNotice(text);
				Chat.info("salami.calls.end." + reason, name);
				Sounds.ui(SoundEvents.UI_BUTTON_CLICK.value(), 0.7f, 0.3f);
			}
		}
	}

	private static void start() {
		CallSocket current = socket;
		if (current == null) {
			return;
		}
		audioWarned = false;
		shownAt = 0;
		try {
			CallAudio started = new CallAudio(current::send);
			FriendsModule module = FriendsModule.instance();
			if (module != null) {
				started.setGains(module.micGain(), module.speakerGain());
				started.setDevices(module.microphone(), module.speaker());
			}
			started.start();
			audio = started;
			Sounds.ui(SoundEvents.EXPERIENCE_ORB_PICKUP, 1.2f, 0.3f);
		} catch (RuntimeException | LinkageError e) {
			// z. B. Opus-Bibliothek fehlt in der Jar: Gespräch ohne Ton ist sinnlos
			SalamiClient.LOG.warn("Anruf: Ton nicht verfügbar", e);
			hangup();
			setNotice(Component.translatable("salami.calls.end.other", ""));
		}
	}

	private static void open(String firstCommand) {
		FriendsApi api = Friends.currentApi();
		String token = Friends.currentToken();
		if (api == null || token == null) {
			machine.onSocketClosed();
			sync();
			return;
		}
		Minecraft mc = Minecraft.getInstance();
		pending = firstCommand;
		CallSocket[] holder = new CallSocket[1];
		CallSocket opened = api.callSocket(new CallSocket.Handler() {
			@Override
			public void onOpen() {
				// läuft ggf. vor der Zuweisung unten – deshalb über den Client-Thread
				mc.execute(() -> {
					if (socket == holder[0] && holder[0] != null) {
						holder[0].send(CallProtocol.auth(token));
					}
				});
			}

			@Override
			public void onText(String text) {
				JsonObject message = CallProtocol.parse(text);
				if (message == null) {
					return;
				}
				mc.execute(() -> {
					if (socket != holder[0] || holder[0] == null) {
						return;
					}
					if (CallProtocol.type(message).equals("ready")) {
						if (pending != null) {
							holder[0].send(pending);
							pending = null;
						}
						return;
					}
					if (machine.onMessage(message, System.currentTimeMillis())) {
						sync();
					}
				});
			}

			@Override
			public void onBinary(ByteBuffer frame) {
				CallAudio current = audio;
				CallProtocol.Audio packet = current != null ? CallProtocol.parseAudio(frame) : null;
				if (packet != null) {
					current.receive(packet);
				}
			}

			@Override
			public void onClosed(int code, @Nullable Throwable failure) {
				if (failure != null) {
					SalamiClient.LOG.debug("Anruf-Verbindung beendet ({}): {}", code, failure.toString());
				}
				mc.execute(() -> {
					if (socket == holder[0] && holder[0] != null) {
						socket = null;
						pending = null;
						machine.onSocketClosed();
						sync();
					}
				});
			}
		});
		holder[0] = opened;
		socket = opened;
	}

	private static void send(String message) {
		CallSocket current = socket;
		if (current != null && machine.phase() == CallMachine.Phase.CONNECTED) {
			current.send(message);
		}
	}

	private static void ring(boolean incoming) {
		if (incoming) {
			Sounds.ui(SoundEvents.NOTE_BLOCK_BELL.value(), 1.0f, 0.6f);
		} else {
			Sounds.ui(SoundEvents.NOTE_BLOCK_HARP.value(), 0.8f, 0.25f);
		}
	}

	private static void setNotice(Component text) {
		notice = text;
		noticeUntil = System.currentTimeMillis() + NOTICE_MS;
	}

	/** Haltung der eigenen Figur für die „Kamera“; ohne Welt (Hauptmenü) die Ruhehaltung mit Sprechlautstärke. */
	static CallProtocol.Pose ownPose(Minecraft mc) {
		float level = ownLevel();
		LocalPlayer player = mc.player;
		if (player == null) {
			return new CallProtocol.Pose(0, 0, 0, 0, false, 0, level, null);
		}
		Emote emote = Emotes.current();
		return new CallProtocol.Pose(
			Mth.wrapDegrees(player.getYHeadRot() - player.yBodyRot),
			player.getXRot(),
			player.yBodyRot,
			//? if >=26.3 {
			/*player.getSwingAnimation(1f),
			*///?} else
			player.getAttackAnim(1f),
			player.isCrouching(),
			player.walkAnimation.speed(),
			level,
			emote != null ? emote.id() : null).clamped();
	}

	// ------------------------------------------------------------------ Tests

	/** Für Gametests: Zustand wie in einem laufenden Gespräch (ohne Netz und Ton), um die Anzeige zu prüfen. */
	public static CallMachine machineForTests() {
		return machine;
	}
}
