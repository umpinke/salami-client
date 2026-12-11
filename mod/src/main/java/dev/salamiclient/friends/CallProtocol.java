package dev.salamiclient.friends;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.jetbrains.annotations.Nullable;

import java.nio.ByteBuffer;
import java.util.Locale;
import java.util.UUID;

/**
 * Nachrichten eines Anrufs nach {@code docs/CALLS.md}: Ton-Frames (binär), Steuer-Nachrichten (JSON)
 * und die Haltung der Figur („Kamera“). Reine Datenumwandlung ohne Netz und ohne Minecraft – alles,
 * was vom Netz kommt, wird hier begrenzt; kaputte Daten ergeben {@code null} oder die Ruhehaltung,
 * nie eine Ausnahme.
 */
public final class CallProtocol {
	/** Erstes Byte eines Ton-Frames. */
	public static final byte KIND_AUDIO = 1;
	/** Größter Binär-Frame (Kopf + Opus-Paket). */
	public static final int MAX_FRAME_BYTES = 1500;
	public static final int AUDIO_HEADER_BYTES = 3;
	/** Größter Text-Frame, den der Server weiterleitet. */
	public static final int MAX_TEXT_BYTES = 512;
	/** Größte Text-Nachricht, die überhaupt gelesen wird (Server-Nachrichten sind klein). */
	public static final int MAX_INCOMING_TEXT = 4096;
	public static final int SAMPLE_RATE = 48_000;
	/** 20 ms bei 48 kHz. */
	public static final int FRAME_SAMPLES = 960;
	public static final int BITRATE = 24_000;
	/** Haltung höchstens so oft pro Sekunde senden (der Vertrag erlaubt 15). */
	public static final int POSE_PER_SECOND = 10;
	private static final int MAX_EMOTE_ID = 32;

	private CallProtocol() {}

	// ------------------------------------------------------------------ Ton

	/** Ein Opus-Paket als Binär-Frame: {@code 1, seq (uint16 BE), Paket}; {@code null}, wenn es nicht passt. */
	public static byte @Nullable [] audioFrame(int sequence, byte[] opus, int length) {
		if (length <= 0 || length > opus.length || length + AUDIO_HEADER_BYTES > MAX_FRAME_BYTES) {
			return null;
		}
		byte[] frame = new byte[length + AUDIO_HEADER_BYTES];
		frame[0] = KIND_AUDIO;
		frame[1] = (byte) (sequence >>> 8);
		frame[2] = (byte) sequence;
		System.arraycopy(opus, 0, frame, AUDIO_HEADER_BYTES, length);
		return frame;
	}

	/** Empfangenes Ton-Paket. */
	public record Audio(int sequence, byte[] opus) {}

	/** Liest einen Binär-Frame; {@code null} bei unbekannter Art, zu kurzen oder zu langen Frames. */
	public static @Nullable Audio parseAudio(@Nullable ByteBuffer frame) {
		if (frame == null) {
			return null;
		}
		int length = frame.remaining();
		if (length <= AUDIO_HEADER_BYTES || length > MAX_FRAME_BYTES) {
			return null;
		}
		int start = frame.position();
		if (frame.get(start) != KIND_AUDIO) {
			return null;
		}
		int sequence = (frame.get(start + 1) & 0xFF) << 8 | (frame.get(start + 2) & 0xFF);
		byte[] opus = new byte[length - AUDIO_HEADER_BYTES];
		for (int i = 0; i < opus.length; i++) {
			opus[i] = frame.get(start + AUDIO_HEADER_BYTES + i);
		}
		return new Audio(sequence, opus);
	}

	public static @Nullable Audio parseAudio(byte[] frame) {
		return parseAudio(ByteBuffer.wrap(frame));
	}

	// ------------------------------------------------------------------ Steuer-Nachrichten

	public static String auth(String token) {
		JsonObject json = typed("auth");
		json.addProperty("token", token);
		return json.toString();
	}

	public static String call(UUID to) {
		JsonObject json = typed("call");
		json.addProperty("to", to.toString());
		return json.toString();
	}

	public static String answer(String callId) {
		JsonObject json = typed("answer");
		json.addProperty("callId", callId);
		return json.toString();
	}

	public static String hangup() {
		return typed("hangup").toString();
	}

	public static String camera(boolean on) {
		JsonObject json = typed("cam");
		json.addProperty("on", on);
		return json.toString();
	}

	public static String mute(boolean on) {
		JsonObject json = typed("mute");
		json.addProperty("on", on);
		return json.toString();
	}

	private static JsonObject typed(String type) {
		JsonObject json = new JsonObject();
		json.addProperty("type", type);
		return json;
	}

	/** Text-Frame als JSON-Objekt; {@code null}, wenn er zu lang oder kein JSON-Objekt ist. */
	public static @Nullable JsonObject parse(@Nullable CharSequence text) {
		if (text == null || text.length() > MAX_INCOMING_TEXT) {
			return null;
		}
		try {
			JsonElement json = JsonParser.parseString(text.toString());
			return json.isJsonObject() ? json.getAsJsonObject() : null;
		} catch (RuntimeException | StackOverflowError e) {
			return null;
		}
	}

	/** {@code type} einer Nachricht oder {@code ""}. */
	public static String type(JsonObject json) {
		String type = text(json, "type");
		return type != null ? type : "";
	}

	/** Wahrheitswert eines Felds; alles andere als {@code true} gilt als {@code false}. */
	public static boolean flag(JsonObject json, String key) {
		JsonElement value = json.get(key);
		try {
			return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isBoolean() && value.getAsBoolean();
		} catch (RuntimeException e) {
			return false;
		}
	}

	/** Anruf-Kennung des Servers (16 Hex-Zeichen); großzügig gelesen, aber nie etwas anderes als kurze Hex-/Wortzeichen. */
	public static @Nullable String callId(JsonObject json) {
		String id = FriendsApi.string(json, "callId");
		return id != null && id.matches("[0-9A-Za-z_-]{1,64}") ? id : null;
	}

	/**
	 * Grund für das Ende als Schlüssel-Endung für die Sprachdatei ({@code salami.calls.end.<grund>});
	 * Unbekanntes wird zu {@code other}.
	 */
	public static String reason(@Nullable String raw) {
		if (raw == null) {
			return "other";
		}
		return switch (raw) {
			case "not_friends", "offline", "unavailable", "busy", "self", "rate", "declined", "hangup", "timeout", "canceled",
				"peer_lost", "removed", "limit", "answered", "local", "connection" -> raw;
			default -> "other";
		};
	}

	// ------------------------------------------------------------------ Haltung („Kamera“)

	/**
	 * Haltung der Figur. {@code yaw}: Kopf links/rechts relativ zum Körper (−90…90), {@code pitch}: −90…90,
	 * {@code body}: Körperdrehung 0…360, {@code swing}/{@code walk}/{@code level}: 0…1.
	 */
	public record Pose(float yaw, float pitch, float body, float swing, boolean sneak, float walk, float level, @Nullable String emote) {
		public static final Pose REST = new Pose(0, 0, 0, 0, false, 0, 0, null);

		/** Dieselbe Haltung mit begrenzten Werten (auch für das, was wir selbst senden). */
		public Pose clamped() {
			return new Pose(range(yaw, -90, 90), range(pitch, -90, 90), wrap360(body), range(swing, 0, 1), sneak, range(walk, 0, 1),
				range(level, 0, 1), emoteId(emote));
		}

		/** Als {@code pose}-Nachricht; Zahlen gerundet, damit der Frame klein bleibt. */
		public String toMessage() {
			Pose p = clamped();
			JsonObject json = typed("pose");
			json.addProperty("yaw", round(p.yaw, 10));
			json.addProperty("pitch", round(p.pitch, 10));
			json.addProperty("body", round(p.body, 10));
			json.addProperty("swing", round(p.swing, 100));
			json.addProperty("sneak", p.sneak);
			json.addProperty("walk", round(p.walk, 100));
			json.addProperty("level", round(p.level, 100));
			if (p.emote != null) {
				json.addProperty("emote", p.emote);
			} else {
				json.add("emote", com.google.gson.JsonNull.INSTANCE);
			}
			return json.toString();
		}

		/** Aus einer {@code pose}-Nachricht; fehlende oder kaputte Felder = Ruhehaltung. */
		public static Pose parse(@Nullable JsonObject json) {
			if (json == null) {
				return REST;
			}
			return new Pose(number(json, "yaw"), number(json, "pitch"), number(json, "body"), number(json, "swing"), flag(json, "sneak"),
				number(json, "walk"), number(json, "level"), text(json, "emote")).clamped();
		}
	}

	/** Nur echte Zeichenketten (keine Zahlen oder Wahrheitswerte, die Gson sonst als Text liefert). */
	private static @Nullable String text(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isString() ? value.getAsString() : null;
	}

	private static float number(JsonObject json, String key) {
		JsonElement value = json.get(key);
		try {
			if (value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isNumber()) {
				return value.getAsFloat();
			}
		} catch (RuntimeException e) {
			// unten: Ruhewert
		}
		return 0f;
	}

	/** Begrenzen; NaN und unendliche Werte werden 0 (bzw. die nächste Grenze). */
	static float range(float value, float min, float max) {
		if (Float.isNaN(value)) {
			return Math.max(min, Math.min(max, 0f));
		}
		return Math.max(min, Math.min(max, value));
	}

	static float wrap360(float degrees) {
		if (Float.isNaN(degrees) || Float.isInfinite(degrees)) {
			return 0f;
		}
		float wrapped = degrees % 360f;
		if (wrapped < 0) {
			wrapped += 360f;
		}
		return wrapped >= 360f ? 0f : wrapped;
	}

	private static @Nullable String emoteId(@Nullable String raw) {
		if (raw == null || raw.isEmpty() || raw.length() > MAX_EMOTE_ID) {
			return null;
		}
		String id = raw.toLowerCase(Locale.ROOT);
		return id.matches("[a-z0-9_-]+") ? id : null;
	}

	private static float round(float value, int factor) {
		return Math.round(value * factor) / (float) factor;
	}
}
