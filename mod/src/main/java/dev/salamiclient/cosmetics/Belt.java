package dev.salamiclient.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Ein Gürtel als Daten: Würfel ({@link BoxModel}) am Oberkörper – ein Obi mit Schwert, ein Schwanz … Die
 * Liste aller Gürtel kommt vom Salami-Server ({@link BeltCatalog}), ein neuer ist ein Eintrag in
 * {@code server/capes/belts.json} (Format dort in {@code belts.mjs} und in
 * {@code scripts/cosmetics/FORMAT.md}).
 *
 * <p>Der Nullpunkt liegt mitten im Hals: der Körper reicht von x −4 bis 4, y 0 (Schultern) bis 12 (Hüfte)
 * und z −2 (vorn) bis 2. Einzelne Teile schwingen beim Gehen ({@link Piece#swing}).
 */
public final class Belt {
	/** Halbe Breite und halbe Tiefe des Oberkörpers in Spieler-Pixeln. */
	public static final float BODY_X = 4f;
	public static final float BODY_Z = 2f;
	/** Liegt ein Teil ganz jenseits davon, hängt es seitlich bzw. vorn oder hinten am Körper. */
	private static final float BESIDE_X = BODY_X - 1f;
	private static final float BESIDE_Z = BODY_Z - 1f;
	/** Liegt die Mitte eines Teils tiefer, gehört es zur Hüfte, sonst zur Brust (die Taille ist bei 8). Rucksäcke und Schals bleiben ganz an der Brust, wie im Launcher. */
	private static final float HIP = 8.5f;

	/**
	 * Teile, die sich gemeinsam bewegen.
	 *
	 * @param at    Drehpunkt in Pixeln (schwingende Teile, sonst 0)
	 * @param rot   Drehung im Bogenmaß um z, y, x (schwingende Teile, sonst 0)
	 * @param swing so weit schwingt es je Achse (Bogenmaß) oder {@code null}: fest am Körper
	 * @param sideX hängt es links (1) oder rechts (-1) neben dem Körper? Über Rüstung rückt es dorthin
	 * @param sideZ dasselbe für hinten (1) und vorn (-1); beides 0: es liegt um den Körper herum (nur feste Teile)
	 * @param hip   bleibt es an der Hüfte, wenn sich die Taille beugt?
	 */
	public record Piece(BoxModel model, float[] at, float[] rot, float @Nullable [] swing, int sideX, int sideZ, boolean hip) {}

	/** Platz am Körper: je Platz trägt man ein Teil zugleich. */
	public enum Slot {
		/** Schal, Kette. */
		NECK,
		/** Rucksack. */
		BACK,
		/** Schwert, Tasche. */
		HIP,
		TAIL
	}

	private final String id;
	private final Map<String, String> names;
	private final Slot slot;
	private final float scale;
	private final boolean glow;
	private final BoxModel model;
	private final List<Piece> pieces;
	private final @Nullable String reward;

	private Belt(String id, Map<String, String> names, Slot slot, float scale, boolean glow, BoxModel model, List<Piece> pieces,
			@Nullable String reward) {
		this.id = id;
		this.names = names;
		this.slot = slot;
		this.scale = scale;
		this.glow = glow;
		this.model = model;
		this.pieces = pieces;
		this.reward = reward;
	}

	/** Name für Server und Auswahl ({@code katana}). */
	public String id() {
		return id;
	}

	/** Belohnung (aus einem Bundle), die der Gürtel braucht ({@code japan_katana}), sonst {@code null}. */
	public @Nullable String reward() {
		return reward;
	}

	/** Platz am Körper. */
	public Slot slot() {
		return slot;
	}

	/** Geht nur eines von beiden? */
	public static boolean clash(Belt a, Belt b) {
		return a.slot == b.slot;
	}

	/** Größe gegenüber dem Modell in Spieler-Pixeln. */
	public float scale() {
		return scale;
	}

	/** Leuchtet auch im Dunkeln. */
	public boolean glow() {
		return glow;
	}

	/** Der ganze Gürtel in Ruhe (fürs Symbol im Menü). */
	public BoxModel model() {
		return model;
	}

	/** Woraus er am Spieler gezeichnet wird. */
	public List<Piece> pieces() {
		return pieces;
	}

	/** Anzeigename in der Sprache des Spiels, sonst englisch. */
	public String displayName() {
		return CatalogEntry.displayName(names, id);
	}

	/**
	 * Winkel eines schwingenden Teils (Formel in {@code FORMAT.md}): im Stehen ein leises Pendeln, beim
	 * Gehen deutlich mehr.
	 *
	 * @param walking Laufbewegung 0…1
	 */
	public static float swingAngle(float amplitude, float ticks, float walking) {
		return amplitude * (0.35f * (float) Math.sin(ticks * 0.07f) + 0.65f * walking * (float) Math.sin(ticks * 0.35f));
	}

	/** Liest und prüft einen Gürtel; wirft {@link IllegalArgumentException} mit dem Grund, wenn etwas nicht stimmt. */
	public static Belt parse(JsonObject json) {
		String id = CatalogEntry.id(json);
		if (id.equals("none")) {
			throw new IllegalArgumentException("id \"none\" ist vergeben (kein Gürtel)");
		}
		Map<String, String> names = CatalogEntry.names(json, id);
		float scale = json.has("scale") ? CatalogEntry.number(json.get("scale"), 0.1f, 3f, id + ": scale") : 1f;
		boolean glow = json.has("glow") && json.get("glow").isJsonPrimitive() && json.get("glow").getAsBoolean();

		Slot slot = CatalogEntry.slot(json.get("slot"), Slot.HIP, id);
		List<BoxModel> parts = BoxModel.parseSwinging(json, id);
		List<BoxModel> resting = new ArrayList<>();
		List<Piece> swinging = new ArrayList<>();
		List<Side> sides = new ArrayList<>();
		for (int i = 0; i < parts.size(); i++) {
			JsonObject part = json.getAsJsonArray("parts").get(i).getAsJsonObject();
			BoxModel rest = parts.get(i);
			if (part.has("swing")) {
				float[] at = part.has("at") ? BoxModel.triple(part.get("at"), 32f, id + ": at") : new float[3];
				float[] rot = part.has("rot") ? radians(BoxModel.triple(part.get("rot"), 360f, id + ": rot")) : new float[3];
				rest = rest.moved(new Matrix4f().translation(at[0], at[1], at[2]).rotateZYX(rot[2], rot[1], rot[0]));
				Side side = Side.of(rest, scale, slot, true);
				swinging.add(new Piece(parts.get(i), at, rot, swing(part.get("swing"), 0f, id + ": swing"), side.x, side.z, side.hip));
			} else {
				Side side = Side.of(rest, scale, slot, false);
				Side same = null;
				for (Side known : sides) {
					if (known.x == side.x && known.z == side.z && known.hip == side.hip) {
						same = known;
					}
				}
				if (same == null) {
					sides.add(side);
				} else {
					same.models.addAll(side.models);
				}
			}
			resting.add(rest);
		}
		// feste Teile auf derselben Seite des Körpers und derselben Seite der Taille sind zusammen ein Stück
		List<Piece> pieces = new ArrayList<>();
		for (Side side : sides) {
			pieces.add(new Piece(BoxModel.merge(side.models), new float[3], new float[3], null, side.x, side.z, side.hip));
		}
		pieces.addAll(swinging);
		return new Belt(id, names, slot, scale, glow, BoxModel.merge(resting), List.copyOf(pieces),
			CatalogEntry.reward(json, id));
	}

	/** Auf welcher Seite des Körpers ein Teil liegt, und alles, was dort fest hängt. */
	private record Side(int x, int z, boolean hip, List<BoxModel> models) {
		/**
		 * {@code hangs}: es schwingt, liegt also nie um den Körper herum. Steckt sein Ansatz im Körper (ein
		 * Schwanz), zählt die Seite, auf der es am weitesten hinausragt – sonst würde es über Rüstung länger.
		 */
		static Side of(BoxModel model, float scale, Slot slot, boolean hangs) {
			float[] quads = model.plain().quads();
			float minX = Float.MAX_VALUE;
			float maxX = -Float.MAX_VALUE;
			float minY = Float.MAX_VALUE;
			float maxY = -Float.MAX_VALUE;
			float minZ = Float.MAX_VALUE;
			float maxZ = -Float.MAX_VALUE;
			for (int o = 0; o < quads.length; o += BoxModel.QUAD) {
				for (int corner = o; corner < o + 12; corner += 3) {
					minX = Math.min(minX, quads[corner] * scale);
					maxX = Math.max(maxX, quads[corner] * scale);
					minY = Math.min(minY, quads[corner + 1] * scale);
					maxY = Math.max(maxY, quads[corner + 1] * scale);
					minZ = Math.min(minZ, quads[corner + 2] * scale);
					maxZ = Math.max(maxZ, quads[corner + 2] * scale);
				}
			}
			int x = minX >= BESIDE_X ? 1 : maxX <= -BESIDE_X ? -1 : 0;
			int z = x != 0 ? 0 : minZ >= BESIDE_Z ? 1 : maxZ <= -BESIDE_Z ? -1 : 0;
			if (hangs && x == 0 && z == 0) {
				float outX = Math.max(maxX, -minX) - BODY_X;
				float outZ = Math.max(maxZ, -minZ) - BODY_Z;
				if (outX > outZ) {
					x = maxX > -minX ? 1 : -1;
				} else {
					z = maxZ > -minZ ? 1 : -1;
				}
			}
			boolean chest = slot == Slot.BACK || slot == Slot.NECK;
			return new Side(x, z, !chest && (minY + maxY) / 2f >= HIP, new ArrayList<>(List.of(model)));
		}
	}

	/** {@code [x, y, z]} in Grad, je {@code min} bis {@value BoxModel#MAX_SWING}, als Bogenmaß (auch für {@link Wings}). */
	static float[] swing(JsonElement raw, float min, String what) {
		JsonArray array = raw.isJsonArray() ? raw.getAsJsonArray() : new JsonArray();
		if (array.size() != 3) {
			throw new IllegalArgumentException(what + " braucht [x, y, z]");
		}
		float[] degrees = new float[3];
		for (int i = 0; i < 3; i++) {
			degrees[i] = CatalogEntry.number(array.get(i), min, BoxModel.MAX_SWING, what);
		}
		return radians(degrees);
	}

	static float[] radians(float[] degrees) {
		return new float[] {(float) Math.toRadians(degrees[0]), (float) Math.toRadians(degrees[1]), (float) Math.toRadians(degrees[2])};
	}
}
