package dev.salamiclient.capes.art;

import java.lang.ref.SoftReference;

/**
 * Polarlicht: ein großer Lichtvorhang schwingt in Bögen aus dem Fjord bis über den Betrachter,
 * darunter verschneite Gipfel, eine rote Holzhütte am Ufer und alles noch einmal im Wasser.
 * Die Berge sind ein richtiges Höhenmodell, das einmal in das {@link Relief} gemalt wird; je Bild
 * bewegen sich nur Licht und Wellen.
 */
final class AuroraCape extends CapeDesign {
	private static final double X0 = -0.2;
	/** Horizont und Augenhöhe über dem Wasser. */
	private static final double HORIZON = 1.06;
	private static final double EYE = 0.10;
	/** Wasserlinie an der Hütte. */
	private static final double PIER = 1.128;

	/** Lichtgitter: Spalten, Zeilen, Kantenlänge einer Masche; je Masche Grün und Violett. */
	private static final int GW = 400;
	private static final int GH = 180;
	private static final double CELL = 1.2 / GW;
	private static final double CELL_Y = 1.0 / GH;
	private static final int LAMPS = GW * GH * 2;
	private static final int LAMP_COUNT = 24;

	private static final int[] SKY = {0x030718, 0x06112b, 0x0a2342, 0x11405a, 0x1b5c6b};
	private static final float[] SIN = new float[4098];

	static {
		for (int i = 0; i < SIN.length; i++) {
			SIN[i] = (float) Math.sin(Art.TAU * i / 4096);
		}
	}

	private final Relief land = new Relief(0, 0, 1, 1.22, (b, x, y, px) -> view(b, x, y, px, false));
	private final Relief mirror = new Relief(-0.02, 0.28, 1.02, HORIZON + 0.02, (b, x, y, px) -> view(b, x, y, px, true));
	private final Relief wing = new Relief(X0, 0, 1, HEIGHT, AuroraCape::wing);
	private volatile Light last;

	private record Light(double t, double[] grid) {}

	AuroraCape() {
		super("aurora", 48, 83);
	}

	// ------------------------------------------------------------------ je Bild

	/** Das Licht dieses Bildes; gemerkt, weil der Export je Zeile fragt. */
	@Override
	protected double[] prepare(double t) {
		Light l = last;
		if (l == null || l.t != t) {
			l = new Light(t, curtains(t));
			last = l;
		}
		return l.grid;
	}

	private static double[] curtains(double t) {
		double[] g = new double[LAMPS + LAMP_COUNT];
		// ferner, blasser Vorhang hinter den Gipfeln, dann der große
		curtain(g, t, 900, 0.34, 1);
		curtain(g, t, 2600, 1, 0);
		double[] row = new double[GW];
		for (int c = 0; c < 2; c++) {
			for (int y = 0; y < GH; y++) {
				int o = (y * GW) * 2 + c;
				for (int x = 0; x < GW; x++) {
					row[x] = g[o + x * 2];
				}
				for (int x = 0; x < GW; x++) {
					double wide = 0;
					for (int k = -8; k <= 8; k += 2) {
						wide += row[Math.max(0, Math.min(GW - 1, x + k))] * (10 - Math.abs(k));
					}
					double v = row[x] * 0.36 + (row[Math.max(0, x - 1)] + row[Math.min(GW - 1, x + 1)]) * 0.17 + wide * (0.30 / 50);
					g[o + x * 2] = 1 - Math.exp(-v);
				}
			}
		}
		// wie hell das Licht über jedem Abschnitt der Berge steht
		int span = GW / LAMP_COUNT;
		for (int i = 0; i < LAMP_COUNT; i++) {
			double sum = 0;
			for (int y = 0; y < GH; y += 4) {
				for (int x = Math.max(0, (i - 2) * span); x < Math.min(GW, (i + 3) * span); x += 5) {
					sum += g[(y * GW + x) * 2];
				}
			}
			g[LAMPS + i] = 0.45 + 4.2 * sum / (GH / 4 * span);
		}
		return g;
	}

	/** Ein Band am Himmel: Fußpunkt läuft über {@code u} aus der Ferne nach vorn, darüber stehen die Strahlen. */
	private static void curtain(double[] g, double t, int steps, double power, int kind) {
		double before = 0;
		for (int i = 0; i <= steps; i++) {
			double u = i / (double) steps;
			double x;
			double foot;
			double tall;
			if (kind == 0) {
				double swing = 0.13 + 0.46 * Math.pow(u, 0.8);
				x = 0.50 + 0.06 * u + swing * sin(0.10 + 1.12 * u + 0.030 * sin(t + u))
					+ (0.012 + 0.030 * u) * sin(4.3 * u - t) + 0.010 * sin(11 * u + t + 0.3);
				foot = 0.80 - 0.63 * Math.pow(u, 0.85) + (0.012 + 0.02 * u) * sin(2.6 * u - t + 0.2);
				tall = 0.16 + 0.50 * u;
			} else {
				x = -0.35 + 1.7 * u + 0.03 * sin(3 * u + t);
				foot = 0.60 + 0.05 * sin(1.3 * u - t + 0.1) - 0.10 * u;
				tall = 0.42;
			}
			// Strahlen: feine und breite Falten, die am Band entlangwandern
			double fine = Art.noise(u * 150 + t * 6, 3.7 + kind, 6, 0, 51) * 0.5 + Art.noise3(u * 95, 1.3, t * 3, 3, 52) * 0.5;
			double wide = Art.noise3(u * 13, 7.1, t * 2, 2, 53);
			double ray = (0.25 + 1.5 * fine * fine) * (0.35 + 1.3 * Art.smooth(0.2, 0.75, wide));
			double fade = Art.smooth(0, 0.10, u) * Art.smooth(1.02, 0.86, u);
			// wo das Band quer zum Blick läuft, wäre es sonst zu blass, an den Kehren zu grell
			double pace = Math.abs(x - before) * steps;
			before = x;
			double glow = power * ray * fade * 1.5 * GW / steps * Math.pow(pace + 0.12, 0.62);
			double high = tall * (0.7 + 0.6 * Art.noise3(u * 40, 2.2, t * 2, 2, 54));
			double gx = (x - X0) / CELL - 0.5;
			int ix = (int) Math.floor(gx);
			if (i > 0 && ix >= 0 && ix < GW - 1) {
				double f = gx - ix;
				int bottom = Math.min(GH - 1, (int) ((foot + 0.03) / CELL_Y));
				for (int y = 0; y <= bottom; y++) {
					double q = (foot - (y + 0.5) * CELL_Y) / high;
					if (q > 1.6) {
						continue;
					}
					double hem = Art.smooth(-0.022, 0.012, q * high);
					double green = hem * (1.5 * Math.exp(-2.5 * Math.max(0, q)) + 0.7 * Math.exp(-Math.max(0, q) * 30)) * glow;
					double violet = (0.55 * Art.smooth(0.25, 0.8, q) * Art.smooth(1.6, 0.5, q) + 0.5 * hem * Math.exp(-Math.abs(q * high) * 60)) * glow;
					int o = (y * GW + ix) * 2;
					g[o] += green * (1 - f);
					g[o + 2] += green * f;
					g[o + 1] += violet * (1 - f);
					g[o + 3] += violet * f;
				}
			}
		}
	}

	/** Sinus über ganze Umläufe aus der Tabelle. */
	private static double sin(double turns) {
		double p = (turns - Math.floor(turns)) * 4096;
		int i = (int) p;
		return SIN[i] + (SIN[i + 1] - SIN[i]) * (p - i);
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			out.set(0x0c2140).mix(0x0f4650, y / HEIGHT);
			light(out, x, y * 0.62, pre, 0.75);
			return;
		}
		if (face == WING) {
			long v = wing.at(x, y, px);
			scene(out, v, x, y, y * 0.72, t, pre, 0.75);
			return;
		}
		long v = land.at(x, y, px);
		double cover = y < 1.21 ? Relief.alpha(v) : 0;
		if (y > HORIZON && cover < 1) {
			water(out, x, y, t, px, pre);
			if (cover > 0) {
				double r = out.r;
				double g = out.g;
				double b = out.b;
				scene(out, v, x, y, y, t, pre, 1);
				out.set(Art.mix(r, out.r, cover), Art.mix(g, out.g, cover), Art.mix(b, out.b, cover));
			}
			return;
		}
		scene(out, v, x, y, y, t, pre, 1);
	}

	/** Himmel oder Land aus dem Relief {@code v}, dazu das Licht dieses Bildes ({@code ly} = Höhe im Lichtgitter). */
	private static void scene(Rgb out, long v, double x, double y, double ly, double t, double[] pre, double power) {
		double ground = Relief.alpha(v);
		out.set(Relief.red(v), Relief.green(v), Relief.blue(v));
		double extra = Relief.extra(v);
		double gloss = Relief.gloss(v);
		if (ground < 1) {
			double sky = 1 - ground;
			double star = gloss > 0 ? gloss * (0.62 + 0.38 * sin(t * (extra > 0.5 ? 2 : 1) + extra * 2)) * sky : 0;
			light(out, x, ly, pre, power * sky);
			out.add(0xe6f2ff, star * (1 - 0.55 * Art.clamp01(out.g)));
		}
		if (ground > 0) {
			double lamp = lamp(x, pre) * ground * power;
			out.add(0x35f0a8, extra * lamp * 0.62);
			// Fenster der Hütte
			if (gloss > 0.02) {
				double warm = gloss * ground * (0.93 + 0.07 * sin(3 * t) * sin(5 * t + 0.2));
				out.mix(0xffa638, warm).add(0xff8a2a, warm * 0.35);
			}
		}
	}

	/** Polarlicht am Punkt (x, y) des Himmels dazugeben. */
	private static void light(Rgb out, double x, double y, double[] pre, double power) {
		double fx = (x - X0) / CELL - 0.5;
		double fy = y / CELL_Y - 0.5;
		if (fy >= GH - 1) {
			return;
		}
		fx = fx < 0 ? 0 : fx > GW - 1.001 ? GW - 1.001 : fx;
		fy = fy < 0 ? 0 : fy;
		int ix = (int) fx;
		int iy = (int) fy;
		fx -= ix;
		fy -= iy;
		int o = (iy * GW + ix) * 2;
		int u = o + GW * 2;
		double green = ((pre[o] * (1 - fx) + pre[o + 2] * fx) * (1 - fy) + (pre[u] * (1 - fx) + pre[u + 2] * fx) * fy) * power;
		double violet = ((pre[o + 1] * (1 - fx) + pre[o + 3] * fx) * (1 - fy) + (pre[u + 1] * (1 - fx) + pre[u + 3] * fx) * fy) * power;
		double hot = green * green * green;
		double keep = 1 - 0.5 * green;
		out.r = out.r * keep + 0.06 * green + 0.62 * violet + 0.55 * hot;
		out.g = out.g * keep + 0.86 * green + 0.16 * violet + 0.16 * hot;
		out.b = out.b * keep + 0.52 * green + 0.86 * violet + 0.22 * hot;
	}

	private static double lamp(double x, double[] pre) {
		double p = Art.clamp01((x - X0) / 1.2) * (LAMP_COUNT - 1.001);
		int i = (int) p;
		return pre[LAMPS + i] + (pre[LAMPS + i + 1] - pre[LAMPS + i]) * (p - i);
	}

	/** Wasser: gespiegelte Landschaft, von perspektivischen Wellen verschoben. */
	private void water(Rgb out, double x, double y, double t, double px, double[] pre) {
		double d = y - HORIZON;
		double z = 1 / (d + 0.004);
		double wx = (x - 0.5) * z;
		// drei Wellenzüge, in der Ferne zu fein zum Zeichnen
		double a = sin(z * 2.6 + wx * 0.35 + 0.10 * sin(wx * 0.9 + t) + t) * Art.smooth(0.05, 0.22, d);
		double b = sin(z * 5.3 - wx * 1.1 + t * 2) * Art.smooth(0.12, 0.34, d);
		double c = sin(z * 1.3 + wx * 1.7 - t) * Art.smooth(0.03, 0.14, d);
		double slope = a * 0.5 + b * 0.22 + c * 0.35;
		double my = HORIZON - d * (1 + 0.55 * d) + slope * (0.006 + 0.075 * d);
		double mx = x + (c - b * 0.5) * 0.012 * d;
		long v = mirror.soft(mx, my, px);
		double ground = Relief.alpha(v);
		if (v == 0) {
			out.ramp(SKY, my / HORIZON);
		} else {
			out.set(Relief.red(v), Relief.green(v), Relief.blue(v));
		}
		if (ground < 1) {
			light(out, mx, my, pre, 1 - ground);
		}
		if (ground > 0) {
			out.add(0x35f0a8, Relief.extra(v) * lamp(x, pre) * 0.62 * ground);
			double warm = Relief.gloss(v) * ground;
			out.mix(0xffa638, warm);
		}
		// nach vorn sieht man ins tiefe Wasser
		out.mul(0.86 - 0.42 * Art.smooth(0.05, 0.60, d) + 0.16 * slope);
		out.add(0x06303c, 0.35 + 0.25 * slope);
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Blick über den Fjord; {@code flip} = so, wie ihn das Wasser spiegelt (noch nicht umgedreht). */
	private static void view(Relief.Brush b, double x, double y, double px, boolean flip) {
		sky(b, x, y, px, !flip);
		terrain(b, x, y, px, flip ? Terrain.get().mirror : Terrain.get().direct);
		cabin(b, x, flip ? y + 2 * (PIER - HORIZON) : y, px, flip);
	}

	private static void sky(Relief.Brush b, double x, double y, double px, boolean stars) {
		b.alpha = 0;
		b.color.ramp(SKY, Math.pow(Art.clamp01(y / HORIZON), 1.25));
		// zarte Milchstraße
		double band = (x - 0.25 - y * 0.55) * 0.87;
		double milk = Math.exp(-band * band / 0.022) * Art.fbm(x * 6, y * 6, 4, 61);
		b.color.add(0x3a5a86, 0.30 * milk);
		if (!stars) {
			return;
		}
		for (int k = 0; k < 2; k++) {
			double cells = k == 0 ? 11 : 30;
			double gx = x * cells + 40;
			double gy = y * cells + 40;
			int ix = (int) gx;
			int iy = (int) gy;
			if (Art.rnd(ix, iy, 62 + k) > (k == 0 ? 0.38 : 0.34 + 0.5 * milk)) {
				continue;
			}
			double dx = (gx - ix - 0.25 - 0.5 * Art.rnd(ix, iy, 64 + k)) / cells;
			double dy = (gy - iy - 0.25 - 0.5 * Art.rnd(ix, iy, 66 + k)) / cells;
			double size = (k == 0 ? 0.0016 : 0.0008) * (0.7 + Art.rnd(ix, iy, 68 + k));
			double r = Math.sqrt(dx * dx + dy * dy);
			double s = Art.cover(r - size, px);
			if (k == 0 && Art.rnd(ix, iy, 72) < 0.3) {
				// die hellsten mit feinem Strahlenkreuz
				s = Math.max(s, 0.8 * Math.exp(-Math.abs(dx) / 0.0008 - Math.abs(dy) / 0.006));
				s = Math.max(s, 0.8 * Math.exp(-Math.abs(dy) / 0.0008 - Math.abs(dx) / 0.006));
			}
			s = Math.max(s, 0.28 * Math.exp(-r * r / (size * size * 9)));
			if (s > b.gloss) {
				b.gloss = s;
				b.extra = Art.rnd(ix, iy, 70 + k);
			}
		}
	}

	/** Berge: Fels und Schnee mit kühlem Mondlicht; {@code extra} = wie viel Polarlicht die Fläche abbekommt. */
	private static void terrain(Relief.Brush b, double x, double y, double px, char[] hits) {
		Terrain m = Terrain.get();
		int n = 3;
		double r = 0;
		double g = 0;
		double bl = 0;
		double lit = 0;
		int land = 0;
		Rgb c = b.color;
		double skyR = c.r;
		double skyG = c.g;
		double skyB = c.b;
		for (int j = 0; j < n; j++) {
			for (int i = 0; i < n; i++) {
				double sx = x + ((i + 0.5) / n - 0.5) * px;
				double sy = y + ((j + 0.5) / n - 0.5) * px;
				double up = m.color(c, hits, sx, sy);
				if (up >= 0) {
					land++;
					r += c.r;
					g += c.g;
					bl += c.b;
					lit += up;
				}
			}
		}
		c.set(skyR, skyG, skyB);
		if (land == 0) {
			return;
		}
		double a = land / (double) (n * n);
		b.color.set(Art.mix(b.color.r, r / land, a), Art.mix(b.color.g, g / land, a), Art.mix(b.color.b, bl / land, a));
		b.gloss *= 1 - a;
		b.extra = land * 2 > n * n ? lit / land : b.extra * (1 - a);
		b.alpha = a;
	}

	/** Rote Holzhütte auf Pfählen, Fenster erleuchtet. */
	private static void cabin(Relief.Brush b, double x, double y, double px, boolean flip) {
		double cx = 0.775;
		double u = x - cx;
		double v = y - (PIER - 0.036);
		if (Math.abs(u) > 0.13 || v < -0.17 || v > 0.05) {
			return;
		}
		// Pfähle und Steg
		double post = Math.abs((u + 0.105) / 0.030 - Math.rint((u + 0.105) / 0.030)) * 0.030;
		if (Math.abs(u) < 0.108) {
			part(b, Art.cover(Math.max(post - 0.0028, Math.max(-v, v - 0.036)), px), 0x1a1210, 0.10);
		}
		part(b, Art.cover(box(u, v - 0.003, 0.112, 0.0045), px), 0x4a3426, 0.35);
		part(b, Art.cover(box(u, v + 0.0005, 0.112, 0.0012), px), 0xa9c4cc, 0.6);
		double plank = Art.smooth(0.34, 0.5, Math.abs(Art.fract(u / 0.0058) - 0.5));
		// Längswand
		double on = Art.cover(box(u - 0.044, v + 0.031, 0.049, 0.031), px);
		part(b, on, 0x8c1d1e, 0.10);
		b.color.mul(1 - on * (0.40 * plank + 0.45 * Art.smooth(-0.042, -0.060, v)));
		// Giebelwand, liegt im Schatten
		double gable = Math.max(box(u + 0.037, v + 0.052, 0.033, 0.052), (Math.abs(u + 0.037) * 1.35 - v - 0.108) * 0.6);
		on = Art.cover(gable, px);
		part(b, on, 0x5c1318, 0.05);
		b.color.mul(1 - on * 0.40 * plank);
		// Dachfläche mit dicker Schneedecke, darunter die Traufe
		double run = (v + 0.111) / 0.054;
		double roof = Math.max(Math.max(-v - 0.111, v + 0.057), Math.max(-0.037 + run * 0.038 - u, u - 0.070 - run * 0.034) * 0.8);
		part(b, Art.cover(Math.max(Math.abs(u - 0.052) - 0.050, Math.abs(v + 0.056) - 0.0022), px), 0x240d0e, 0.05);
		on = Art.cover(roof - 0.0016, px);
		part(b, on, 0x86aac6, 0.40);
		b.color.mul(1 - on * 0.45 * Art.smooth(0.55, 1.0, run + 0.10 * Art.noise(u * 90, 3, 81)));
		// Ortgang vorn: helles Brett mit Schnee darauf
		double rake = Math.abs(v + 0.108 - Math.abs(u + 0.037) * 1.35) * 0.6;
		double side = Math.abs(u + 0.037) - 0.041;
		part(b, Art.cover(Math.max(rake - 0.0026, side), px), 0xd9ebf5, 0.5);
		part(b, Art.cover(Math.max(Math.abs(rake - 0.0044) - 0.0012, Math.max(side, -v - 0.104 + Math.abs(u + 0.037) * 1.35)), px), 0x9a8f8a, 0.1);
		// Eiszapfen an der Traufe
		double ice = Math.abs(Art.fract(u / 0.0072) - 0.5) * 0.0072;
		double drop = 0.004 + 0.008 * Art.rnd((int) Math.floor(u / 0.0072) + 40, 5, 82);
		if (u > 0.003 && u < 0.098) {
			part(b, Art.cover(Math.max(ice - 0.0013 * (1 - (v + 0.055) / drop), Math.max(-v - 0.055, v + 0.055 - drop)), px) * 0.85, 0xbfe6f2, 0.8);
		}
		// Schornstein
		part(b, Art.cover(box(u - 0.052, v + 0.119, 0.0075, 0.017), px), 0x51393a, 0.2);
		part(b, Art.cover(box(u - 0.052, v + 0.137, 0.0095, 0.0028), px), 0xcfe4ee, 0.8);
		// weiße Eckbretter, Tür, Fenster
		part(b, Art.cover(box(u + 0.0045, v + 0.028, 0.0017, 0.028), px), 0xc9d6dc, 0.3);
		part(b, Art.cover(box(u - 0.0925, v + 0.028, 0.0017, 0.028), px), 0xc9d6dc, 0.3);
		part(b, Art.cover(box(u + 0.0695, v + 0.030, 0.0015, 0.030), px), 0x8d9aa2, 0.2);
		part(b, Art.cover(box(u - 0.045, v + 0.0225, 0.0095, 0.0225), px), 0xc9d6dc, 0.2);
		part(b, Art.cover(box(u - 0.045, v + 0.0215, 0.0072, 0.0205), px), 0x24413f, 0.1);
		part(b, Art.cover(box(u - 0.045, v + 0.0335, 0.0045, 0.0045), px), 0xffb84a, 0.0);
		window(b, u - 0.020, v + 0.031, 0.0110, 0.0125, px);
		window(b, u - 0.071, v + 0.031, 0.0110, 0.0125, px);
		window(b, u + 0.037, v + 0.030, 0.0135, 0.0125, px);
		window(b, u + 0.037, v + 0.072, 0.0060, 0.0065, px);
		// warmer Schein auf Steg und Wand
		if (!flip) {
			double q = Math.min((u + 0.037) * (u + 0.037), Math.min((u - 0.02) * (u - 0.02), (u - 0.071) * (u - 0.071))) + (v + 0.024) * (v + 0.024);
			b.color.add(0xff7a20, 0.34 * Math.exp(-q / 0.0006) * b.alpha);
		}
	}

	private static void window(Relief.Brush b, double u, double v, double w, double h, double px) {
		part(b, Art.cover(box(u, v, w, h), px), 0xc9d6dc, 0.2);
		double pane = Art.cover(box(u, v, w - 0.0024, h - 0.0024), px);
		pane *= 1 - 0.85 * Art.cover(Math.min(Math.abs(u), Math.abs(v + h * 0.2)) - 0.0008, px);
		b.gloss = Math.max(b.gloss, pane * (0.78 + 0.22 * Art.smooth(-h, h, v)));
	}

	private static double box(double x, double y, double w, double h) {
		double dx = Math.abs(x) - w;
		double dy = Math.abs(y) - h;
		double ox = Math.max(0, dx);
		double oy = Math.max(0, dy);
		return Math.sqrt(ox * ox + oy * oy) + Math.min(0, Math.max(dx, dy));
	}

	private static void part(Relief.Brush b, double a, int hex, double lit) {
		b.color.mix(hex, a);
		b.gloss *= 1 - a;
		b.extra += (lit * 0.45 - b.extra) * a;
		b.alpha = Math.max(b.alpha, a);
		if (a > 0) {
			b.color.mul(1 - 0.35 * a * (1 - lit));
		}
	}

	/** Flügel: nur Himmel und die Bergkette, ohne Hütte und Wasser. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		sky(b, x, y * 0.72, px * 0.72, true);
		terrain(b, x, 0.10 + (y - 0.35) * 0.80, px * 0.8, Terrain.get().direct);
	}

	/** Höhenmodell des Fjords, je Bildspalte von vorn nach hinten abgetastet. */
	private static final class Terrain {
		private static final int COLS = 1440;
		private static final int ROWS = 1464;
		private static final int DEPTHS = 460;
		private static final double STEP = 1.2 / COLS;
		private static final double STEP_Y = 1.22 / ROWS;
		private static final double NEAR = 0.95;
		private static final double FAR = 9.5;
		/** Gipfel: x, z, Höhe, Radius. */
		private static final double[] PEAKS = {
			-0.55, 5.6, 3.05, 2.5,
			0.95, 7.6, 2.55, 2.6,
			-3.1, 8.2, 2.9, 3.0,
			-1.75, 3.3, 1.75, 1.45,
			-2.4, 4.6, 2.4, 1.7,
			2.05, 3.9, 2.35, 1.65,
			3.6, 6.4, 3.2, 2.4,
			1.35, 2.35, 0.62, 0.85,
			-1.02, 1.75, 0.42, 0.62,
		};
		private static volatile SoftReference<Terrain> kept = new SoftReference<>(null);

		final float[] high = new float[COLS * DEPTHS];
		/** Je Bildpunkt die getroffene Tiefe in 1/128 Schritten (0 = Himmel oder Wasser), einmal direkt, einmal gespiegelt. */
		final char[] direct;
		final char[] mirror;

		static Terrain get() {
			Terrain m = kept.get();
			if (m != null) {
				return m;
			}
			synchronized (Terrain.class) {
				m = kept.get();
				if (m == null) {
					m = new Terrain();
					kept = new SoftReference<>(m);
				}
				return m;
			}
		}

		private Terrain() {
			for (int c = 0; c < COLS; c++) {
				double sx = X0 + (c + 0.5) * STEP - 0.5;
				for (int k = 0; k < DEPTHS; k++) {
					double z = depth(k);
					high[c * DEPTHS + k] = (float) height(sx * z, z);
				}
			}
			direct = look(EYE);
			mirror = look(-EYE);
		}

		private static double depth(double k) {
			return NEAR * Math.pow(FAR / NEAR, k / (DEPTHS - 1));
		}

		private static double height(double x, double z) {
			double wx = x + 0.22 * (Art.noise(x * 1.7 + 9, z * 1.7, 31) - 0.5);
			double wz = z + 0.22 * (Art.noise(x * 1.7 + 30, z * 1.7, 32) - 0.5);
			double best = -0.2;
			for (int i = 0; i < PEAKS.length; i += 4) {
				double dx = wx - PEAKS[i];
				double dz = wz - PEAKS[i + 1];
				double d = Math.sqrt(dx * dx + dz * dz) / PEAKS[i + 3];
				if (d < 1.15) {
					// Grate laufen vom Gipfel nach unten
					double an = Math.atan2(dz, dx);
					double rib = Math.abs(Math.sin(an * 1.5 + i)) * 0.6 + Math.abs(Math.sin(an * 3.5 + i * 2.3)) * 0.4;
					double q = Math.max(-0.15, 1 - d * (0.86 + 0.34 * rib));
					best = Math.max(best, PEAKS[i + 2] * (q > 0 ? Math.pow(q, 1.25) : q));
				}
			}
			// scharfe Rinnen, oben stärker als am Ufer
			double sum = 0;
			double amp = 0.5;
			double fx = wx * 1.5 + 20;
			double fz = wz * 1.5 + 20;
			for (int o = 0; o < 6; o++) {
				double n = 1 - Math.abs(2 * Art.noise(fx, fz, 33 + o) - 1);
				sum += n * n * amp;
				amp *= 0.47;
				double turn = fx * 0.8 - fz * 0.6;
				fz = (fx * 0.6 + fz * 0.8) * 2.05;
				fx = turn * 2.05;
			}
			return best + (sum - 0.42) * (0.10 + 0.42 * Math.max(0, Math.min(1.2, best)));
		}

		/** Von vorn nach hinten: jede Tiefe deckt, was über allem Näheren hervorschaut. */
		private char[] look(double eye) {
			char[] hits = new char[COLS * ROWS];
			for (int c = 0; c < COLS; c++) {
				double top = ROWS;
				double beforeY = Double.NaN;
				for (int k = 0; k < DEPTHS; k++) {
					double h = high[c * DEPTHS + k];
					double y = (HORIZON - (Math.max(h, 0) - eye) / depth(k)) / STEP_Y - 0.5;
					if (h > 0 && y < top) {
						for (int r = (int) Math.ceil(y); r < top; r++) {
							// zwischen zwei Tiefen weich
							double f = Double.isNaN(beforeY) || beforeY <= y ? 0 : Art.clamp01((r - y) / (beforeY - y));
							if (r >= 0 && r < ROWS) {
								hits[r * COLS + c] = (char) (Math.max(0, k - f) * 128 + 1);
							}
						}
					}
					// das Spiegelbild geht über die offene Wasserfläche hinweg
					if (h > 0 || eye > 0) {
						top = Math.min(top, Math.ceil(y));
					}
					beforeY = y;
				}
			}
			return hits;
		}

		private double at(int c, int k) {
			return high[Math.max(0, Math.min(COLS - 1, c)) * DEPTHS + Math.max(0, Math.min(DEPTHS - 1, k))];
		}

		/** Farbe des getroffenen Punkts; Ergebnis ist der Anteil Polarlicht oder −1 für „kein Land“. */
		double color(Rgb out, char[] hits, double x, double y) {
			int c = (int) ((x - X0) / STEP);
			int r = (int) (y / STEP_Y);
			if (c < 0 || c >= COLS || r < 0 || r >= ROWS) {
				return -1;
			}
			int hit = hits[r * COLS + c];
			if (hit == 0) {
				return -1;
			}
			double k = (hit - 1) / 128.0;
			int ki = (int) k;
			double z = depth(k);
			double wx = (x - 0.5) * z;
			double h = Art.mix(at(c, ki), at(c, ki + 1), k - ki);
			// Neigung aus den Nachbarn, an der Schrägstellung der Spalten berichtigt
			int s = 3;
			double gx = (at(c + s, ki) - at(c - s, ki)) / (2 * s * STEP * z);
			double dz = depth(ki + s) - depth(ki - s);
			double gz = (at(c, ki + s) - at(c, ki - s)) / dz - gx * (x - 0.5);
			double len = 1 / Math.sqrt(gx * gx + gz * gz + 1);
			double nx = -gx * len;
			double ny = len;
			double nz = -gz * len;

			double fine = Art.fbm(wx * 16, h * 16 + z * 5, 4, 41);
			double strata = Art.fbm(wx * 5, h * 38 + wx * 6, 3, 42);
			double far = Art.smooth(2.0, 9.0, z);
			// Schnee liegt, wo es flach genug ist; unten am Ufer kaum
			double snow = Art.smooth(0.42, 0.52, ny + 0.24 * (fine - 0.5) + 0.12 * Art.smooth(0.2, 1.8, h) - 0.16 * Art.smooth(0.35, 0.05, h));
			double moon = Math.max(0, -0.80 * nx + 0.26 * ny - 0.52 * nz + 0.25 * (fine - 0.5));
			double lit = Math.max(0, 0.42 * nx + 0.78 * ny - 0.12 * nz);
			out.set(0x0b1322).mix(0x2c3c52, strata * strata * 1.3);
			out.mul(0.45 + 0.9 * moon);
			double r0 = out.r;
			double g0 = out.g;
			double b0 = out.b;
			// Schnee: tiefblau im Schatten, fast weiß im Mondlicht
			out.set(0x14304e).mix(0x4f86ac, Art.smooth(0.10, 0.50, moon)).mix(0xe2f3ff, Art.smooth(0.46, 0.92, moon));
			out.set(Art.mix(r0, out.r, snow), Art.mix(g0, out.g, snow), Art.mix(b0, out.b, snow));
			// Luft: nach hinten bläulich und heller, über dem Wasser ein Hauch Nebel
			out.mix(0x15425c, 0.40 * far);
			out.mix(0x2f8a92, 0.50 * Math.exp(-Math.max(0, h) / 0.16) * Art.smooth(2.5, 7, z));
			// der rechte Hang tritt hinter Hütte und Licht zurück
			double shy = Art.smooth(0.62, 0.95, x);
			out.set(out.r * (0.88 - 0.50 * shy), out.g * (0.88 - 0.36 * shy), out.b * (0.88 - 0.18 * shy));
			// Uferstreifen dunkel und nass
			out.mul(0.35 + 0.65 * Art.smooth(0.0, 0.035, h));
			return Art.clamp01(lit * lit * lit * (0.10 + 0.66 * snow) * (1 - 0.35 * far));
		}
	}
}
