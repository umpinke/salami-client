package dev.salamiclient.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Ein Modell aus farbigen Würfeln, wie es in den Cosmetics-Katalogen steht ({@code "parts": […]}):
 * Hüte, Buddys, Gürtel und alles, was Emotes mitbringen (Requisiten, Würfe, Verwandlungen). Format und
 * Grenzen wie auf dem Server ({@code server/capes/hats.mjs}).
 *
 * <p>Beim Einlesen werden die Würfel einmal in Flächen umgerechnet (in Pixeln des Spielermodells,
 * oben ist negativ). Gezeichnet werden sie ohne eigenes Bild: weiße Textur, Farbe je Fläche.
 *
 * <p>Texturen ({@code "textures"}) sind kleine Pixelbilder als Text; jede Zelle wird eine eigene farbige
 * Fläche. Gerechnet wird genau wie in {@code scripts/cosmetics/baker.py}
 * (Format: {@code FORMAT.md} daneben). Dazu gibt es das Modell nur in den Grundfarben ({@link #plain}) –
 * das reicht aus der Ferne.
 */
public final class BoxModel {
	private static final int MAX_BOXES = 64;
	private static final int MAX_PARTS = 32;
	private static final int MAX_DEPTH = 3;
	private static final float MAX_PIXELS = 32f;
	private static final float MAX_DEGREES = 360f;
	private static final int MAX_TEXTURES = 16;
	private static final int MAX_COLORS = 24;
	/** Höchste Breite und Höhe einer Textur in Zeichen. */
	private static final int MAX_ROWS = 32;
	/** Bildpunkte aller texturierten Flächen eines Modells zusammen, vor dem Zusammenfassen. */
	private static final int MAX_CELLS = 6000;
	private static final int MAX_SWINGS = 4;
	/** Weiter schwingt kein Teil eines Gürtels (Grad). */
	static final float MAX_SWING = 45f;
	private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");
	private static final Pattern TEXTURE_NAME = Pattern.compile("[a-z0-9_]{1,24}");
	/** Werte je Fläche in {@link #quads}: vier Ecken (x, y, z) und die Normale. */
	public static final int QUAD = 15;

	private final float[] quads;
	private final int[] colors;
	private final float top;
	/** Dasselbe Modell nur in den Grundfarben; ohne Texturen {@code null} (dann ist es dieses hier). */
	private final @Nullable BoxModel plain;

	private BoxModel(float[] quads, int[] colors, @Nullable BoxModel plain) {
		this.quads = quads;
		this.colors = colors;
		this.plain = plain;
		if (plain != null) {
			// die Höhe der Würfel: gleich, ob nah oder fern gezeichnet wird und was durchsichtig ist
			this.top = plain.top;
			return;
		}
		float highest = Float.MAX_VALUE;
		for (int i = 0; i < colors.length; i++) {
			for (int corner = 0; corner < 4; corner++) {
				highest = Math.min(highest, quads[i * QUAD + corner * 3 + 1]);
			}
		}
		this.top = highest;
	}

	/** Ein fertig gerechnetes Modell, z. B. ein Körperteil aus den Bildpunkten eines Skins. */
	public static BoxModel of(float[] quads, int[] colors) {
		return new BoxModel(quads, colors, null);
	}

	/** Flächen des Modells: je {@link #QUAD} Werte, siehe dort. Nicht verändern. */
	public float[] quads() {
		return quads;
	}

	/** Farbe (ARGB) je Fläche. Nicht verändern. */
	public int[] colors() {
		return colors;
	}

	/** Das Modell ohne Texturen, nur in den Grundfarben – für weit weg. Ohne Texturen das Modell selbst. */
	public BoxModel plain() {
		return plain != null ? plain : this;
	}

	/** Höchster Punkt der Würfel (y, oben ist negativ). */
	public float top() {
		return top;
	}

	/**
	 * Schreibt alle Flächen in den Puffer (Wesen-Format: Farbe, Textur, Überlagerung, Licht, Normale).
	 * {@code mirror} spiegelt links/rechts – für die andere Schulter.
	 */
	public void emit(PoseStack.Pose pose, VertexConsumer buffer, boolean mirror, int light) {
		float flip = mirror ? -1f : 1f;
		// Läuft für jeden Träger in jedem Frame: die Matrix einmal auslesen, die Normale einmal je
		// Fläche umrechnen und jede Ecke in einem Aufruf schreiben (der schnelle Weg des Puffers).
		Matrix4f m = pose.pose();
		float m00 = m.m00(), m01 = m.m01(), m02 = m.m02();
		float m10 = m.m10(), m11 = m.m11(), m12 = m.m12();
		float m20 = m.m20(), m21 = m.m21(), m22 = m.m22();
		float m30 = m.m30(), m31 = m.m31(), m32 = m.m32();
		Vector3f normal = new Vector3f();
		for (int i = 0; i < colors.length; i++) {
			int o = i * QUAD;
			pose.transformNormal(quads[o + 12] * flip, quads[o + 13], quads[o + 14], normal);
			float nx = normal.x;
			float ny = normal.y;
			float nz = normal.z;
			int color = colors[i];
			for (int corner = 0; corner < 4; corner++) {
				int c = o + corner * 3;
				float x = quads[c] * flip;
				float y = quads[c + 1];
				float z = quads[c + 2];
				buffer.addVertex(m00 * x + m10 * y + m20 * z + m30, m01 * x + m11 * y + m21 * z + m31, m02 * x + m12 * y + m22 * z + m32,
					color, 0.5f, 0.5f, OverlayTexture.NO_OVERLAY, light, nx, ny, nz);
			}
		}
	}

	// ------------------------------------------------------------------ Einlesen

	/**
	 * Rechnet eine Liste von Teilen in ein Modell um; wirft {@link IllegalArgumentException} mit dem
	 * Grund, wenn etwas nicht stimmt. {@code what} steht vorn in der Meldung (die id des Eintrags).
	 * Für alles, was Emotes mitbringen: {@code swing} an den Teilen zählt dort nicht.
	 */
	public static BoxModel parse(JsonElement rawParts, String what, Textures textures) {
		return parse(rawParts, new Baker(what, textures.byName, Swing.IGNORED));
	}

	/** Das Modell eines Eintrags ({@code parts} und {@code textures}): Hüte und Buddys. */
	public static BoxModel parseEntry(JsonObject entry, String what) {
		return parse(entry.get("parts"), new Baker(what, textures(entry.get("textures"), what), Swing.FORBIDDEN));
	}

	private static BoxModel parse(JsonElement rawParts, Baker baker) {
		for (JsonElement part : list(rawParts, baker.id)) {
			baker.part(part, new Matrix4f(), 1, false);
		}
		return baker.finish();
	}

	/**
	 * Das Modell eines Gürtels oder von Flügeln: je Teil der obersten Ebene ein eigenes Modell, in derselben Reihenfolge;
	 * die Grenzen gelten für alle zusammen. Schwingende Teile ({@code swing}) liegen um ihren Drehpunkt,
	 * also ohne ihr {@code at} und {@code rot} – die liest der Aufrufer selbst ({@link Belt}, {@link Wings}).
	 */
	static List<BoxModel> parseSwinging(JsonObject entry, String what) {
		Baker baker = new Baker(what, textures(entry.get("textures"), what), Swing.TOP_LEVEL);
		List<BoxModel> models = new ArrayList<>();
		for (JsonElement part : list(entry.get("parts"), what)) {
			baker.part(part, new Matrix4f(), 1, part.isJsonObject() && part.getAsJsonObject().has("swing"));
			models.add(baker.finish());
			baker.reset();
		}
		return models;
	}

	private static JsonArray list(JsonElement rawParts, String what) {
		if (rawParts == null || !rawParts.isJsonArray() || rawParts.getAsJsonArray().isEmpty()) {
			throw new IllegalArgumentException(what + ": parts fehlt");
		}
		return rawParts.getAsJsonArray();
	}

	/** Mehrere Modelle als eines (mindestens eins). */
	static BoxModel merge(List<BoxModel> models) {
		if (models.size() == 1) {
			return models.get(0);
		}
		boolean textured = models.stream().anyMatch(model -> model.plain != null);
		BoxModel plain = textured ? merge(models.stream().map(BoxModel::plain).toList()) : null;
		int count = models.stream().mapToInt(model -> model.colors.length).sum();
		float[] quads = new float[count * QUAD];
		int[] colors = new int[count];
		int at = 0;
		for (BoxModel model : models) {
			System.arraycopy(model.quads, 0, quads, at * QUAD, model.quads.length);
			System.arraycopy(model.colors, 0, colors, at, model.colors.length);
			at += model.colors.length;
		}
		return new BoxModel(quads, colors, plain);
	}

	/** Das Modell verschoben und gedreht (nicht verzerrt). */
	BoxModel moved(Matrix4f matrix) {
		float[] moved = new float[quads.length];
		Vector3f v = new Vector3f();
		for (int o = 0; o < quads.length; o += 3) {
			// je Fläche vier Ecken, dann die Normale
			if (o % QUAD == 12) {
				matrix.transformDirection(quads[o], quads[o + 1], quads[o + 2], v);
			} else {
				matrix.transformPosition(quads[o], quads[o + 1], quads[o + 2], v);
			}
			moved[o] = v.x;
			moved[o + 1] = v.y;
			moved[o + 2] = v.z;
		}
		return new BoxModel(moved, colors, plain == null ? null : plain.moved(matrix));
	}

	/**
	 * Mehrere Modelle aus einer Liste von Teilen, die sich die Grenzen eines Modells teilen: die Teile
	 * der obersten Ebene, für die {@code own} zutrifft, werden je ein eigenes Modell um ihren
	 * Drehpunkt (ohne ihr {@code at} und {@code rot} – die liest der Aufrufer selbst), alle anderen
	 * zusammen das erste Modell der Liste ({@code null}, wenn es keine gibt). Für Verwandlungen, deren
	 * Teile sich einzeln bewegen.
	 */
	public static List<BoxModel> parseSplit(JsonElement rawParts, String what, Textures textures, java.util.function.Predicate<JsonObject> own) {
		JsonArray parts = list(rawParts, what);
		Baker counter = new Baker(what, textures.byName, Swing.IGNORED);
		List<BoxModel> models = new ArrayList<>();
		models.add(null);
		for (JsonElement part : parts) {
			if (part.isJsonObject() && own.test(part.getAsJsonObject())) {
				counter.part(part, new Matrix4f(), 1, true);
				models.add(counter.finish());
				counter.reset();
			}
		}
		boolean any = false;
		for (JsonElement part : parts) {
			if (!(part.isJsonObject() && own.test(part.getAsJsonObject()))) {
				counter.part(part, new Matrix4f(), 1, false);
				any = true;
			}
		}
		if (any) {
			models.set(0, counter.finish());
		}
		return models;
	}

	/** {@code [x, y, z]} mit Werten bis {@code limit}; wirft mit {@code what} im Text. */
	public static float[] triple(JsonElement raw, float limit, String what) {
		if (raw == null || !raw.isJsonArray() || raw.getAsJsonArray().size() != 3) {
			throw new IllegalArgumentException(what + " braucht [x, y, z]");
		}
		JsonArray array = raw.getAsJsonArray();
		float[] values = new float[3];
		for (int i = 0; i < 3; i++) {
			values[i] = CatalogEntry.number(array.get(i), -limit, limit, what);
		}
		return values;
	}

	// ------------------------------------------------------------------ Texturen

	/** Ein Pixelbild: Zeilen aus Zeichen, Farbe (ARGB) je Zeichen; {@code '.'} ist durchsichtig. */
	private record Texture(String[] rows, int[] palette, double texel, boolean fit) {}

	/** Die Texturen eines Emotes, geteilt von Requisiten, Wurf und Verwandlung. Hat es keine, zählt {@code texture} an den Teilen nicht. */
	public static final class Textures {
		private final @Nullable Map<String, Texture> byName;

		private Textures(@Nullable Map<String, Texture> byName) {
			this.byName = byName;
		}

		public static Textures parse(@Nullable JsonElement raw, String what) {
			Map<String, Texture> byName = textures(raw, what);
			return new Textures(byName.isEmpty() ? null : byName);
		}
	}

	/** Was {@code swing} an einem Teil bedeutet: verboten, nur in der obersten Ebene erlaubt (Gürtel, Flügel) oder egal. */
	private enum Swing {
		FORBIDDEN,
		TOP_LEVEL,
		IGNORED
	}

	/** {@code "textures"} eines Eintrags; fehlt es, gibt es keine (leere Liste). */
	private static Map<String, Texture> textures(@Nullable JsonElement raw, String what) {
		Map<String, Texture> textures = new HashMap<>();
		if (raw == null) {
			return textures;
		}
		if (!raw.isJsonObject()) {
			throw new IllegalArgumentException(what + ": textures ist kein Objekt");
		}
		if (raw.getAsJsonObject().size() > MAX_TEXTURES) {
			throw new IllegalArgumentException(what + ": mehr als " + MAX_TEXTURES + " Texturen");
		}
		for (Map.Entry<String, JsonElement> entry : raw.getAsJsonObject().entrySet()) {
			if (!TEXTURE_NAME.matcher(entry.getKey()).matches() || !entry.getValue().isJsonObject()) {
				throw new IllegalArgumentException(what + ": Name oder Aufbau einer Textur ungültig");
			}
			textures.put(entry.getKey(), texture(entry.getValue().getAsJsonObject(), what + ": Textur " + entry.getKey()));
		}
		return textures;
	}

	private static Texture texture(JsonObject json, String what) {
		JsonElement rawPalette = json.get("palette");
		if (rawPalette == null || !rawPalette.isJsonObject() || rawPalette.getAsJsonObject().isEmpty()
			|| rawPalette.getAsJsonObject().size() > MAX_COLORS) {
			throw new IllegalArgumentException(what + ": 1 bis " + MAX_COLORS + " Farben nötig");
		}
		int[] palette = new int[128];
		for (String key : rawPalette.getAsJsonObject().keySet()) {
			String color = CatalogEntry.string(rawPalette.getAsJsonObject(), key);
			// ein druckbares ASCII-Zeichen, ohne Leerzeichen und ohne den Punkt (durchsichtig)
			if (key.length() != 1 || key.charAt(0) < '!' || key.charAt(0) > '~' || key.equals(".")
				|| color == null || !COLOR.matcher(color).matches()) {
				throw new IllegalArgumentException(what + ": palette ungültig");
			}
			palette[key.charAt(0)] = argb(color);
		}
		JsonElement rawRows = json.get("rows");
		if (rawRows == null || !rawRows.isJsonArray() || rawRows.getAsJsonArray().isEmpty() || rawRows.getAsJsonArray().size() > MAX_ROWS) {
			throw new IllegalArgumentException(what + ": 1 bis " + MAX_ROWS + " Zeilen nötig");
		}
		String[] rows = new String[rawRows.getAsJsonArray().size()];
		for (int i = 0; i < rows.length; i++) {
			JsonElement row = rawRows.getAsJsonArray().get(i);
			rows[i] = row.isJsonPrimitive() && row.getAsJsonPrimitive().isString() ? row.getAsString() : "";
			if (rows[i].isEmpty() || rows[i].length() > MAX_ROWS || rows[i].length() != rows[0].length()) {
				throw new IllegalArgumentException(what + ": Zeilen müssen gleich lang sein, 1 bis " + MAX_ROWS + " Zeichen");
			}
			if (rows[i].chars().anyMatch(c -> c != '.' && (c >= palette.length || palette[c] == 0))) {
				throw new IllegalArgumentException(what + ": ein Zeichen fehlt in palette");
			}
		}
		double texel = 1;
		if (json.has("texel")) {
			CatalogEntry.number(json.get("texel"), 0.25f, 8f, what + ": texel");
			texel = json.get("texel").getAsDouble();
		}
		boolean fit = json.has("fit") && json.get("fit").isJsonPrimitive() && json.get("fit").getAsBoolean();
		return new Texture(rows, palette, texel, fit);
	}

	private static int argb(String color) {
		return 0xFF000000 | Integer.parseInt(color.substring(1), 16);
	}

	/**
	 * Die sechs Flächen eines Würfels, von außen betrachtet (Tabelle in {@code FORMAT.md}): Ecke mit
	 * Spalte 0 und Zeile 0 (0 = kleine, 1 = große Koordinate), Richtung der Spalten und der Zeilen, Normale.
	 */
	private enum Face {
		RIGHT(new int[] {0, 0, 1}, new int[] {0, 0, -1}, new int[] {0, 1, 0}, new int[] {-1, 0, 0}),
		LEFT(new int[] {1, 0, 0}, new int[] {0, 0, 1}, new int[] {0, 1, 0}, new int[] {1, 0, 0}),
		TOP(new int[] {0, 0, 1}, new int[] {1, 0, 0}, new int[] {0, 0, -1}, new int[] {0, -1, 0}),
		BOTTOM(new int[] {0, 1, 0}, new int[] {1, 0, 0}, new int[] {0, 0, 1}, new int[] {0, 1, 0}),
		FRONT(new int[] {0, 0, 0}, new int[] {1, 0, 0}, new int[] {0, 1, 0}, new int[] {0, 0, -1}),
		BACK(new int[] {1, 0, 1}, new int[] {-1, 0, 0}, new int[] {0, 1, 0}, new int[] {0, 0, 1});

		private static final Face[] ALL = values();
		private final int[] corner;
		private final int[] across;
		private final int[] down;
		private final int[] normal;

		Face(int[] corner, int[] across, int[] down, int[] normal) {
			this.corner = corner;
			this.across = across;
			this.down = down;
			this.normal = normal;
		}
	}

	/** Rechnet Teile in Flächen um und zählt dabei die Grenzen mit. */
	private static final class Baker {
		private final String id;
		/** {@code null} bei Emotes ohne Texturen: dort zählt {@code texture} nicht. */
		private final @Nullable Map<String, Texture> textures;
		private final Swing swing;
		/** Alle Flächen mit Texturen, und dieselben Würfel nur in der Grundfarbe. */
		private List<float[]> quads = new ArrayList<>();
		private List<Integer> colors = new ArrayList<>();
		private List<float[]> plainQuads = new ArrayList<>();
		private List<Integer> plainColors = new ArrayList<>();
		private boolean textured;
		private int parts;
		private int boxes;
		private int cells;
		private int swings;

		Baker(String id, @Nullable Map<String, Texture> textures, Swing swing) {
			this.id = id;
			this.textures = textures;
			this.swing = swing;
		}

		/** Bisher gesammelte Flächen als Modell. */
		BoxModel finish() {
			if (plainColors.isEmpty()) {
				throw new IllegalArgumentException(id + ": mindestens ein Würfel nötig");
			}
			BoxModel plain = model(plainQuads, plainColors, null);
			return textured ? model(quads, colors, plain) : plain;
		}

		private static BoxModel model(List<float[]> quads, List<Integer> colors, @Nullable BoxModel plain) {
			float[] all = new float[quads.size() * QUAD];
			int[] tints = new int[colors.size()];
			for (int i = 0; i < tints.length; i++) {
				System.arraycopy(quads.get(i), 0, all, i * QUAD, QUAD);
				tints[i] = colors.get(i);
			}
			return new BoxModel(all, tints, plain);
		}

		/** Flächen vergessen, die Zähler für die Grenzen bleiben. */
		void reset() {
			quads = new ArrayList<>();
			colors = new ArrayList<>();
			plainQuads = new ArrayList<>();
			plainColors = new ArrayList<>();
			textured = false;
		}

		/** {@code bare}: ohne das eigene {@code at} und {@code rot} des Teils (es liegt dann um seinen Drehpunkt). */
		void part(JsonElement raw, Matrix4f parent, int depth, boolean bare) {
			if (!raw.isJsonObject()) {
				throw new IllegalArgumentException(id + ": Teil ist kein Objekt");
			}
			if (depth > MAX_DEPTH) {
				throw new IllegalArgumentException(id + ": Teile höchstens " + MAX_DEPTH + " Ebenen tief");
			}
			if (++parts > MAX_PARTS) {
				throw new IllegalArgumentException(id + ": mehr als " + MAX_PARTS + " Teile");
			}
			JsonObject json = raw.getAsJsonObject();
			// wie ein Modellteil in Minecraft: erst zum Drehpunkt, dann um z, y, x drehen
			Matrix4f matrix = new Matrix4f(parent);
			if (json.has("at")) {
				float[] at = triple(json.get("at"), MAX_PIXELS, id + ": at");
				if (!bare) {
					matrix.translate(at[0], at[1], at[2]);
				}
			}
			if (json.has("rot")) {
				float[] rot = triple(json.get("rot"), MAX_DEGREES, id + ": rot");
				if (!bare) {
					matrix.rotateZYX((float) Math.toRadians(rot[2]), (float) Math.toRadians(rot[1]), (float) Math.toRadians(rot[0]));
				}
			}
			if (swing != Swing.IGNORED && json.has("swing")) {
				if (swing != Swing.TOP_LEVEL || depth != 1) {
					throw new IllegalArgumentException(id + ": swing gibt es nur bei Gürteln und Flügeln in der obersten Ebene");
				}
				if (++swings > MAX_SWINGS) {
					throw new IllegalArgumentException(id + ": mehr als " + MAX_SWINGS + " schwingende Teile");
				}
			}
			Texture[] skin = textures != null && json.has("texture") ? skin(json.get("texture")) : null;
			boolean any = false;
			JsonElement rawBoxes = json.get("boxes");
			if (rawBoxes != null) {
				if (!rawBoxes.isJsonArray()) {
					throw new IllegalArgumentException(id + ": boxes ist keine Liste");
				}
				JsonArray list = rawBoxes.getAsJsonArray();
				if (!list.isEmpty()) {
					String rawColor = CatalogEntry.string(json, "color");
					if (rawColor == null || !COLOR.matcher(rawColor).matches()) {
						throw new IllegalArgumentException(id + ": color fehlt (#rrggbb)");
					}
					int color = argb(rawColor);
					for (JsonElement box : list) {
						box(box, matrix, color, skin);
					}
					any = true;
				}
			}
			JsonElement children = json.get("parts");
			if (children != null) {
				if (!children.isJsonArray()) {
					throw new IllegalArgumentException(id + ": parts ist keine Liste");
				}
				for (JsonElement child : children.getAsJsonArray()) {
					part(child, matrix, depth + 1, false);
					any = true;
				}
			}
			if (!any) {
				throw new IllegalArgumentException(id + ": Teil ohne Würfel und ohne Unterteile");
			}
		}

		/** {@code "texture"} eines Teils: je Fläche ({@link Face}) die Textur oder {@code null} (Grundfarbe). */
		private Texture[] skin(JsonElement raw) {
			Texture[] skin = new Texture[Face.ALL.length];
			if (raw.isJsonPrimitive()) {
				Arrays.fill(skin, texture(raw));
				return skin;
			}
			if (!raw.isJsonObject()) {
				throw new IllegalArgumentException(id + ": texture ist weder Name noch Objekt");
			}
			JsonObject byFace = raw.getAsJsonObject();
			if (byFace.has("all")) {
				Arrays.fill(skin, texture(byFace.get("all")));
			}
			for (Map.Entry<String, JsonElement> entry : byFace.entrySet()) {
				switch (entry.getKey()) {
					case "all" -> { }
					case "front" -> skin[Face.FRONT.ordinal()] = texture(entry.getValue());
					case "back" -> skin[Face.BACK.ordinal()] = texture(entry.getValue());
					case "left" -> skin[Face.LEFT.ordinal()] = texture(entry.getValue());
					case "right" -> skin[Face.RIGHT.ordinal()] = texture(entry.getValue());
					case "top" -> skin[Face.TOP.ordinal()] = texture(entry.getValue());
					case "bottom" -> skin[Face.BOTTOM.ordinal()] = texture(entry.getValue());
					default -> throw new IllegalArgumentException(id + ": texture: diese Fläche gibt es nicht");
				}
			}
			return skin;
		}

		private Texture texture(JsonElement name) {
			Texture texture = name.isJsonPrimitive() && textures != null ? textures.get(name.getAsString()) : null;
			if (texture == null) {
				throw new IllegalArgumentException(id + ": texture: diese Textur gibt es nicht");
			}
			return texture;
		}

		private void box(JsonElement raw, Matrix4f matrix, int color, Texture @Nullable [] skin) {
			if (!raw.isJsonArray() || raw.getAsJsonArray().size() != 6) {
				throw new IllegalArgumentException(id + ": Würfel braucht [x, y, z, Breite, Höhe, Tiefe]");
			}
			if (++boxes > MAX_BOXES) {
				throw new IllegalArgumentException(id + ": mehr als " + MAX_BOXES + " Würfel");
			}
			JsonArray array = raw.getAsJsonArray();
			// kleine und große Ecke; in double wie auf Server und in baker.py, damit überall gleich viele Bildpunkte herauskommen
			double[][] corners = new double[2][3];
			for (int i = 0; i < 3; i++) {
				CatalogEntry.number(array.get(i), -MAX_PIXELS, MAX_PIXELS, id + ": Würfel-Position");
				CatalogEntry.number(array.get(i + 3), 0.05f, MAX_PIXELS, id + ": Würfel-Größe");
				corners[0][i] = array.get(i).getAsDouble();
				corners[1][i] = corners[0][i] + array.get(i + 3).getAsDouble();
			}
			for (Face face : Face.ALL) {
				Side side = new Side(face, matrix, corners);
				float[] whole = side.quad(0, 0, side.width, side.height);
				plainQuads.add(whole);
				plainColors.add(color);
				Texture texture = skin == null ? null : skin[face.ordinal()];
				if (texture == null) {
					quads.add(whole);
					colors.add(color);
				} else {
					textured = true;
					paint(side, texture);
				}
			}
		}

		/**
		 * Eine Fläche mit Textur: je Zelle eine farbige Fläche, durchsichtige bleiben weg. Nur ganze Spalten
		 * und Zeilen mit gleichem Inhalt werden zusammengefasst – so bleibt das Raster durchgehend und es
		 * blitzen keine Ritzen (T-Stöße).
		 */
		private void paint(Side side, Texture texture) {
			String[] rows = texture.rows;
			int high = rows.length;
			int wide = rows[0].length();
			int columns = texture.fit ? wide : steps(side.width, texture.texel);
			int lines = texture.fit ? high : steps(side.height, texture.texel);
			cells += columns * lines;
			if (cells > MAX_CELLS) {
				throw new IllegalArgumentException(id + ": mehr als " + MAX_CELLS + " Bildpunkte");
			}
			double stepX = texture.fit ? side.width / columns : texture.texel;
			double stepY = texture.fit ? side.height / lines : texture.texel;
			// Anfang jeder Spalte und Zeile, deren Inhalt sich von der davor unterscheidet
			int[] us = new int[columns];
			int[] vs = new int[lines];
			int countU = 0;
			int countV = 0;
			for (int u = 0; u < columns; u++) {
				boolean same = u > 0;
				for (int v = 0; same && v < lines; v++) {
					same = rows[v % high].charAt(u % wide) == rows[v % high].charAt((u - 1) % wide);
				}
				if (!same) {
					us[countU++] = u;
				}
			}
			for (int v = 0; v < lines; v++) {
				boolean same = v > 0;
				for (int u = 0; same && u < columns; u++) {
					same = rows[v % high].charAt(u % wide) == rows[(v - 1) % high].charAt(u % wide);
				}
				if (!same) {
					vs[countV++] = v;
				}
			}
			for (int v = 0; v < countV; v++) {
				double top = Math.min(vs[v] * stepY, side.height);
				double bottom = v + 1 < countV ? Math.min(vs[v + 1] * stepY, side.height) : side.height;
				for (int u = 0; u < countU; u++) {
					char cell = rows[vs[v] % high].charAt(us[u] % wide);
					if (cell == '.') {
						continue;
					}
					double left = Math.min(us[u] * stepX, side.width);
					double right = u + 1 < countU ? Math.min(us[u + 1] * stepX, side.width) : side.width;
					quads.add(side.quad(left, top, right, bottom));
					colors.add(texture.palette[cell]);
				}
			}
		}

		/** So viele Bildpunkte der Größe {@code texel} braucht eine Länge; der letzte darf schmaler sein. */
		private static int steps(double length, double texel) {
			return Math.max(1, (int) Math.ceil(length / texel - 0.001));
		}
	}

	/** Eine Fläche eines Würfels, schon an ihrem Platz im Modell; liefert Ausschnitte davon. */
	private static final class Side {
		private final Face face;
		private final Matrix4f matrix;
		private final double[] origin = new double[3];
		private final Vector3f normal;
		private final double width;
		private final double height;

		/** {@code corners}: kleine und große Ecke des Würfels. */
		Side(Face face, Matrix4f matrix, double[][] corners) {
			this.face = face;
			this.matrix = matrix;
			double across = 0;
			double down = 0;
			for (int axis = 0; axis < 3; axis++) {
				double size = corners[1][axis] - corners[0][axis];
				origin[axis] = corners[face.corner[axis]][axis];
				across += Math.abs(face.across[axis]) * size;
				down += Math.abs(face.down[axis]) * size;
			}
			width = across;
			height = down;
			normal = matrix.transformDirection(face.normal[0], face.normal[1], face.normal[2], new Vector3f()).normalize();
		}

		/** Ausschnitt von Spalte {@code left} bis {@code right} und Zeile {@code top} bis {@code bottom} (Pixel ab dem Ursprung). */
		float[] quad(double left, double top, double right, double bottom) {
			float[] quad = new float[QUAD];
			corner(quad, 0, right, top);
			corner(quad, 3, left, top);
			corner(quad, 6, left, bottom);
			corner(quad, 9, right, bottom);
			quad[12] = normal.x;
			quad[13] = normal.y;
			quad[14] = normal.z;
			return quad;
		}

		private void corner(float[] quad, int at, double across, double down) {
			Vector3f point = matrix.transformPosition(
				(float) (origin[0] + face.across[0] * across + face.down[0] * down),
				(float) (origin[1] + face.across[1] * across + face.down[1] * down),
				(float) (origin[2] + face.across[2] * across + face.down[2] * down), new Vector3f());
			quad[at] = point.x;
			quad[at + 1] = point.y;
			quad[at + 2] = point.z;
		}
	}
}
