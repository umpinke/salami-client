package dev.salamiclient.capes.art;

import java.lang.ref.SoftReference;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Ein Teil eines Motivs, der sich nicht bewegt, als einmal gemaltes Relief: Farbe, Glanz und
 * Neigung der Oberfläche je Pixel. Das Motiv malt es mit {@link Painter} so aufwendig, wie es
 * will, und lässt je Bild nur noch Licht darüberwandern – das kostet fast nichts.
 *
 * <p>Gemalt wird beim ersten Zugriff in genau der Auflösung, die gerade gebraucht wird. Alle
 * Threads, die dabei ankommen, malen mit. Danach darf der Speicher jederzeit wieder weg.
 *
 * <p>Ein Pixel ist ein {@code long} aus acht Werten zu je 8 Bit: Rot, Grün, Blau, Glanz,
 * Neigung x und y (128 = eben), Deckung, frei.
 */
final class Relief {
	private static final long LANES = 0x00FF00FF00FF00FFL;

	interface Painter {
		/** Malt den Punkt (x, y) in {@code b}; {@code px} = Pixelgröße für weiche Kanten. */
		void paint(Brush b, double x, double y, double px);
	}

	/** Der Pinsel: liegt je Punkt anfangs leer (schwarz, eben, matt, voll deckend) vor. */
	static final class Brush {
		final Rgb color = new Rgb();
		/** Glanz 0..1. */
		double gloss;
		/** Neigung der Fläche (Anteil nach rechts/unten, −1..1). */
		double nx;
		double ny;
		/** Höhe feiner Erhebungen; ihre Neigung kommt zur Fläche dazu. */
		double h;
		double alpha;
		/** Freier Wert 0..1 fürs Motiv. */
		double extra;

		private void clear() {
			color.set(0, 0, 0);
			gloss = nx = ny = h = extra = 0;
			alpha = 1;
		}

		/** Neue Lage mit Deckung {@code a}: Farbe, Glanz und Neigung gehen in die neuen über, Höhe ebenso. */
		void lay(double a, int hex, double gloss, double nx, double ny, double h) {
			color.mix(hex, a);
			surface(a, gloss, nx, ny, h);
		}

		void surface(double a, double gloss, double nx, double ny, double h) {
			this.gloss += (gloss - this.gloss) * a;
			this.nx += (nx - this.nx) * a;
			this.ny += (ny - this.ny) * a;
			this.h += (h - this.h) * a;
		}
	}

	private static final class Layer {
		final double px;
		final int w;
		final int h;
		final long[] data;

		Layer(double px, int w, int h) {
			this.px = px;
			this.w = w;
			this.h = h;
			data = new long[w * h];
		}
	}

	private final double x0;
	private final double y0;
	private final double x1;
	private final double y1;
	private final Painter painter;
	/** Die beiden zuletzt gebrauchten Auflösungen (die Vorschau für den Launcher wechselt zwischen zweien). */
	private volatile SoftReference<Layer> done = new SoftReference<>(null);
	private volatile SoftReference<Layer> older = new SoftReference<>(null);
	private Bake running;

	/** Relief für den Ausschnitt x0..x1, y0..y1 der Malfläche. */
	Relief(double x0, double y0, double x1, double y1, Painter painter) {
		this.x0 = x0;
		this.y0 = y0;
		this.x1 = x1;
		this.y1 = y1;
		this.painter = painter;
	}

	/** Der Pixel am Punkt (x, y); außerhalb des Ausschnitts der am Rand. */
	long at(double x, double y, double px) {
		Layer l = layer(px);
		int ix = Math.max(0, Math.min(l.w - 1, (int) ((x - x0) / px)));
		int iy = Math.max(0, Math.min(l.h - 1, (int) ((y - y0) / px)));
		return l.data[iy * l.w + ix];
	}

	/** Wie {@link #at}, aber weich zwischen den Pixeln (für bewegte Teile); außerhalb 0 = nichts. */
	long soft(double x, double y, double px) {
		Layer l = layer(px);
		double fx = (x - x0) / px - 0.5;
		double fy = (y - y0) / px - 0.5;
		if (fx < 0 || fy < 0 || fx >= l.w - 1 || fy >= l.h - 1) {
			return 0;
		}
		int ix = (int) fx;
		int iy = (int) fy;
		int ax = (int) ((fx - ix) * 16);
		int ay = (int) ((fy - iy) * 16);
		int o = iy * l.w + ix;
		long a = l.data[o];
		long b = l.data[o + 1];
		long c = l.data[o + l.w];
		long d = l.data[o + l.w + 1];
		int wa = (16 - ax) * (16 - ay);
		int wb = ax * (16 - ay);
		int wc = (16 - ax) * ay;
		int wd = ax * ay;
		long even = (a & LANES) * wa + (b & LANES) * wb + (c & LANES) * wc + (d & LANES) * wd;
		long odd = (a >>> 8 & LANES) * wa + (b >>> 8 & LANES) * wb + (c >>> 8 & LANES) * wc + (d >>> 8 & LANES) * wd;
		return even >>> 8 & LANES | odd & ~LANES;
	}

	static double red(long v) {
		return (v >>> 56) / 255.0;
	}

	static double green(long v) {
		return (v >>> 48 & 255) / 255.0;
	}

	static double blue(long v) {
		return (v >>> 40 & 255) / 255.0;
	}

	static double gloss(long v) {
		return (v >>> 32 & 255) / 255.0;
	}

	static double nx(long v) {
		return ((v >>> 24 & 255) - 128) / 127.0;
	}

	static double ny(long v) {
		return ((v >>> 16 & 255) - 128) / 127.0;
	}

	static double alpha(long v) {
		return (v >>> 8 & 255) / 255.0;
	}

	static double extra(long v) {
		return (v & 255) / 255.0;
	}

	private Layer layer(double px) {
		Layer l = done.get();
		if (l != null && l.px == px) {
			return l;
		}
		l = older.get();
		return l != null && l.px == px ? l : bake(px);
	}

	private Layer bake(double px) {
		Bake bake;
		synchronized (this) {
			Layer l = done.get();
			if (l != null && l.px == px) {
				return l;
			}
			if (running == null || running.layer.px != px) {
				running = new Bake(px);
			}
			bake = running;
		}
		bake.help();
		synchronized (this) {
			if (running == bake) {
				running = null;
				older = done;
				done = new SoftReference<>(bake.layer);
			}
		}
		return bake.layer;
	}

	/** Ein laufender Malgang: erst alle Zeilen malen, dann aus den Höhen die Neigungen rechnen. */
	private final class Bake {
		final Layer layer;
		private final float[] high;
		private final float[] tiltX;
		private final float[] tiltY;
		private final AtomicInteger nextPaint = new AtomicInteger();
		private final AtomicInteger nextTilt = new AtomicInteger();
		private final CountDownLatch painted;
		private final CountDownLatch tilted;
		private volatile Throwable failed;

		Bake(double px) {
			int w = (int) Math.round((x1 - x0) / px);
			int h = (int) Math.round((y1 - y0) / px);
			layer = new Layer(px, w, h);
			high = new float[w * h];
			tiltX = new float[w * h];
			tiltY = new float[w * h];
			painted = new CountDownLatch(h);
			tilted = new CountDownLatch(h);
		}

		void help() {
			Brush brush = new Brush();
			for (int row; (row = nextPaint.getAndIncrement()) < layer.h; ) {
				try {
					paint(brush, row);
				} catch (Throwable e) {
					failed = e;
				} finally {
					painted.countDown();
				}
			}
			await(painted);
			for (int row; (row = nextTilt.getAndIncrement()) < layer.h; ) {
				tilt(row);
				tilted.countDown();
			}
			await(tilted);
			if (failed instanceof Error error) {
				throw error; // zu wenig Speicher: das Spiel nimmt dann eine kleinere Auflösung
			}
			if (failed != null) {
				throw new IllegalStateException("Relief nicht gemalt", failed);
			}
		}

		private void await(CountDownLatch latch) {
			boolean interrupted = false;
			while (true) {
				try {
					latch.await();
					break;
				} catch (InterruptedException e) {
					interrupted = true;
				}
			}
			if (interrupted) {
				Thread.currentThread().interrupt();
			}
		}

		/** Kleine Auflösungen mit mehreren Punkten je Pixel, sonst flimmern die feinen Details. */
		private void paint(Brush b, int row) {
			double px = layer.px;
			int n = px > 0.008 ? 4 : px > 0.004 ? 3 : px > 0.002 ? 2 : 1;
			double sub = px / n;
			double part = 1.0 / (n * n);
			for (int ix = 0; ix < layer.w; ix++) {
				double r = 0;
				double g = 0;
				double bl = 0;
				double gloss = 0;
				double nx = 0;
				double ny = 0;
				double h = 0;
				double alpha = 0;
				double extra = 0;
				for (int j = 0; j < n; j++) {
					for (int i = 0; i < n; i++) {
						b.clear();
						painter.paint(b, x0 + ix * px + (i + 0.5) * sub, y0 + row * px + (j + 0.5) * sub, sub);
						r += b.color.r;
						g += b.color.g;
						bl += b.color.b;
						gloss += b.gloss;
						nx += b.nx;
						ny += b.ny;
						h += b.h;
						alpha += b.alpha;
						extra += b.extra;
					}
				}
				int o = row * layer.w + ix;
				high[o] = (float) (h * part);
				tiltX[o] = (float) (nx * part);
				tiltY[o] = (float) (ny * part);
				layer.data[o] = lane(r * part) << 56 | lane(g * part) << 48 | lane(bl * part) << 40 | lane(gloss * part) << 32
					| lane(alpha * part) << 8 | lane(extra * part);
			}
		}

		private void tilt(int row) {
			int w = layer.w;
			int up = Math.max(0, row - 1) * w;
			int down = Math.min(layer.h - 1, row + 1) * w;
			for (int ix = 0; ix < w; ix++) {
				int o = row * w + ix;
				int left = Math.max(0, ix - 1);
				int right = Math.min(w - 1, ix + 1);
				double nx = tiltX[o] - (high[row * w + right] - high[row * w + left]) / (2 * layer.px);
				double ny = tiltY[o] - (high[down + ix] - high[up + ix]) / (2 * layer.px);
				double len = Math.sqrt(nx * nx + ny * ny);
				if (len > 0.95) {
					nx *= 0.95 / len;
					ny *= 0.95 / len;
				}
				layer.data[o] |= Math.round(nx * 127 + 128) << 24 | Math.round(ny * 127 + 128) << 16;
			}
		}

		private static long lane(double v) {
			return (long) (Art.clamp01(v) * 255 + 0.5);
		}
	}
}
