package dev.salamiclient.capes.art;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.InputStream;

/**
 * Winterlandschaft (Weihnachts-Quest 2026): ein fein gemaltes Bild – Polarlicht über
 * verschneiten Bergen, Blockhütte, geschmückter Baum, Schneemann, Reh – als Grundlage
 * ({@code assets/salami/textures/cape/winter_art.png}, 640x1024 = Außenseite in „4K“).
 * Darüber wird gerechnet, was sich bewegt: Schneefall, funkelnde Sterne, wogendes Polarlicht,
 * flackernde Fenster, blinkende Lichterkette und Glitzern im Schnee.
 *
 * <p>Die Stellen im Bild (Fenster, Baum …) stehen unten als Konstanten; wer das Bild
 * austauscht, muss sie anpassen.
 */
final class WinterCape extends CapeDesign {
	private static final String ART = "/assets/salami/textures/cape/winter_art.png";
	private static final int[] SKY = {0x060b22, 0x0f1d44, 0x22406e, 0xd8e4f6};
	/** Fenster und Laterne der Hütte: x, y, Radius des Scheins. */
	private static final double[] LIGHTS = {
		0.605, 0.656, 0.05,
		0.456, 0.807, 0.06,
		0.696, 0.797, 0.07,
		0.844, 0.797, 0.07,
		0.501, 0.807, 0.04,
	};
	/** Geschmückter Baum: links, oben, rechts, unten; Stern auf der Spitze: x, y. */
	private static final double[] TREE = {0.03, 0.52, 0.40, 1.03};
	private static final double[] TOP_STAR = {0.204, 0.542};

	/** Das Bild in halbierten Stufen (für kleine Auflösungen), je Stufe {Breite, Höhe, Pixel …}. */
	private static final int[][] MIPS = load();

	private final Drift far = new Drift(80, 1225, 0.004, 0.009, 0.03, false);
	private final Drift near = new Drift(24, 2412, 0.012, 0.022, 0.06, false);

	WinterCape() {
		super("winter", 48, 83);
	}

	private static int[][] load() {
		try (InputStream in = WinterCape.class.getResourceAsStream(ART)) {
			if (in == null) {
				return null;
			}
			BufferedImage image = ImageIO.read(in);
			int w = image.getWidth();
			int h = image.getHeight();
			int[] level = new int[2 + w * h];
			level[0] = w;
			level[1] = h;
			image.getRGB(0, 0, w, h, level, 2, w);
			java.util.List<int[]> mips = new java.util.ArrayList<>();
			mips.add(level);
			while (w >= 40 && w % 2 == 0 && h % 2 == 0) {
				int[] half = new int[2 + (w / 2) * (h / 2)];
				half[0] = w / 2;
				half[1] = h / 2;
				for (int y = 0; y < h / 2; y++) {
					for (int x = 0; x < w / 2; x++) {
						int o = 2 + y * 2 * w + x * 2;
						half[2 + y * (w / 2) + x] = average(level[o], level[o + 1], level[o + w], level[o + w + 1]);
					}
				}
				mips.add(half);
				level = half;
				w /= 2;
				h /= 2;
			}
			return mips.toArray(new int[0][]);
		} catch (Exception | LinkageError e) {
			return null;
		}
	}

	private static int average(int a, int b, int c, int d) {
		int r = ((a >> 16 & 255) + (b >> 16 & 255) + (c >> 16 & 255) + (d >> 16 & 255) + 2) >> 2;
		int g = ((a >> 8 & 255) + (b >> 8 & 255) + (c >> 8 & 255) + (d >> 8 & 255) + 2) >> 2;
		int bl = ((a & 255) + (b & 255) + (c & 255) + (d & 255) + 2) >> 2;
		return r << 16 | g << 8 | bl;
	}

	/** Farbe des Bildes an (x 0..1, y 0..1,6), weich zwischen den Pixeln; {@code px} wählt die Stufe. */
	private static void sample(Rgb out, double x, double y, double px) {
		int pick = 0;
		while (pick + 1 < MIPS.length && 1.5 / MIPS[pick][0] < px) {
			pick++;
		}
		int[] m = MIPS[pick];
		int w = m[0];
		int h = m[1];
		// der Flügel reicht links über das Bild hinaus: dort gespiegelt weitermalen statt zu verschmieren
		double fx = Math.max(0, Math.min(w - 1.001, Art.clamp01(Math.abs(x)) * w - 0.5));
		double fy = Math.max(0, Math.min(h - 1.001, Art.clamp01(y / HEIGHT) * h - 0.5));
		int ix = (int) fx;
		int iy = (int) fy;
		double ax = fx - ix;
		double ay = fy - iy;
		int o = 2 + iy * w + ix;
		int a = m[o];
		int b = m[o + 1];
		int c = m[o + w];
		int d = m[o + w + 1];
		double wa = (1 - ax) * (1 - ay);
		double wb = ax * (1 - ay);
		double wc = (1 - ax) * ay;
		double wd = ax * ay;
		out.set(
			((a >> 16 & 255) * wa + (b >> 16 & 255) * wb + (c >> 16 & 255) * wc + (d >> 16 & 255) * wd) / 255,
			((a >> 8 & 255) * wa + (b >> 8 & 255) * wb + (c >> 8 & 255) * wc + (d >> 8 & 255) * wd) / 255,
			((a & 255) * wa + (b & 255) * wb + (c & 255) * wc + (d & 255) * wd) / 255);
	}

	@Override
	protected double[] prepare(double t) {
		double[] a = far.at(t);
		double[] b = near.at(t);
		double[] all = new double[a.length + b.length];
		System.arraycopy(a, 0, all, 0, a.length);
		System.arraycopy(b, 0, all, a.length, b.length);
		return all;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (MIPS == null) {
			// Bild fehlt (sollte nie vorkommen): schlichter Nachthimmel über Schnee
			out.ramp(SKY, y / HEIGHT);
		} else {
			sample(out, x, y, px);
			animate(out, x, y, t);
		}

		// Schneefall
		for (int i = 0; i < far.count + near.count; i++) {
			int o = i * Drift.STRIDE;
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = pre[o + 2];
			if (Math.abs(dx) > size * 1.6 || Math.abs(dy) > size * 1.6) {
				continue;
			}
			double d = Math.sqrt(dx * dx + dy * dy) - size * 0.55;
			double strength = i < far.count ? 0.7 : 0.92;
			out.add(0xcfe0ff, Art.glow(Math.max(0, d), size * 0.5) * 0.12 * strength);
			out.mix(0xffffff, Art.cover(d, px) * strength);
		}
		trim(out, face, x, y, px, 0xe8f2ff, 0.3);
	}

	/** Alles, was sich im Bild bewegt – erkannt an Ort und Farbe der Pixel. */
	private static void animate(Rgb out, double x, double y, double t) {
		double lum = 0.3 * out.r + 0.6 * out.g + 0.1 * out.b;
		if (y < 0.44) {
			// Polarlicht wogt: grüne/türkise Schleier werden wellenweise heller
			double aurora = Art.smooth(0.12, 0.38, out.g - out.r);
			if (aurora > 0) {
				double wave = Math.sin(Art.TAU * (t - x * 1.3 + 0.25 * Math.sin(y * 9)));
				double wave2 = Math.sin(Art.TAU * (2 * t + x * 2.1 + y * 1.7));
				out.mul(1 + aurora * (0.22 * wave + 0.10 * wave2));
			}
			// zusätzliche funkelnde Sterne im dunklen Himmel
			if (y < 0.32 && lum < 0.3) {
				out.add(0xe6eeff, Art.star(x, y, 30, t, 0.3, 77) * 0.7);
			}
		}
		// Fenster und Laterne flackern warm
		double warm = Art.clamp01((out.r - out.b) * 2.2);
		if (warm > 0 && y > 0.58 && y < 0.92 && x > 0.36) {
			double flicker = Math.sin(Art.TAU * t * 3) * Math.sin(Art.TAU * t * 5 + 1);
			double near = 0;
			for (int i = 0; i < LIGHTS.length; i += 3) {
				double d = Math.hypot(x - LIGHTS[i], y - LIGHTS[i + 1]);
				near = Math.max(near, Math.exp(-d / LIGHTS[i + 2]));
			}
			out.mul(1 + warm * near * (0.10 + 0.16 * flicker));
			out.add(0xffb24a, warm * near * 0.06 * (1 + flicker));
		}
		// Lichterkette und Kugeln am Baum blinken nacheinander
		if (x > TREE[0] && x < TREE[2] && y > TREE[1] && y < TREE[3]) {
			double light = Art.smooth(0.55, 0.85, out.r) * Art.smooth(0.45, 0.7, out.g) * Art.smooth(0.0, 0.25, out.r - out.b);
			if (light > 0) {
				int cx = (int) Math.floor(x * 45);
				int cy = (int) Math.floor(y * 45);
				double blink = Math.sin(Art.TAU * (t * 2 + Art.rnd(cx, cy, 91)));
				out.mul(1 - light * 0.35 * (0.5 - 0.5 * blink));
				out.add(0xfff0b0, light * 0.25 * Math.max(0, blink));
			}
			double star = Math.hypot(x - TOP_STAR[0], y - TOP_STAR[1]);
			out.add(0xffe27a, Art.glow(star, 0.035) * 0.35 * (0.5 + 0.5 * Math.sin(Art.TAU * t * 2)));
		}
		// Glitzern im Schnee
		if (y > 0.9 && lum > 0.72 && out.b > out.r) {
			out.add(0xffffff, Art.star(x, y, 48, t, 0.14, 36) * 0.8);
		}
	}
}
