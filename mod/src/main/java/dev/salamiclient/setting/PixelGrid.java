package dev.salamiclient.setting;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.Arrays;
import java.util.Base64;

/**
 * Kleines Pixelbild (z. B. ein selbst gezeichnetes Fadenkreuz): quadratisch mit ungerader Kantenlänge,
 * damit es eine echte Mitte gibt. Jeder Pixel ist ein Index in die Palette, 0 = durchsichtig.
 *
 * <p><b>Einfarbig</b> (nur Index 0 und 1): das Bild nimmt beim Zeichnen die Farbe des Moduls an, samt
 * Regenbogen. <b>Mehrfarbig</b>: bis zu {@link #MAX_COLORS} eigene Farben, gezeichnet wie gemalt.
 *
 * <p>Unveränderlich; bearbeitet wird eine Kopie von {@link #pixels()} und daraus ein neues Bild gebaut.
 * Gespeichert als {@code {"name": "…", "size": 15, "pixels": "<Base64>"}}. Die Bytes: Format (1 = einfarbig,
 * 2 = mehrfarbig), Kantenlänge, dann einfarbig 1 Bit je Pixel, mehrfarbig Anzahl Farben + je 4 Bytes ARGB +
 * 4 Bit je Pixel. Der Teilen-Code ist {@code SC1:} + dieselben Bytes als Base64.
 */
public final class PixelGrid {
	/** Erlaubte Kantenlängen. */
	public static final int[] SIZES = {15, 21, 31};
	/** Farben eines mehrfarbigen Bildes (ohne „durchsichtig“). */
	public static final int MAX_COLORS = 15;
	public static final int MAX_NAME = 24;
	public static final String SHARE_PREFIX = "SC1:";
	/** Längster Teilen-Code, der überhaupt gelesen wird (31×31 mehrfarbig sind rund 750 Zeichen). */
	private static final int MAX_CODE = 1024;

	private static final int FORMAT_MONO = 1;
	private static final int FORMAT_COLOR = 2;

	private final String name;
	private final int size;
	/** ARGB je Index ab 1 (Index 0 ist durchsichtig); leer = einfarbig. */
	private final int[] palette;
	private final byte[] pixels;

	private PixelGrid(String name, int size, int[] palette, byte[] pixels) {
		this.name = name;
		this.size = size;
		this.palette = palette;
		this.pixels = pixels;
	}

	/** Leeres einfarbiges Bild. */
	public static PixelGrid empty(int size) {
		int valid = validSize(size) ? size : SIZES[0];
		return new PixelGrid("", valid, new int[0], new byte[valid * valid]);
	}

	/**
	 * Bild aus Pixel-Indizes ({@code size × size}, zeilenweise). {@code palette} leer oder {@code null} =
	 * einfarbig (jeder Index über 0 zählt als gesetzt). Ungültige Größen ergeben {@code null}.
	 */
	public static PixelGrid of(String name, int size, int[] palette, byte[] pixels) {
		if (!validSize(size) || pixels == null || pixels.length != size * size) {
			return null;
		}
		int[] colors = palette == null ? new int[0] : Arrays.copyOf(palette, Math.min(palette.length, MAX_COLORS));
		byte[] copy = new byte[pixels.length];
		for (int i = 0; i < pixels.length; i++) {
			int index = pixels[i] & 0xFF;
			copy[i] = (byte) (colors.length == 0 ? (index > 0 ? 1 : 0) : (index > colors.length ? 0 : index));
		}
		return new PixelGrid(cleanName(name), size, colors, copy);
	}

	/**
	 * Einfarbiges Bild aus Zeilen Text: alles außer Punkt und Leerzeichen ist ein gesetzter Pixel. Die
	 * Zeichnung wird in der kleinsten passenden Größe mittig gesetzt (für die Vorlagen im Code).
	 */
	public static PixelGrid ofArt(String name, String... rows) {
		int needed = rows.length;
		for (String row : rows) {
			needed = Math.max(needed, row.length());
		}
		int size = SIZES[SIZES.length - 1];
		for (int candidate : SIZES) {
			if (candidate >= needed) {
				size = candidate;
				break;
			}
		}
		byte[] pixels = new byte[size * size];
		int top = (size - rows.length) / 2;
		for (int y = 0; y < rows.length && top + y < size; y++) {
			int left = (size - rows[y].length()) / 2;
			for (int x = 0; x < rows[y].length() && left + x < size; x++) {
				char c = rows[y].charAt(x);
				if (c != '.' && c != ' ' && top + y >= 0 && left + x >= 0) {
					pixels[(top + y) * size + left + x] = 1;
				}
			}
		}
		return new PixelGrid(cleanName(name), size, new int[0], pixels);
	}

	public static boolean validSize(int size) {
		for (int allowed : SIZES) {
			if (allowed == size) {
				return true;
			}
		}
		return false;
	}

	private static String cleanName(String raw) {
		if (raw == null) {
			return "";
		}
		StringBuilder clean = new StringBuilder();
		raw.codePoints().filter(c -> c >= 0x20 && c != 0x7F && c != 0xA7).forEach(clean::appendCodePoint);
		String text = clean.toString().trim();
		return text.length() > MAX_NAME ? text.substring(0, MAX_NAME) : text;
	}

	public String name() {
		return name;
	}

	public PixelGrid withName(String newName) {
		return new PixelGrid(cleanName(newName), size, palette, pixels);
	}

	public int size() {
		return size;
	}

	public boolean multicolor() {
		return palette.length > 0;
	}

	/** Farben ab Index 1 (Kopie); leer bei einfarbigen Bildern. */
	public int[] palette() {
		return palette.clone();
	}

	/** Pixel-Indizes zeilenweise (Kopie). */
	public byte[] pixels() {
		return pixels.clone();
	}

	/** Index des Pixels (0 = durchsichtig), außerhalb 0. */
	public int index(int x, int y) {
		return x < 0 || y < 0 || x >= size || y >= size ? 0 : pixels[y * size + x] & 0xFF;
	}

	public boolean isSet(int x, int y) {
		return index(x, y) != 0;
	}

	/** Farbe des Pixels: bei mehrfarbigen die gemalte, sonst {@code mono}; 0 = durchsichtig. */
	public int color(int x, int y, int mono) {
		int index = index(x, y);
		if (index == 0) {
			return 0;
		}
		return palette.length == 0 ? mono : palette[index - 1];
	}

	public boolean isEmpty() {
		for (byte pixel : pixels) {
			if (pixel != 0) {
				return false;
			}
		}
		return true;
	}

	public int count() {
		int count = 0;
		for (byte pixel : pixels) {
			if (pixel != 0) {
				count++;
			}
		}
		return count;
	}

	/**
	 * Mitte der gemalten Pixel {@code {x, y}} in Pixeln ab der linken oberen Ecke; bei gerader Breite oder
	 * Höhe liegt sie zwischen zwei Pixeln. Ein leeres Bild liefert die Mitte des Rasters.
	 */
	public float[] middle() {
		int minX = size;
		int minY = size;
		int maxX = -1;
		int maxY = -1;
		for (int i = 0; i < pixels.length; i++) {
			if (pixels[i] != 0) {
				minX = Math.min(minX, i % size);
				maxX = Math.max(maxX, i % size);
				minY = Math.min(minY, i / size);
				maxY = i / size;
			}
		}
		return maxX < 0 ? new float[] {size / 2F, size / 2F} : new float[] {(minX + maxX + 1) / 2F, (minY + maxY + 1) / 2F};
	}

	// ------------------------------------------------------------------ Speichern und Teilen

	/** Die Bytes des Bildes als Base64 (ohne Namen). */
	public String encode() {
		byte[] out;
		if (palette.length == 0) {
			out = new byte[2 + (pixels.length + 7) / 8];
			out[0] = FORMAT_MONO;
			out[1] = (byte) size;
			for (int i = 0; i < pixels.length; i++) {
				if (pixels[i] != 0) {
					out[2 + i / 8] |= (byte) (0x80 >> (i % 8));
				}
			}
		} else {
			int head = 3 + palette.length * 4;
			out = new byte[head + (pixels.length + 1) / 2];
			out[0] = FORMAT_COLOR;
			out[1] = (byte) size;
			out[2] = (byte) palette.length;
			for (int c = 0; c < palette.length; c++) {
				out[3 + c * 4] = (byte) (palette[c] >>> 24);
				out[4 + c * 4] = (byte) (palette[c] >>> 16);
				out[5 + c * 4] = (byte) (palette[c] >>> 8);
				out[6 + c * 4] = (byte) palette[c];
			}
			for (int i = 0; i < pixels.length; i++) {
				out[head + i / 2] |= (byte) ((pixels[i] & 0x0F) << (i % 2 == 0 ? 4 : 0));
			}
		}
		return Base64.getEncoder().withoutPadding().encodeToString(out);
	}

	/**
	 * Liest {@link #encode()} wieder ein – streng: Format, Größe (nur {@link #SIZES}), genaue Länge und
	 * Palettenindizes müssen stimmen. Alles andere ergibt {@code null}.
	 */
	public static PixelGrid decode(String name, String base64) {
		if (base64 == null || base64.length() > MAX_CODE) {
			return null;
		}
		byte[] in;
		try {
			in = Base64.getDecoder().decode(base64.trim());
		} catch (IllegalArgumentException e) {
			return null;
		}
		if (in.length < 3) {
			return null;
		}
		int size = in[1] & 0xFF;
		if (!validSize(size)) {
			return null;
		}
		byte[] pixels = new byte[size * size];
		if (in[0] == FORMAT_MONO) {
			if (in.length != 2 + (pixels.length + 7) / 8) {
				return null;
			}
			for (int i = 0; i < pixels.length; i++) {
				pixels[i] = (byte) ((in[2 + i / 8] & (0x80 >> (i % 8))) != 0 ? 1 : 0);
			}
			return new PixelGrid(cleanName(name), size, new int[0], pixels);
		}
		if (in[0] != FORMAT_COLOR) {
			return null;
		}
		int colors = in[2] & 0xFF;
		int head = 3 + colors * 4;
		if (colors < 1 || colors > MAX_COLORS || in.length != head + (pixels.length + 1) / 2) {
			return null;
		}
		int[] palette = new int[colors];
		for (int c = 0; c < colors; c++) {
			palette[c] = (in[3 + c * 4] & 0xFF) << 24 | (in[4 + c * 4] & 0xFF) << 16 | (in[5 + c * 4] & 0xFF) << 8 | (in[6 + c * 4] & 0xFF);
		}
		for (int i = 0; i < pixels.length; i++) {
			int index = (in[head + i / 2] >> (i % 2 == 0 ? 4 : 0)) & 0x0F;
			if (index > colors) {
				return null;
			}
			pixels[i] = (byte) index;
		}
		return new PixelGrid(cleanName(name), size, palette, pixels);
	}

	/** Code zum Weitergeben (Zwischenablage). */
	public String shareCode() {
		return SHARE_PREFIX + encode();
	}

	/** Liest einen Teilen-Code; {@code null}, wenn er nicht genau passt. */
	public static PixelGrid fromShareCode(String code) {
		if (code == null) {
			return null;
		}
		String text = code.trim();
		if (text.length() > MAX_CODE || !text.startsWith(SHARE_PREFIX)) {
			return null;
		}
		return decode("", text.substring(SHARE_PREFIX.length()));
	}

	public JsonObject toJson() {
		JsonObject json = new JsonObject();
		json.addProperty("name", name);
		json.addProperty("size", size);
		json.addProperty("pixels", encode());
		return json;
	}

	/** {@code null} bei allem, was kein gültiges Bild ist. */
	public static PixelGrid fromJson(JsonElement json) {
		if (json == null || !json.isJsonObject()) {
			return null;
		}
		JsonObject obj = json.getAsJsonObject();
		JsonElement pixels = obj.get("pixels");
		if (pixels == null || !pixels.isJsonPrimitive()) {
			return null;
		}
		JsonElement name = obj.get("name");
		PixelGrid grid = decode(name != null && name.isJsonPrimitive() ? name.getAsString() : "", pixels.getAsString());
		JsonElement size = obj.get("size");
		if (grid != null && size != null && size.isJsonPrimitive() && size.getAsJsonPrimitive().isNumber() && size.getAsInt() != grid.size) {
			return null;
		}
		return grid;
	}

	@Override
	public boolean equals(Object other) {
		return other instanceof PixelGrid grid && size == grid.size && name.equals(grid.name)
			&& Arrays.equals(palette, grid.palette) && Arrays.equals(pixels, grid.pixels);
	}

	@Override
	public int hashCode() {
		return 31 * (31 * (31 * size + name.hashCode()) + Arrays.hashCode(palette)) + Arrays.hashCode(pixels);
	}
}
