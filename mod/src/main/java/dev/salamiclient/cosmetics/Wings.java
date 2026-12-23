package dev.salamiclient.cosmetics;

import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Flügel als Daten: Würfel ({@link BoxModel}) am Rücken, zusätzlich zu Hut, Gürtel, Buddy und Cape. Die Liste
 * aller Flügel kommt vom Salami-Server ({@link WingsCatalog}), neue sind ein Eintrag in
 * {@code server/capes/wings.json} (Format dort in {@code wings.mjs} und in {@code scripts/cosmetics/FORMAT.md}).
 *
 * <p>Maße wie beim Gürtel ({@link Belt}): Der Nullpunkt liegt mitten im Hals, die Rückseite des Körpers bei z 2.
 * Die Flügel selbst schlagen ({@link Piece#swing}), der rechte spiegelverkehrt zum linken.
 */
public final class Wings {
	/**
	 * Teile, die sich gemeinsam bewegen.
	 *
	 * @param at    Drehpunkt in Pixeln (schlagende Teile, sonst 0)
	 * @param rot   Drehung im Bogenmaß um x, y, z (schlagende Teile, sonst 0)
	 * @param swing so weit schlägt es je Achse (Bogenmaß, auch negativ) oder {@code null}: fest am Rücken
	 */
	public record Piece(BoxModel model, float[] at, float[] rot, float @Nullable [] swing) {}

	private final String id;
	private final Map<String, String> names;
	private final float scale;
	private final boolean glow;
	private final BoxModel model;
	private final List<Piece> pieces;
	private final @Nullable String reward;

	private Wings(String id, Map<String, String> names, float scale, boolean glow, BoxModel model, List<Piece> pieces,
			@Nullable String reward) {
		this.id = id;
		this.names = names;
		this.scale = scale;
		this.glow = glow;
		this.model = model;
		this.pieces = pieces;
		this.reward = reward;
	}

	/** Name für Server und Auswahl ({@code cloud_wings}). */
	public String id() {
		return id;
	}

	/** Belohnung (aus einem Bundle), die die Flügel brauchen, sonst {@code null}. */
	public @Nullable String reward() {
		return reward;
	}

	/** Größe gegenüber dem Modell in Spieler-Pixeln. */
	public float scale() {
		return scale;
	}

	/** Leuchten auch im Dunkeln. */
	public boolean glow() {
		return glow;
	}

	/** Beide Flügel in Ruhe (fürs Symbol im Menü). */
	public BoxModel model() {
		return model;
	}

	/** Woraus sie am Spieler gezeichnet werden. */
	public List<Piece> pieces() {
		return pieces;
	}

	/** Anzeigename in der Sprache des Spiels, sonst englisch. */
	public String displayName() {
		return CatalogEntry.displayName(names, id);
	}

	/**
	 * Winkel eines schlagenden Teils (Formel in {@code FORMAT.md}): im Stehen ein ruhiges Auf und Ab, beim
	 * Gehen kommt ein schnellerer Schlag dazu.
	 *
	 * @param walking Laufbewegung 0…1
	 */
	public static float swingAngle(float amplitude, float ticks, float walking) {
		return amplitude * (0.6f * (float) Math.sin(ticks * 0.09f) + 0.4f * walking * (float) Math.sin(ticks * 0.3f));
	}

	/** Liest und prüft ein Paar Flügel; wirft {@link IllegalArgumentException} mit dem Grund, wenn etwas nicht stimmt. */
	public static Wings parse(JsonObject json) {
		String id = CatalogEntry.id(json);
		if (id.equals("none")) {
			throw new IllegalArgumentException("id \"none\" ist vergeben (keine Flügel)");
		}
		Map<String, String> names = CatalogEntry.names(json, id);
		float scale = json.has("scale") ? CatalogEntry.number(json.get("scale"), 0.1f, 3f, id + ": scale") : 1f;
		boolean glow = json.has("glow") && json.get("glow").isJsonPrimitive() && json.get("glow").getAsBoolean();

		List<BoxModel> parts = BoxModel.parseSwinging(json, id);
		List<BoxModel> resting = new ArrayList<>();
		List<BoxModel> fixed = new ArrayList<>();
		List<Piece> pieces = new ArrayList<>();
		for (int i = 0; i < parts.size(); i++) {
			JsonObject part = json.getAsJsonArray("parts").get(i).getAsJsonObject();
			BoxModel rest = parts.get(i);
			if (part.has("swing")) {
				float[] at = part.has("at") ? BoxModel.triple(part.get("at"), 32f, id + ": at") : new float[3];
				float[] rot = part.has("rot") ? Belt.radians(BoxModel.triple(part.get("rot"), 360f, id + ": rot")) : new float[3];
				rest = rest.moved(new Matrix4f().translation(at[0], at[1], at[2]).rotateZYX(rot[2], rot[1], rot[0]));
				pieces.add(new Piece(parts.get(i), at, rot, Belt.swing(part.get("swing"), -BoxModel.MAX_SWING, id + ": swing")));
			} else {
				fixed.add(rest);
			}
			resting.add(rest);
		}
		if (!fixed.isEmpty()) {
			pieces.add(0, new Piece(BoxModel.merge(fixed), new float[3], new float[3], null));
		}
		return new Wings(id, names, scale, glow, BoxModel.merge(resting), List.copyOf(pieces), CatalogEntry.reward(json, id));
	}
}
