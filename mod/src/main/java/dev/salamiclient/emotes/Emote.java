package dev.salamiclient.emotes;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.cosmetics.CatalogEntry;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;

/**
 * Ein Emote als Daten: Schlüsselbilder für Kopf, Arme und Beine des Spielermodells. Die Liste kommt
 * aus dem Emote-Katalog ({@link EmoteCatalog}) – vom Salami-Server, damit neue Emotes kein Update
 * brauchen, sonst aus der Kopie in der Mod. Format und Grenzen wie auf dem Server
 * ({@code server/capes/emotes.mjs}); hier wird alles noch einmal geprüft.
 *
 * <p>Arme und Beine können sich dabei am Gelenk biegen ({@code bend}), der Oberkörper an der Taille ({@link Waist}); gerechnet
 * wird das in {@link Joints}. Ein Emote kann außerdem die ganze Figur bewegen ({@link Body}) und etwas mitbringen: Requisiten an
 * einem Körperteil ({@link Prop}), einen Wurf ({@link Throw}), Geräusche ({@link Sound}), Partikel
 * ({@link Particles}) und eine Verwandlung ({@link Costume}) – die Dinge aus Würfeln ({@link BoxModel}),
 * mit denselben Texturen wie Hüte, und alles nur zum Ansehen.
 */
public final class Emote {
	/** Endlose Emotes (Tanzen, T-Pose) hören spätestens nach dieser Zeit auf. */
	public static final long MAX_LOOP_MS = 15_000L;
	private static final float MAX_SECONDS = 15f;
	private static final int MAX_KEYS = 32;
	private static final float MAX_DEGREES = 720f;
	/** Die ganze Figur darf weiter weg und sich öfter drehen als ein Arm. */
	private static final float MAX_BODY_PIXELS = 64f;
	private static final float MAX_BODY_DEGREES = 1080f;

	/** So weit (Grad) biegen sich Ellbogen und Knie; die Taille um x, y und z. */
	private static final float MAX_BEND = 130f;
	private static final float[] MAX_WAIST = {100f, 45f, 60f};
	/** Werte je Schlüsselbild eines Körperteils: Drehung (x, y, z) und Biegung des Gelenks ({@link Joints#vector}). */
	static final int TRACK_VALUES = 5;

	/** Körperteile, die ein Emote bewegen kann. */
	public enum Part {
		HEAD(null),
		RIGHT_ARM(Joints.Part.RIGHT_ARM),
		LEFT_ARM(Joints.Part.LEFT_ARM),
		RIGHT_LEG(Joints.Part.RIGHT_LEG),
		LEFT_LEG(Joints.Part.LEFT_LEG);

		/** Sein Gelenk; der Kopf hat keins. */
		final Joints.@Nullable Part joint;

		Part(Joints.@Nullable Part joint) {
			this.joint = joint;
		}
	}

	/** Woran eine Requisite hängen kann. */
	public enum Limb {
		HEAD(null),
		BODY(Joints.Part.BODY),
		RIGHT_ARM(Joints.Part.RIGHT_ARM),
		LEFT_ARM(Joints.Part.LEFT_ARM),
		RIGHT_LEG(Joints.Part.RIGHT_LEG),
		LEFT_LEG(Joints.Part.LEFT_LEG);

		/** Sein Gelenk; der Kopf hat keins. */
		public final Joints.@Nullable Part joint;

		Limb(Joints.@Nullable Part joint) {
			this.joint = joint;
		}
	}

	/**
	 * Requisite: ein Modell, das von {@code from} bis {@code to} (Sekunden; {@code to} < 0 = bis zum
	 * Schluss) an einem Körperteil hängt. {@code at} in Pixeln ab dessen Gelenk, {@code rot} in Radiant. {@code other}: an der
	 * Nebenhälfte (Oberarm, Oberschenkel, Hüfte) statt an Unterarm, Unterschenkel, Brust.
	 */
	public record Prop(Limb on, boolean other, float from, float to, float[] at, float[] rot, float scale, BoxModel model) {
		public boolean visibleAt(float t) {
			return t >= from && (to < 0f || t < to);
		}
	}

	/**
	 * Wurf: zum Zeitpunkt {@code t} fliegt das Modell in Blickrichtung los – {@code speed} Blöcke je
	 * Tick, {@code up} zusätzlich nach oben, {@code gravity} zieht es herunter, {@code spin} dreht es
	 * (Radiant je Tick). {@code impact}: was beim Aufprall zu sehen ist ({@code none}, {@code snow},
	 * {@code poof}). Es trifft niemanden.
	 */
	public record Throw(float t, float speed, float up, float gravity, float scale, float spin, String impact, BoxModel model) {}

	/** Geräusch zum Zeitpunkt {@code t}; die Namen stehen in {@link #SOUNDS}. */
	public record Sound(float t, String sound) {}

	/** Welche Partikel von Minecraft eine Quelle ausstößt (siehe {@link EmoteEffects}). */
	public enum ParticleKind {
		PORTAL,
		SOUL,
		ENCHANT,
		FLAME,
		SMOKE,
		HEART,
		NOTE,
		SNOW,
		SPARK
	}

	/**
	 * Partikelquelle an einem Körperteil: von {@code from} bis {@code to} (Sekunden; {@code to} < 0 = bis
	 * zum Schluss) {@code rate} Stück je Sekunde, bis zu {@code spread} Pixel um {@code at} gestreut. {@code other} wie bei {@link Prop}.
	 */
	public record Particles(ParticleKind kind, float from, float to, Limb on, boolean other, float[] at, float rate, float spread) {
		/** So viele Partikel sind bis zur Zeit {@code t} (Sekunden seit Beginn) entstanden. */
		public int bornUntil(float t) {
			if (t < from) {
				return 0;
			}
			return (int) Math.floor(((to < 0f ? t : Math.min(t, to)) - from) * rate) + 1;
		}
	}

	/** Ein Teil einer Verwandlung, das sich um {@code at} dreht wie das Körperteil {@code follow}. */
	public record Piece(Part follow, float[] at, float[] rot, BoxModel model) {}

	/**
	 * Verwandlung: solange das Emote läuft, steht diese Figur anstelle des Spielers. {@code body} sind
	 * die festen Teile ({@code null}, wenn alle folgen), {@code pieces} bewegen sich nach {@code tracks}.
	 * Maße im Raum des Spielermodells (Nullpunkt mitten im Hals, Boden bei y 24).
	 */
	public record Costume(float scale, float hop, float hopCycle, @Nullable BoxModel body, List<Piece> pieces, List<Track> tracks) {
		/** Bewegung für dieses Körperteil oder {@code null}. */
		public @Nullable Track track(Part part) {
			for (Track track : tracks) {
				if (track.part() == part) {
					return track;
				}
			}
			return null;
		}
	}

	/** Wie auf dem Server. */
	private static final int MAX_PROPS = 8;
	private static final int MAX_SOUNDS = 8;
	private static final int MAX_PARTICLES = 6;
	private static final List<String> IMPACTS = List.of("none", "snow", "poof");
	public static final List<String> SOUNDS = List.of("snowball", "snow", "bell", "pop", "whoosh", "boom", "portal", "chime", "step", "eat", "guitar");

	/** Worauf sich die Winkel beziehen. */
	public enum Base {
		/** Die Winkel gelten direkt. */
		NONE,
		/** Zur normalen Haltung des Körperteils addiert (Kopf: Blickrichtung bleibt). */
		CURRENT,
		/** Zur Blickrichtung des Kopfs addiert (z. B. der zeigende Arm). */
		HEAD
	}

	/**
	 * Weg von einem Schlüsselbild zum nächsten. Die Formeln stehen genauso im Launcher
	 * ({@code curveAt} in {@code salami-cosmetics-service.ts}), damit die Vorschau dasselbe zeigt.
	 */
	public enum Curve {
		/** Weich an und ab. */
		SINE,
		LINEAR,
		/** Zieht an. */
		IN,
		/** Bremst ab. */
		OUT,
		/** Schwingt ein wenig über das Ziel hinaus. */
		BACK,
		/** Federt am Ziel nach. */
		BOUNCE,
		/** Bleibt stehen und springt erst am Ende. */
		HOLD;

		private static final double OVERSHOOT = 1.70158;

		/** Anteil des Wegs (meist 0..1) beim Anteil {@code f} (0..1) der Zeit. */
		public float at(float f) {
			double x = f;
			return (float) switch (this) {
				case SINE -> (1 - Math.cos(Math.PI * x)) / 2;
				case LINEAR -> x;
				case IN -> x * x * x;
				case OUT -> 1 - (1 - x) * (1 - x) * (1 - x);
				case BACK -> 1 + (OVERSHOOT + 1) * (x - 1) * (x - 1) * (x - 1) + OVERSHOOT * (x - 1) * (x - 1);
				case BOUNCE -> bounce(x);
				case HOLD -> x < 1 ? 0 : 1;
			};
		}

		private static double bounce(double x) {
			double n = 7.5625;
			double d = 2.75;
			if (x < 1 / d) {
				return n * x * x;
			}
			if (x < 2 / d) {
				return n * (x - 1.5 / d) * (x - 1.5 / d) + 0.75;
			}
			if (x < 2.5 / d) {
				return n * (x - 2.25 / d) * (x - 2.25 / d) + 0.9375;
			}
			return n * (x - 2.625 / d) * (x - 2.625 / d) + 0.984375;
		}
	}

	/** Schlüsselbild: Zeit in Sekunden, Werte (Drehung in Radiant, Platz in Pixeln) und der Weg zum nächsten. */
	public record Key(float t, float[] values, Curve curve) {}

	/**
	 * Schlüsselbilder zur Zeit {@code t} nach {@code out}. Mit {@code cycle > 0} wiederholen sie sich in
	 * diesem Takt (vom letzten zurück zum ersten), sonst laufen sie einmal und halten das letzte.
	 */
	private static void sample(Key[] keys, float cycle, float t, float[] out) {
		int n = keys.length;
		Key from;
		Key to;
		float span;
		float into;
		if (n == 1) {
			System.arraycopy(keys[0].values(), 0, out, 0, out.length);
			return;
		}
		if (cycle > 0f) {
			float tt = t % cycle;
			int next = 0;
			while (next < n && keys[next].t() <= tt) {
				next++;
			}
			// next = erstes Schlüsselbild nach tt; davor liegt next-1 (oder das letzte aus dem vorigen Durchlauf)
			from = keys[(next - 1 + n) % n];
			to = keys[next % n];
			float fromT = next == 0 ? from.t() - cycle : from.t();
			float toT = next == n ? to.t() + cycle : to.t();
			span = toT - fromT;
			into = tt - fromT;
		} else {
			if (t <= keys[0].t()) {
				System.arraycopy(keys[0].values(), 0, out, 0, out.length);
				return;
			}
			if (t >= keys[n - 1].t()) {
				System.arraycopy(keys[n - 1].values(), 0, out, 0, out.length);
				return;
			}
			int next = 1;
			while (keys[next].t() <= t) {
				next++;
			}
			from = keys[next - 1];
			to = keys[next];
			span = to.t() - from.t();
			into = t - from.t();
		}
		float f = from.curve().at(span <= 0f ? 1f : Math.max(0f, Math.min(1f, into / span)));
		for (int i = 0; i < out.length; i++) {
			out[i] = from.values()[i] + (to.values()[i] - from.values()[i]) * f;
		}
	}

	/** Bewegung eines Körperteils; {@code bends}: es biegt dabei sein Gelenk. */
	public record Track(Part part, Base base, float cycle, Key[] keys, boolean bends) {
		/**
		 * Drehung zur Zeit {@code t} (Sekunden seit Beginn) nach {@code out} = {x, y, z}; ist es länger ({@link #TRACK_VALUES}), auch
		 * die Biegung.
		 */
		public void sample(float t, float[] out) {
			Emote.sample(keys, cycle, t, out);
		}
	}

	/**
	 * Bewegung der ganzen Figur samt allem, was an ihr hängt: Sprung, Salto, Hinlegen. Gedreht wird um den
	 * Punkt (0, {@code pivot}, 0) im Raum des Spielermodells. Nur Optik – Hitbox, Name und Kamera bleiben.
	 */
	public record Body(float pivot, float cycle, Key[] keys) {
		/** Zur Zeit {@code t} nach {@code out}: Platz (x, y, z in Pixeln, unten ist positiv), dann Drehung (x, y, z). */
		public void sample(float t, float[] out) {
			Emote.sample(keys, cycle, t, out);
		}
	}

	/** Taille: Brust, Kopf und Arme drehen sich gegen die Hüfte. */
	public record Waist(float cycle, Key[] keys) {
		/** Drehung (x, y, z in Radiant) zur Zeit {@code t} nach {@code out}. */
		public void sample(float t, float[] out) {
			Emote.sample(keys, cycle, t, out);
		}
	}

	private final String id;
	private final Map<String, String> names;
	private final long durationMs;
	private final boolean loops;
	private final float iconTime;
	private final List<Track> tracks;
	private final @Nullable Body body;
	private final @Nullable Waist waist;
	private final List<Particles> particles;
	private final List<Prop> props;
	private final @Nullable Throw thrown;
	private final List<Sound> sounds;
	private final @Nullable Costume costume;
	private final @Nullable String reward;

	private Emote(String id, Map<String, String> names, long durationMs, boolean loops, float iconTime, List<Track> tracks,
			@Nullable Body body, @Nullable Waist waist, List<Particles> particles, List<Prop> props, @Nullable Throw thrown, List<Sound> sounds, @Nullable Costume costume, @Nullable String reward) {
		this.id = id;
		this.names = names;
		this.durationMs = durationMs;
		this.loops = loops;
		this.iconTime = iconTime;
		this.tracks = tracks;
		this.body = body;
		this.waist = waist;
		this.particles = particles;
		this.props = props;
		this.thrown = thrown;
		this.sounds = sounds;
		this.costume = costume;
		this.reward = reward;
	}

	/** Belohnung einer Special Quest, die das Emote braucht ({@code xmas2026}), sonst {@code null}. */
	public @Nullable String reward() {
		return reward;
	}

	/** Bewegung der ganzen Figur oder {@code null}. */
	public @Nullable Body body() {
		return body;
	}

	/** Bewegung der Taille oder {@code null}. */
	public @Nullable Waist waist() {
		return waist;
	}

	public List<Particles> particles() {
		return particles;
	}

	/** Requisiten, die während des Emotes an Körperteilen hängen. */
	public List<Prop> props() {
		return props;
	}

	/** Was das Emote wirft, oder {@code null}. */
	public @Nullable Throw thrown() {
		return thrown;
	}

	public List<Sound> sounds() {
		return sounds;
	}

	/** Die Figur, zu der der Spieler wird, oder {@code null}. */
	public @Nullable Costume costume() {
		return costume;
	}

	/** Name für Server und Befehl ({@code wave}). */
	public String id() {
		return id;
	}

	/** Länge in ms; endlose Emotes haben {@link #MAX_LOOP_MS}. */
	public long durationMs() {
		return durationMs;
	}

	/** Läuft, bis sich der Spieler bewegt. */
	public boolean loops() {
		return loops;
	}

	public List<Track> tracks() {
		return tracks;
	}

	/** Zeitpunkt (s), dessen Haltung das Symbol im Menü zeigt. */
	public float iconTime() {
		return iconTime;
	}

	/** Anzeigename in der Sprache des Spiels, sonst englisch. */
	public String displayName() {
		return CatalogEntry.displayName(names, id);
	}

	// ------------------------------------------------------------------ Einlesen

	/** Liest und prüft ein Emote; wirft {@link IllegalArgumentException} mit dem Grund, wenn etwas nicht stimmt. */
	public static Emote parse(JsonObject json) {
		String id = CatalogEntry.id(json);
		Map<String, String> names = CatalogEntry.names(json, id);
		boolean loops = json.has("loop") && json.get("loop").isJsonPrimitive() && json.get("loop").getAsBoolean();
		long durationMs = loops ? MAX_LOOP_MS : Math.round(number(json.get("duration"), 0.2f, MAX_SECONDS, id + ": duration") * 1000f);

		JsonElement rawTracks = json.get("tracks");
		if (rawTracks == null || !rawTracks.isJsonObject()) {
			throw new IllegalArgumentException(id + ": tracks fehlt");
		}
		List<Track> tracks = tracks(id, rawTracks.getAsJsonObject());
		if (tracks.isEmpty()) {
			throw new IllegalArgumentException(id + ": mindestens ein Körperteil nötig");
		}
		float iconTime = json.has("icon") ? number(json.get("icon"), 0f, MAX_SECONDS, id + ": icon") : defaultIconTime(tracks);

		Body body = json.has("body") ? body(id, json.get("body")) : null;
		Waist waist = json.has("waist") ? waist(id, json.get("waist")) : null;
		List<Particles> particles = new ArrayList<>();
		JsonElement rawParticles = json.get("particles");
		if (rawParticles != null) {
			if (!rawParticles.isJsonArray() || rawParticles.getAsJsonArray().size() > MAX_PARTICLES) {
				throw new IllegalArgumentException(id + ": particles: höchstens " + MAX_PARTICLES);
			}
			for (JsonElement entry : rawParticles.getAsJsonArray()) {
				particles.add(particles(id, entry));
			}
		}
		// gelten für alles, was das Emote mitbringt
		BoxModel.Textures textures = BoxModel.Textures.parse(json.get("textures"), id);

		List<Prop> props = new ArrayList<>();
		JsonElement rawProps = json.get("props");
		if (rawProps != null) {
			if (!rawProps.isJsonArray() || rawProps.getAsJsonArray().size() > MAX_PROPS) {
				throw new IllegalArgumentException(id + ": props: höchstens " + MAX_PROPS);
			}
			for (JsonElement prop : rawProps.getAsJsonArray()) {
				props.add(prop(id, prop, textures));
			}
		}
		Throw thrown = json.has("throw") ? thrown(id, json.get("throw"), textures) : null;
		List<Sound> sounds = new ArrayList<>();
		JsonElement rawSounds = json.get("sounds");
		if (rawSounds != null) {
			if (!rawSounds.isJsonArray() || rawSounds.getAsJsonArray().size() > MAX_SOUNDS) {
				throw new IllegalArgumentException(id + ": sounds: höchstens " + MAX_SOUNDS);
			}
			for (JsonElement sound : rawSounds.getAsJsonArray()) {
				JsonObject entry = object(sound, id + ": sounds");
				String name = string(entry, "sound");
				if (name == null || !SOUNDS.contains(name)) {
					throw new IllegalArgumentException(id + ": sounds: sound unbekannt");
				}
				sounds.add(new Sound(number(entry.get("t"), 0f, MAX_SECONDS, id + ": sounds: t"), name));
			}
		}
		Costume costume = json.has("costume") ? costume(id, json.get("costume"), textures) : null;
		// nur mit Belohnung aus einer Special Quest (wie im Cape-Server: emotes.mjs)
		String reward = CatalogEntry.reward(json, id);
		return new Emote(id, names, durationMs, loops, iconTime, List.copyOf(tracks), body, waist, List.copyOf(particles),
			List.copyOf(props), thrown, List.copyOf(sounds), costume, reward);
	}

	private static List<Track> tracks(String id, JsonObject raw) {
		List<Track> tracks = new ArrayList<>();
		for (Map.Entry<String, JsonElement> entry : raw.entrySet()) {
			if (!entry.getValue().isJsonObject()) {
				throw new IllegalArgumentException(id + ": " + entry.getKey() + " ist kein Objekt");
			}
			tracks.add(track(id, part(id, entry.getKey()), entry.getValue().getAsJsonObject()));
		}
		return tracks;
	}

	private static Part part(String id, String name) {
		try {
			return Part.valueOf(name.toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException unknown) {
			throw new IllegalArgumentException(id + ": Körperteil " + name + " unbekannt");
		}
	}

	private static JsonObject object(@Nullable JsonElement raw, String what) {
		if (raw == null || !raw.isJsonObject()) {
			throw new IllegalArgumentException(what + ": kein Objekt");
		}
		return raw.getAsJsonObject();
	}

	/** {@code [x, y, z]} in Grad → Radiant; fehlt es, gilt {0, 0, 0}. */
	private static float[] angles(JsonObject json, String what) {
		return radians(json.has("rot") ? BoxModel.triple(json.get("rot"), 360f, what + ": rot") : new float[3]);
	}

	/** Grad → Radiant, im selben Feld. */
	private static float[] radians(float[] degrees) {
		for (int i = 0; i < degrees.length; i++) {
			degrees[i] = (float) Math.toRadians(degrees[i]);
		}
		return degrees;
	}

	private static Limb limb(String where, @Nullable String name) {
		try {
			return Limb.valueOf(String.valueOf(name).toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException unknown) {
			throw new IllegalArgumentException(where + ": on unbekannt");
		}
	}

	/** {@code half}: hängt es an der Nebenhälfte des Körperteils ({@link Prop#other})? */
	private static boolean other(String where, Limb on, JsonObject json) {
		if (!json.has("half")) {
			return false;
		}
		String half = string(json, "half");
		if (!"upper".equals(half) && !"lower".equals(half)) {
			throw new IllegalArgumentException(where + ": half unbekannt");
		}
		if (on == Limb.HEAD) {
			throw new IllegalArgumentException(where + ": der Kopf hat keine Hälften");
		}
		return half.equals(on == Limb.BODY ? "lower" : "upper");
	}

	/** Anfang und Ende ({@code from}, {@code to}) in Sekunden; ohne {@code to} ist es -1 (bis zum Schluss). */
	private static float[] span(JsonObject json, String where) {
		float from = json.has("from") ? number(json.get("from"), 0f, MAX_SECONDS, where + ": from") : 0f;
		float to = json.has("to") ? number(json.get("to"), 0f, MAX_SECONDS, where + ": to") : -1f;
		if (json.has("to") && to <= from) {
			throw new IllegalArgumentException(where + ": to muss nach from liegen");
		}
		return new float[] {from, to};
	}

	private static Prop prop(String id, JsonElement raw, BoxModel.Textures textures) {
		String where = id + ": props";
		JsonObject json = object(raw, where);
		Limb on = limb(where, string(json, "on"));
		float[] span = span(json, where);
		float[] at = json.has("at") ? BoxModel.triple(json.get("at"), 32f, where + ": at") : new float[3];
		float scale = json.has("scale") ? number(json.get("scale"), 0.1f, 3f, where + ": scale") : 1f;
		return new Prop(on, other(where, on, json), span[0], span[1], at, angles(json, where), scale, BoxModel.parse(json.get("parts"), where, textures));
	}

	private static Particles particles(String id, JsonElement raw) {
		String where = id + ": particles";
		JsonObject json = object(raw, where);
		ParticleKind kind;
		try {
			kind = ParticleKind.valueOf(String.valueOf(string(json, "kind")).toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException unknown) {
			throw new IllegalArgumentException(where + ": kind unbekannt");
		}
		float[] span = span(json, where);
		Limb on = json.has("on") ? limb(where, string(json, "on")) : Limb.BODY;
		float[] at = json.has("at") ? BoxModel.triple(json.get("at"), 32f, where + ": at") : new float[3];
		float rate = json.has("rate") ? number(json.get("rate"), 1f, 40f, where + ": rate") : 8f;
		float spread = json.has("spread") ? number(json.get("spread"), 0f, 32f, where + ": spread") : 4f;
		return new Particles(kind, span[0], span[1], on, other(where, on, json), at, rate, spread);
	}

	private static Throw thrown(String id, JsonElement raw, BoxModel.Textures textures) {
		String where = id + ": throw";
		JsonObject json = object(raw, where);
		float t = number(json.get("t"), 0f, MAX_SECONDS, where + ": t");
		float speed = json.has("speed") ? number(json.get("speed"), 0.1f, 3f, where + ": speed") : 1f;
		float up = json.has("up") ? number(json.get("up"), 0f, 1f, where + ": up") : 0.1f;
		float gravity = json.has("gravity") ? number(json.get("gravity"), 0f, 0.2f, where + ": gravity") : 0.03f;
		float scale = json.has("scale") ? number(json.get("scale"), 0.1f, 3f, where + ": scale") : 1f;
		float spin = json.has("spin") ? (float) Math.toRadians(number(json.get("spin"), 0f, 90f, where + ": spin")) : 0f;
		String impact = json.has("impact") ? String.valueOf(string(json, "impact")) : "none";
		if (!IMPACTS.contains(impact)) {
			throw new IllegalArgumentException(where + ": impact unbekannt");
		}
		return new Throw(t, speed, up, gravity, scale, spin, impact, BoxModel.parse(json.get("parts"), where, textures));
	}

	private static Costume costume(String id, JsonElement raw, BoxModel.Textures textures) {
		String where = id + ": costume";
		JsonObject json = object(raw, where);
		float scale = json.has("scale") ? number(json.get("scale"), 0.1f, 3f, where + ": scale") : 1f;
		float hop = json.has("hop") ? number(json.get("hop"), 0f, 8f, where + ": hop") : 0f;
		float hopCycle = json.has("hop_cycle") ? number(json.get("hop_cycle"), 0.1f, MAX_SECONDS, where + ": hop_cycle") : 0.5f;
		JsonElement rawParts = json.get("parts");
		// Teile mit "follow" werden je ein eigenes Modell um ihren Drehpunkt, der Rest steht fest
		List<BoxModel> models = BoxModel.parseSplit(rawParts, where, textures, part -> part.has("follow"));
		List<Piece> pieces = new ArrayList<>();
		int next = 1;
		for (JsonElement element : rawParts.getAsJsonArray()) {
			JsonObject part = element.getAsJsonObject();
			if (!part.has("follow")) {
				continue;
			}
			Part follow = part(where, String.valueOf(string(part, "follow")));
			float[] at = part.has("at") ? BoxModel.triple(part.get("at"), 32f, where + ": at") : new float[3];
			pieces.add(new Piece(follow, at, angles(part, where), models.get(next++)));
		}
		List<Track> tracks = json.has("tracks") ? tracks(where, object(json.get("tracks"), where + ": tracks")) : List.of();
		return new Costume(scale, hop, hopCycle, models.get(0), List.copyOf(pieces), List.copyOf(tracks));
	}

	private static Track track(String id, Part part, JsonObject json) {
		String where = id + "/" + part.name().toLowerCase(Locale.ROOT);
		Base base = Base.NONE;
		String rawBase = string(json, "base");
		if (rawBase != null) {
			try {
				base = Base.valueOf(rawBase.toUpperCase(Locale.ROOT));
			} catch (IllegalArgumentException unknown) {
				throw new IllegalArgumentException(where + ": base unbekannt");
			}
		}
		float cycle = json.has("cycle") ? number(json.get("cycle"), 0.1f, MAX_SECONDS, where + ": cycle") : 0f;
		String ease = string(json, "ease");
		if (ease != null && !ease.equals("sine") && !ease.equals("linear")) {
			throw new IllegalArgumentException(where + ": ease unbekannt");
		}
		Curve usual = "linear".equals(ease) ? Curve.LINEAR : Curve.SINE;
		Key[] keys = keys(where, json.get("keys"), cycle, usual, key -> {
			if (!key.has("rot")) {
				throw new IllegalArgumentException(where + ": Schlüsselbild braucht t und rot [x, y, z]");
			}
			float[] values = Arrays.copyOf(BoxModel.triple(key.get("rot"), MAX_DEGREES, where + ": rot"), TRACK_VALUES);
			if (key.has("bend")) {
				bend(where, part, key.get("bend"), values);
			}
			return radians(values);
		});
		boolean bends = false;
		for (Key key : keys) {
			bends |= key.values()[3] != 0f || key.values()[4] != 0f;
		}
		return new Track(part, base, cycle, keys, bends);
	}

	/** {@code bend}: Grad oder [Grad, Richtung]. */
	private static void bend(String where, Part part, JsonElement raw, float[] values) {
		if (part.joint == null) {
			throw new IllegalArgumentException(where + ": der Kopf hat kein Gelenk (bend)");
		}
		boolean pair = raw.isJsonArray() && raw.getAsJsonArray().size() == 2;
		float angle = number(pair ? raw.getAsJsonArray().get(0) : raw, 0f, MAX_BEND, where + ": bend");
		float direction = pair ? number(raw.getAsJsonArray().get(1), -180f, 180f, where + ": bend") : 0f;
		Joints.vector(part.joint, angle, direction, values, 3);
	}

	private static Waist waist(String id, JsonElement raw) {
		String where = id + ": waist";
		JsonObject json = object(raw, where);
		float cycle = json.has("cycle") ? number(json.get("cycle"), 0.1f, MAX_SECONDS, where + ": cycle") : 0f;
		return new Waist(cycle, keys(where, json.get("keys"), cycle, Curve.SINE, key -> {
			JsonElement rot = key.get("rot");
			if (rot == null || !rot.isJsonArray() || rot.getAsJsonArray().size() != 3) {
				throw new IllegalArgumentException(where + ": rot braucht [x, y, z]");
			}
			float[] degrees = new float[3];
			for (int i = 0; i < 3; i++) {
				degrees[i] = number(rot.getAsJsonArray().get(i), -MAX_WAIST[i], MAX_WAIST[i], where + ": rot");
			}
			return radians(degrees);
		}));
	}

	private static Body body(String id, JsonElement raw) {
		String where = id + ": body";
		JsonObject json = object(raw, where);
		float pivot = json.has("pivot") ? number(json.get("pivot"), -8f, 24f, where + ": pivot") : 12f;
		float cycle = json.has("cycle") ? number(json.get("cycle"), 0.1f, MAX_SECONDS, where + ": cycle") : 0f;
		return new Body(pivot, cycle, keys(where, json.get("keys"), cycle, Curve.SINE, key -> {
			float[] pos = key.has("pos") ? BoxModel.triple(key.get("pos"), MAX_BODY_PIXELS, where + ": pos") : new float[3];
			float[] rot = key.has("rot") ? radians(BoxModel.triple(key.get("rot"), MAX_BODY_DEGREES, where + ": rot")) : new float[3];
			return new float[] {pos[0], pos[1], pos[2], rot[0], rot[1], rot[2]};
		}));
	}

	/** Schlüsselbilder einer Spur; {@code read} liest die Werte, {@code usual} ist der Weg ohne Angabe ({@code curve}). */
	private static Key[] keys(String where, @Nullable JsonElement raw, float cycle, Curve usual, Function<JsonObject, float[]> read) {
		if (raw == null || !raw.isJsonArray() || raw.getAsJsonArray().isEmpty() || raw.getAsJsonArray().size() > MAX_KEYS) {
			throw new IllegalArgumentException(where + ": 1 bis " + MAX_KEYS + " Schlüsselbilder nötig");
		}
		JsonArray array = raw.getAsJsonArray();
		Key[] keys = new Key[array.size()];
		float last = -1f;
		for (int i = 0; i < keys.length; i++) {
			JsonObject key = object(array.get(i), where + ": Schlüsselbild");
			float t = number(key.get("t"), 0f, MAX_SECONDS, where + ": t");
			if (t <= last || (cycle > 0f && t >= cycle)) {
				throw new IllegalArgumentException(where + ": Zeiten müssen aufsteigen und vor cycle liegen");
			}
			last = t;
			Curve curve = usual;
			if (key.has("curve")) {
				try {
					curve = Curve.valueOf(String.valueOf(string(key, "curve")).toUpperCase(Locale.ROOT));
				} catch (IllegalArgumentException unknown) {
					throw new IllegalArgumentException(where + ": curve unbekannt");
				}
			}
			keys[i] = new Key(t, read.apply(key), curve);
		}
		return keys;
	}

	/** Ohne Angabe: das zweite Schlüsselbild der ersten bewegten Spur – meist der Ausschlag der Bewegung. */
	private static float defaultIconTime(List<Track> tracks) {
		for (Track track : tracks) {
			if (track.keys().length > 1) {
				return track.keys()[1].t();
			}
		}
		return 0f;
	}

	private static float number(@Nullable JsonElement value, float min, float max, String what) {
		if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) {
			throw new IllegalArgumentException(what + " fehlt");
		}
		float number = value.getAsFloat();
		if (Float.isNaN(number) || number < min || number > max) {
			throw new IllegalArgumentException(what + " muss von " + min + " bis " + max + " sein");
		}
		return number;
	}

	private static @Nullable String string(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() ? value.getAsString() : null;
	}
}
