package dev.salamiclient.capes.art;

/**
 * Salami: ein angeschnittener Laib ragt quer über weinrotes Tuch – weißer Edelschimmel, Garn und
 * eine rot-goldene Banderole, davor schwebt die erste Scheibe. Das Licht wandert langsam über
 * Anschnitt und Gold, die Scheibe wiegt sich.
 */
final class SalamiCape extends CapeDesign {
	/** Mitte des Anschnitts, Richtung der Wurst (nach rechts oben), Radius, Stauchung der Schnittfläche. */
	private static final double CX = 0.40;
	private static final double CY = 0.80;
	private static final double UX = 0.6;
	private static final double UY = -0.8;
	private static final double R = 0.335;
	private static final double K = 0.84;
	/** Schwebende Scheibe. */
	private static final double SR = 0.235;
	private static final int DUST = 17;

	private static final int[] CLOTH = {0x5a121d, 0x34090f, 0x180509, 0x0b0204};
	private static final int[] LEAN = {0x6d0b16, 0x991620, 0xb7272a, 0xcb3f37};
	private static final int[] SKIN = {0x84473a, 0xa86a54, 0xc58f78};
	private static final int[] MOULD = {0xc9a892, 0xddc8b2, 0xeee0cc, 0xf9f2e6};
	private static final int GOLD = 0xe3b04b;

	private final Relief scene = new Relief(0, 0, 1, HEIGHT, SalamiCape::scene);
	private final Relief slice = new Relief(-0.25, -0.25, 0.25, 0.25, (b, x, y, px) -> {
		double r = Math.sqrt(x * x + y * y);
		cut(b, x, y, r, SR, 41, px);
		b.alpha = Art.cover(r - SR, px);
	});
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, SalamiCape::wing);
	private final Drift dust = new Drift(16, 77, 0.0016, 0.0042, 0.05, true);

	SalamiCape() {
		super("salami", 48, 83);
	}

	/** Lage der beiden Scheiben (je 6 Werte), dann 12–14 Licht, 15 Glanzstreifen, 16 seine Stärke, ab 17 der Goldstaub. */
	@Override
	protected double[] prepare(double t) {
		double[] d = dust.at(t);
		double[] p = new double[DUST + d.length];
		place(p, 0, 0.665, 1.235, t, 0);
		place(p, 6, 0.300, 1.375, t + 0.38, 2.2);
		double lx = -0.42 + 0.30 * Math.cos(Art.TAU * t);
		double ly = -0.55 + 0.16 * Math.sin(Art.TAU * t);
		double len = Math.sqrt(lx * lx + ly * ly + 0.6);
		p[12] = lx / len;
		p[13] = ly / len;
		p[14] = Math.sqrt(0.6) / len;
		p[15] = -0.35 + 2.3 * t;
		p[16] = Art.smooth(0, 0.12, t) * Art.smooth(1, 0.88, t);
		System.arraycopy(d, 0, p, DUST, d.length);
		return p;
	}

	/** Eine Scheibe wiegt sich um (x, y): Mitte, Drehung (cos, sin), Kippung, Höhe über dem Tuch. */
	private static void place(double[] p, int o, double x, double y, double t, double turn) {
		double s = Math.sin(Art.TAU * t);
		double c = Math.cos(Art.TAU * t);
		double spin = turn + 0.10 * Math.sin(Art.TAU * t + 0.8);
		p[o] = x + 0.006 * c;
		p[o + 1] = y + 0.016 * s;
		p[o + 2] = Math.cos(spin);
		p[o + 3] = Math.sin(spin);
		p[o + 4] = 0.88 + 0.045 * c;
		p[o + 5] = 0.5 - 0.5 * s;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		if (face == WING) {
			light(out, wing.at(x, y, px), pre, 0, 0, x * 0.8 + y * 0.6);
			return;
		}
		long v = scene.at(x, y, px);
		light(out, v, pre, 0, 0, x * 0.8 + y * 0.6);

		// Goldstaub steigt auf, hinter der Scheibe
		for (int o = DUST; o < pre.length; o += Drift.STRIDE) {
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = pre[o + 2];
			double q = (dx * dx + dy * dy) / (size * size);
			if (q < 30) {
				out.add(0xffd98a, (Art.cover((Math.sqrt(q) - 1) * size, px) * 0.8 + 0.35 * Math.exp(-q * 0.18)) * (0.55 + 0.45 * Math.sin(pre[o + 3])));
			}
		}
		slice(out, x, y, px, pre, 6, 0.80);
		slice(out, x, y, px, pre, 0, 1);
	}

	/** Eine schwebende Scheibe samt Schatten; {@code o} = ihre Werte in {@code pre}, {@code size} = Größe. */
	private void slice(Rgb out, double x, double y, double px, double[] pre, int o, double size) {
		double dx = (x - pre[o]) / size;
		double dy = (y - pre[o + 1]) / size;
		if (dx * dx + dy * dy > 0.13) {
			return;
		}
		double fine = px;
		px /= size;
		// gekippt um eine schräge Achse
		double a = dx * 0.86 + dy * 0.5;
		double b = (-dx * 0.5 + dy * 0.86);
		double k = pre[o + 4];
		double lift = pre[o + 5];
		double sx = a - 0.035 - 0.012 * lift;
		double sy = b / k - 0.055 - 0.02 * lift;
		out.mul(1 - 0.62 * Art.smooth(0.07 + 0.02 * lift, -0.06, Math.sqrt(sx * sx + sy * sy) - SR));
		double by = b / k;
		double low = (b - 0.020) / k;
		double edge = Math.sqrt(a * a + low * low) - SR;
		double top = Math.sqrt(a * a + by * by) - SR;
		double cover = Art.cover(edge, px);
		if (cover > 0 && top > -0.02) {
			// Schnittkante: Pelle, nach unten dunkler
			double round = 0.55 + 0.45 * Art.clamp01(0.5 - a / SR * 0.6);
			out.mix(0x5a231c, cover);
			out.mix(0xc9a98e, cover * round * Art.smooth(0.018, 0.0, top) * 0.75);
		}
		if (top > 0.004) {
			return;
		}
		double lx = a * pre[o + 2] - by * pre[o + 3];
		double ly = a * pre[o + 3] + by * pre[o + 2];
		long v = slice.soft(lx, ly, fine);
		double alpha = Relief.alpha(v);
		if (alpha <= 0) {
			return;
		}
		double r = out.r;
		double g = out.g;
		double bl = out.b;
		light(out, v, pre, -0.10, (k - 0.88) * 3 - 0.10, x * 0.8 + y * 0.6);
		out.mul(0.96);
		out.set(Art.mix(r, out.r, alpha), Art.mix(g, out.g, alpha), Art.mix(bl, out.b, alpha));
	}

	/** Relief beleuchten: wanderndes Hauptlicht oben links, warmes Gegenlicht rechts, ein Glanzstreifen je Schleife. */
	private static void light(Rgb out, long v, double[] pre, double tiltX, double tiltY, double along) {
		double nx = Relief.nx(v) + tiltX;
		double ny = Relief.ny(v) + tiltY;
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[12] + ny * pre[13] + nz * pre[14]);
		double back = Math.max(0, nx * 0.75 + ny * 0.25 - 0.25);
		double k = 0.26 + 0.86 * diffuse;
		out.set(Relief.red(v) * (k + 0.62 * back), Relief.green(v) * (k + 0.34 * back), Relief.blue(v) * (k + 0.24 * back));
		double gloss = Relief.gloss(v);
		if (gloss > 0) {
			// Halbvektor zwischen Licht und Blick (Blick = gerade drauf)
			double hz = pre[14] + 1;
			double len = Math.sqrt(pre[12] * pre[12] + pre[13] * pre[13] + hz * hz);
			double s = Math.max(0, (nx * pre[12] + ny * pre[13] + nz * hz) / len);
			s *= s;
			s *= s;
			s *= s;
			s *= s;
			double tight = s * s;
			double band = along - pre[15];
			double sweep = pre[16] * Math.exp(-band * band / 0.012);
			out.add(0xfff0d2, gloss * gloss * (0.30 * s * s + 0.55 * tight * tight) + gloss * sweep * 0.30);
		}
	}

	// ------------------------------------------------------------------ einmal gemalt

	private static void scene(Relief.Brush b, double x, double y, double px) {
		cloth(b, x, y, px);
		frame(b, x, y, px);
		double dx = x - CX;
		double dy = y - CY;
		// v = quer zur Wurst, a = längs
		double v = -dx * UY + dy * UX;
		double a = dx * UX + dy * UY;
		// Schatten auf dem Tuch
		double sv = v - 0.075;
		double sa = a + 0.03;
		b.color.mul(1 - 0.72 * Art.smooth(0.13, -0.08, logDistance(sv, sa)));
		b.color.mul(1 - 0.5 * Art.smooth(0.03, -0.01, logDistance(v - 0.012, a + 0.008)));

		double w = Math.sqrt(Math.max(0, 1 - v * v / (R * R)));
		double s = a - K * R * w;
		double body = Art.cover(Math.abs(v) - R, px) * (a > 0 ? 1 : 0);
		if (body > 0) {
			casing(b, v, s, w, body, px);
		}
		double fy = a / K;
		double r = Math.sqrt(v * v + fy * fy);
		double cover = Art.cover((r - R) * K, px);
		if (cover > 0) {
			double keepR = b.color.r;
			double keepG = b.color.g;
			double keepB = b.color.b;
			double gloss = b.gloss;
			double nx = b.nx;
			double ny = b.ny;
			double h = b.h;
			cut(b, v, fy, r, R, 7, px);
			b.color.set(Art.mix(keepR, b.color.r, cover), Art.mix(keepG, b.color.g, cover), Art.mix(keepB, b.color.b, cover));
			b.gloss = Art.mix(gloss, b.gloss, cover);
			b.nx = Art.mix(nx, b.nx - 0.05, cover);
			b.ny = Art.mix(ny, b.ny, cover);
			b.h = Art.mix(h, b.h, cover);
		}
	}

	private static double logDistance(double v, double a) {
		return a > 0 ? Math.abs(v) - R : (Math.sqrt(v * v + a * a / (K * K)) - R) * K;
	}

	/** Tuch: Weinrot mit Lichthof, darin ein feines Garnnetz. */
	private static void cloth(Relief.Brush b, double x, double y, double px) {
		double gx = x - 0.30;
		double gy = (y - 0.50) * 0.8;
		b.color.ramp(CLOTH, Math.sqrt(gx * gx + gy * gy) / 0.95);
		// Gewebe
		double weave = Math.sin(x * 900) * Math.sin(y * 900);
		b.color.mul(1 + 0.05 * weave * Art.smooth(0.004, 0.0016, px));
		// Netz: zwei Scharen schräger Fäden, an den Kreuzungen ein Knoten
		double p = (x + y * 0.75) * 6;
		double q = (x - y * 0.75) * 6;
		double dp = Math.abs(p - Math.rint(p)) / 6 * 0.8;
		double dq = Math.abs(q - Math.rint(q)) / 6 * 0.8;
		double thread = Math.min(dp, dq);
		double line = Art.cover(thread - 0.0016, px);
		b.color.mul(1 - 0.25 * Art.smooth(0.012, 0, thread));
		b.lay(line * 0.42, 0xa8552f, 0.55, 0, 0, 0);
		double knot = Math.sqrt(dp * dp + dq * dq) - 0.0058;
		b.lay(Art.cover(knot, px) * 0.85, 0xc98a3c, 0.9, 0, 0, 0);
		b.h += 0.003 * Art.smooth(0.004, 0, thread);
	}

	/** Goldrahmen, liegt hinter der Wurst. */
	private static void frame(Relief.Brush b, double x, double y, double px) {
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.color.mul(0.62 + 0.38 * Art.smooth(0, 0.14, edge));
		if (edge < 0.036) {
			b.color.mix(0x240609, Art.cover(edge - 0.034, px) * 0.75);
		}
		double frame = Math.abs(edge - 0.040);
		b.lay(Art.cover(frame - 0.0055, px), 0xc78f36, 1, 0, 0, 0.0055 - frame);
		b.lay(Art.cover(Math.abs(edge - 0.056) - 0.0013, px) * 0.8, 0xb07a30, 0.9, 0, 0, 0);
	}

	/** Pelle mit Edelschimmel, Garn und Banderole. {@code v} quer, {@code s} längs auf der Oberfläche, {@code w} = zum Betrachter. */
	private static void casing(Relief.Brush b, double v, double s, double w, double cover, double px) {
		double around = Math.asin(Math.max(-1, Math.min(1, v / R)));
		double arc = around * R;
		double step = 0.165;
		double ring = (s + 0.045) / step;
		double toRing = (ring - Math.rint(ring)) * step;
		// zwischen den Garnringen wölbt sich die Wurst
		double bulge = -0.30 * Math.sin(Art.TAU * ring) * Math.exp(-toRing * toRing / 0.003);
		double nu = 0.52 * w + bulge;
		double nv = v / R * 0.97;
		double nx = -UY * nv + UX * nu;
		double ny = UX * nv + UY * nu;

		double patch = Art.fbm(s * 9 + 3, arc * 9, 4, 21);
		double fine = Art.fbm(s * 70, arc * 70, 3, 22);
		double wrinkle = Math.abs(Art.fbm(s * 13 + 0.8 * patch, arc * 44, 2, 23) - 0.5) * 2;
		Rgb c = b.color;
		double r = c.r;
		double g = c.g;
		double bl = c.b;
		// rotbraune Pelle, darauf pudriger Schimmel – in Falten weniger, an den Kanten körnig
		c.ramp(SKIN, 0.15 + 0.8 * fine);
		double powder = patch * 1.5 + (fine - 0.5) * 0.9 - 0.36 * Art.smooth(0.18, 0.0, wrinkle);
		c.mixRamp(MOULD, (powder - 0.35) * 1.5, 0.94 * Art.smooth(0.26, 0.66, powder));
		double h = 0.0014 * Art.smooth(0, 0.25, wrinkle) + 0.0010 * fine;
		double gloss = 0.10;

		// Banderole
		double band = Math.abs(s - 0.375) - 0.105;
		if (band < 0.03) {
			c.mul(1 - 0.45 * Art.smooth(0.022, 0.0, band));
			double on = Art.cover(band, px);
			if (on > 0) {
				double keepR = c.r;
				double keepG = c.g;
				double keepB = c.b;
				c.set(0x9b1220).mix(0x6f0a16, Art.smooth(0.4, 0.6, Art.fract((s + arc) * 40)) * 0.35);
				double bandGloss = 0.45;
				double inner = -band;
				double lineA = Math.abs(inner - 0.012) - 0.0065;
				double lineB = Math.abs(inner - 0.027) - 0.0016;
				double gold = Math.max(Art.cover(lineA, px), Art.cover(lineB, px));
				// Rauten mit Scheibchen dazwischen
				double unit = 0.15;
				double ga = arc / unit + 0.5;
				double ax = (ga - Math.floor(ga) - 0.5) * unit;
				double sy = s - 0.375;
				double lozenge = (Math.abs(ax) / 0.062 + Math.abs(sy) / 0.062 - 1) * 0.044;
				gold = Math.max(gold, Art.cover(Math.abs(lozenge) - 0.0028, px));
				double disc = Math.sqrt(ax * ax + sy * sy);
				gold = Math.max(gold, Art.cover(Math.abs(disc - 0.026) - 0.0022, px));
				gold = Math.max(gold, Art.cover(dots(ax, sy), px));
				double bx = Math.abs(ax) - unit / 2;
				double bead = Math.min(Math.sqrt(bx * bx + (Math.abs(sy) - 0.040) * (Math.abs(sy) - 0.040)) - 0.006, Math.sqrt(bx * bx + sy * sy) - 0.0085);
				gold = Math.max(gold, Art.cover(bead, px));
				c.mix(GOLD, gold);
				bandGloss = Art.mix(bandGloss, 1, gold);
				c.set(Art.mix(keepR, c.r, on), Art.mix(keepG, c.g, on), Art.mix(keepB, c.b, on));
				h = Art.mix(h, 0.006 + 0.0016 * gold, on);
				gloss = Art.mix(gloss, bandGloss, on);
				nu = 0.52 * w;
				nx = Art.mix(nx, -UY * nv + UX * nu, on);
				ny = Art.mix(ny, UX * nv + UY * nu, on);
			}
		}
		// Garn: Ringe und zwei Längsfäden, unter der Banderole hindurch
		double hidden = Art.cover(-band, px);
		double wave = 0.02 * Math.sin(Art.TAU * ring * 0.5);
		double longA = Math.abs(arc - 0.13 - wave) * (0.35 + 0.65 * w);
		double longB = Math.abs(arc + 0.17 + wave) * (0.35 + 0.65 * w);
		double cordD = Math.min(Math.abs(toRing), Math.min(longA, longB));
		boolean along = Math.abs(toRing) > Math.min(longA, longB);
		double cord = Art.cover(cordD - 0.0085, px) * hidden;
		c.mul(1 - 0.5 * Art.smooth(0.026, 0.004, cordD) * hidden * (1 - cord));
		if (cord > 0) {
			double run = along ? s : arc;
			double across = along ? (longA < longB ? arc - 0.13 - wave : arc + 0.17 + wave) : toRing;
			double twist = 0.5 + 0.5 * Math.sin(run * 520 + across * 420);
			c.mix(0xd9b77a, cord);
			c.mul(1 - cord * 0.42 * (1 - twist));
			h = Art.mix(h, 0.006 + Math.sqrt(Math.max(0, 0.0085 * 0.0085 - cordD * cordD)) + 0.0012 * twist, cord);
			gloss = Art.mix(gloss, 0.35, cord);
		}
		// Rand der Rundung und die Kante am Anschnitt liegen im Schatten
		c.mul(0.45 + 0.55 * Art.smooth(0.0, 0.5, w));
		c.mul(0.7 + 0.3 * Art.smooth(0, 0.05, s));
		c.set(Art.mix(r, c.r, cover), Art.mix(g, c.g, cover), Art.mix(bl, c.b, cover));
		b.surface(cover, gloss, nx, ny, h);
	}

	/** Fünf kleine Fettpunkte im Medaillon der Banderole. */
	private static double dots(double x, double y) {
		double best = 1;
		for (int i = 0; i < 5; i++) {
			double an = i * Art.TAU / 5 + 0.3;
			double dx = x - 0.013 * Math.cos(an);
			double dy = y - 0.013 * Math.sin(an);
			best = Math.min(best, Math.sqrt(dx * dx + dy * dy) - 0.0042);
		}
		return best;
	}

	/**
	 * Schnittfläche einer Salami um (0, 0): Mosaik aus magerem Fleisch und Fettstücken, dazu Pfeffer
	 * und die Pelle am Rand. {@code r} = Abstand zur Mitte, {@code radius} = Größe.
	 */
	static void cut(Relief.Brush b, double x, double y, double r, double radius, int seed, double px) {
		double wx = x + 0.014 * (Art.noise(x * 30, y * 30, seed) - 0.5) + 0.006 * (Art.noise(x * 90, y * 90, seed + 1) - 0.5);
		double wy = y + 0.014 * (Art.noise(x * 30 + 40, y * 30, seed + 2) - 0.5) + 0.006 * (Art.noise(x * 90 + 40, y * 90, seed + 3) - 0.5);
		Rgb c = b.color;
		// mageres Fleisch: grobe Körnung
		double grain = Art.fbm(x * 45, y * 45, 3, seed + 4);
		double tone = Art.fbm(x * 9, y * 9, 2, seed + 5);
		c.ramp(LEAN, 0.05 + 0.55 * tone + 0.45 * grain);
		double h = 0.0022 * grain;
		double gloss = 0.42 + 0.2 * grain;
		double fat = 0;
		double inside = radius * 0.955 - r;
		for (int size = 0; size < 2; size++) {
			double cells = size == 0 ? 15 : 34;
			double gx = wx * cells + 50;
			double gy = wy * cells + 50;
			int ix = (int) Math.floor(gx);
			int iy = (int) Math.floor(gy);
			double d1 = 9;
			double d2 = 9;
			double pick = 0;
			double off = 0;
			for (int oy = -1; oy <= 1; oy++) {
				for (int ox = -1; ox <= 1; ox++) {
					int kx = ix + ox;
					int ky = iy + oy;
					double fx = kx + 0.12 + 0.76 * Art.rnd(kx, ky, seed + 10 + size) - gx;
					double fy = ky + 0.12 + 0.76 * Art.rnd(kx, ky, seed + 12 + size) - gy;
					double d = Math.sqrt(fx * fx + fy * fy);
					if (d < d1) {
						d2 = d1;
						d1 = d;
						pick = Art.rnd(kx, ky, seed + 14 + size);
						off = Art.rnd(kx, ky, seed + 16 + size);
					} else if (d < d2) {
						d2 = d;
					}
				}
			}
			double chance = size == 0 ? 0.40 : 0.30;
			double toEdge = (d2 - d1) * 0.5;
			if (pick < chance) {
				// Fettstück: Zelle, rundum etwas kleiner und mit runden Ecken
				double tight = 0.06 + 0.10 * off - toEdge;
				double wide = d1 - (0.30 + 0.24 * off);
				double q = Art.clamp01(0.5 + (tight - wide) / 0.24);
				double shape = (Art.mix(wide, tight, q) + 0.12 * q * (1 - q)) / cells;
				double on = Art.cover(shape, px) * (size == 0 ? 1 : 0.9) * Art.smooth(-0.002, 0.006, inside);
				double soft = Art.smooth(0.004, -0.010, shape);
				c.mix(0x6d0c14, Art.smooth(0.0045, 0.0, shape) * (1 - on) * 0.45);
				double keepR = c.r;
				double keepG = c.g;
				double keepB = c.b;
				c.set(0xe8a994).mix(0xfbe6d2, soft).mul(0.90 + 0.10 * grain);
				c.set(Art.mix(keepR, c.r, on), Art.mix(keepG, c.g, on), Art.mix(keepB, c.b, on));
				h = Art.mix(h, 0.003 + 0.0035 * soft, on);
				gloss = Art.mix(gloss, 0.75, on);
				fat = Math.max(fat, on);
			} else if (size == 0) {
				// Fugen zwischen den Fleischstücken
				c.mul(1 - 0.22 * Art.smooth(0.10, 0.0, toEdge));
				c.mul(0.90 + 0.22 * off);
			}
		}
		// Pfefferkörner
		double gx = x * 8 + 20;
		double gy = y * 8 + 20;
		int ix = (int) Math.floor(gx);
		int iy = (int) Math.floor(gy);
		if (Art.rnd(ix, iy, seed + 30) < 0.30) {
			double fx = gx - ix - 0.3 - 0.4 * Art.rnd(ix, iy, seed + 31);
			double fy = gy - iy - 0.3 - 0.4 * Art.rnd(ix, iy, seed + 32);
			double corn = (Math.sqrt(fx * fx + fy * fy) - 0.075 - 0.05 * Art.rnd(ix, iy, seed + 33) + 0.03 * (grain - 0.5)) / 8;
			if (corn < 0.01 && inside > 0.012) {
				c.mul(1 - 0.4 * Art.smooth(0.006, 0, corn));
				double on = Art.cover(corn, px);
				c.mix(0x1d1310, on);
				c.mix(0x8a7159, on * Art.smooth(-0.004, -0.009, corn) * 0.7);
				h = Art.mix(h, 0.004 + 0.4 * Math.max(0, -corn), on);
				gloss = Art.mix(gloss, 0.6, on);
			}
		}
		// zum Rand hin trockener und dunkler, dann die Pelle
		c.mul(0.60 + 0.40 * Art.smooth(0, radius * 0.16, inside));
		double skin = Art.cover(inside, px);
		c.mix(0x4a130f, Art.cover(inside - 0.0035, px));
		c.mix(0xdcc6ac, skin);
		c.mul(1 - skin * 0.45 * Art.smooth(radius * 0.03, radius * 0.045, r - radius * 0.955));
		gloss = Art.mix(gloss, 0.25, skin);
		h = Art.mix(h, 0.006, skin);
		b.gloss = gloss;
		b.nx = -0.06;
		b.ny = -0.04;
		b.h = h;
	}

	/** Futter: ruhiges Weinrot mit Garnnetz. */
	private static void lining(Rgb out, double x, double y, double px) {
		out.set(0x7a1c28).mix(0x3d0b13, y / HEIGHT);
		double p = (x + y * 0.75) * 6;
		double q = (x - y * 0.75) * 6;
		double dp = Math.abs(p - Math.rint(p)) / 6 * 0.8;
		double dq = Math.abs(q - Math.rint(q)) / 6 * 0.8;
		out.mix(0xc07a3e, Art.cover(Math.min(dp, dq) - 0.0022, px) * 0.6);
		out.mix(0xe3b04b, Art.cover(Math.sqrt(dp * dp + dq * dq) - 0.0085, px) * 0.9);
	}

	/** Flügel: dasselbe Tuch, darauf eine große Scheibe im Goldring. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		cloth(b, 0.5 + (x - 0.4) * 0.5, 0.35 + y * 0.45, px);
		b.color.mul(1.25);
		double dx = x - 0.47;
		double dy = (y - 0.98) * 1.25; // der Flügel zeigt y gestaucht
		double r = Math.sqrt(dx * dx + dy * dy);
		b.color.mul(1 - 0.6 * Art.smooth(0.12, -0.02, Math.sqrt((dx - 0.02) * (dx - 0.02) + (dy - 0.03) * (dy - 0.03)) - 0.36));
		double ring = Math.abs(r - 0.375);
		b.lay(Art.cover(ring - 0.010, px), 0xc78f36, 1, 0, 0, 0.010 - ring);
		b.lay(Art.cover(Math.abs(r - 0.405) - 0.0025, px) * 0.8, 0xb07a30, 0.9, 0, 0, 0);
		if (r < 0.345) {
			double keep = Art.cover(r - 0.34, px);
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			cut(b, dx, dy, r, 0.34, 63, px);
			b.color.set(Art.mix(kr, b.color.r, keep), Art.mix(kg, b.color.g, keep), Art.mix(kb, b.color.b, keep));
		}
	}
}
