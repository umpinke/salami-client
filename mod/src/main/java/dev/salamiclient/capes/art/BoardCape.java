package dev.salamiclient.capes.art;

/**
 * Brotzeitbrett: ein Holzbrett auf blau-weißem Rautentuch, darauf eine große Breze, aufgefächerte
 * Salami und Radieschen. Durch die Kastanie fällt Sonne – die Blattschatten wiegen sich langsam
 * übers Brett, das Salz blitzt auf.
 */
final class BoardCape extends CapeDesign {
	private static final int[] WOOD = {0x7d4a22, 0xa9692f, 0xcb8d49, 0xe2b06c};
	private static final int[] LYE = {0x4d1a07, 0x8a3a10, 0xb9621f, 0xd98d3c};
	private static final int GOLD = 0xe3b659;

	/** Mitte und halbe Breite der Breze. */
	private static final double BX = 0.5;
	private static final double BY = 0.785;
	private static final double BS = 0.315;
	/**
	 * Die rechte Hälfte des Teigstrangs vom Bauch bis zum Ende, je Punkt x, y, Dicke, Höhe (Breze
	 * von −1 bis 1); die linke ist gespiegelt, wo sich die Arme kreuzen liegt einmal der eine und
	 * einmal der andere oben.
	 */
	private static final double[] ROPE = {
		0.00, 0.72, 0.205, 0.00,
		0.36, 0.67, 0.200, 0.00,
		0.72, 0.44, 0.180, 0.00,
		0.90, 0.06, 0.155, 0.00,
		0.82, -0.36, 0.135, 0.00,
		0.54, -0.60, 0.120, 0.00,
		0.24, -0.52, 0.108, 0.02,
		0.02, -0.27, 0.098, 0.10,
		-0.10, -0.08, 0.095, 0.04,
		0.03, 0.13, 0.092, -0.02,
		0.22, 0.33, 0.090, 0.05,
		0.42, 0.53, 0.090, 0.20,
		0.52, 0.66, 0.080, 0.22,
	};
	/** Die Schatten sind weich: ein grobes Bild davon reicht für jede Auflösung. */
	private static final double BLUR = 0.005;
	private static final int FINE = 8;
	private static final double[] STRAND = strand();

	private final Relief scene = new Relief(0, 0, 1, HEIGHT, BoardCape::scene);
	/** Blattschatten: zwei Zweige, die sich verschieden wiegen (Rot und Grün). */
	private final Relief leaves = new Relief(-0.3, -0.2, 1.2, 1.8, BoardCape::leaves);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, BoardCape::wing);

	BoardCape() {
		super("board", 48, 83);
	}

	/** 0–2 Licht, 3–6 Drehung der beiden Zweige (cos, sin), 7 Zeit. */
	@Override
	protected double[] prepare(double t) {
		double lx = -0.45 + 0.12 * Math.cos(Art.TAU * t);
		double ly = -0.50 + 0.12 * Math.sin(Art.TAU * t);
		double len = Math.sqrt(lx * lx + ly * ly + 0.6);
		double a = 0.045 * Math.sin(Art.TAU * t) + 0.012 * Math.sin(Art.TAU * 2 * t + 1);
		double b = 0.060 * Math.sin(Art.TAU * t + 1.9) + 0.015 * Math.sin(Art.TAU * 3 * t);
		return new double[] {lx / len, ly / len, Math.sqrt(0.6) / len, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), t};
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		long v = face == WING ? wing.at(x, y, px) : scene.at(x, y, px);
		// Zweige drehen sich um einen Punkt rechts oben außerhalb
		double dx = x - 1.15;
		double dy = y + 0.15;
		double shadeA = Relief.red(leaves.soft(1.15 + dx * pre[3] - dy * pre[4], -0.15 + dy * pre[3] + dx * pre[4], BLUR));
		double shadeB = Relief.green(leaves.soft(1.15 + dx * pre[5] - dy * pre[6], -0.15 + dy * pre[5] + dx * pre[6], BLUR));
		double sun = (1 - 0.80 * shadeA) * (1 - 0.62 * shadeB);
		if (face == WING) {
			sun = 0.35 + 0.65 * sun;
		}
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[0] + ny * pre[1] + nz * pre[2]);
		// im Schatten bleibt kühles Himmelslicht, in der Sonne warmes
		double direct = diffuse * sun;
		out.set(Relief.red(v) * (0.34 + 0.96 * direct), Relief.green(v) * (0.37 + 0.86 * direct), Relief.blue(v) * (0.46 + 0.66 * direct));
		double gloss = Relief.gloss(v);
		if (gloss > 0) {
			double hz = pre[2] + 1;
			double len = Math.sqrt(pre[0] * pre[0] + pre[1] * pre[1] + hz * hz);
			double s = Math.max(0, (nx * pre[0] + ny * pre[1] + nz * hz) / len);
			s *= s;
			s *= s;
			s *= s;
			s *= s;
			double tight = s * s;
			tight *= tight;
			out.add(0xfff4dc, gloss * gloss * (0.14 * s + 0.60 * tight) * (0.25 + 0.75 * sun));
		}
		double spark = Relief.extra(v);
		if (spark > 0.02) {
			// Salz blitzt reihum auf
			double wave = 0.5 + 0.5 * Math.cos(Art.TAU * (pre[7] - spark));
			wave *= wave;
			wave *= wave;
			out.add(0xffffff, wave * wave * 0.8 * sun);
		}
	}

	// ------------------------------------------------------------------ einmal gemalt

	private static void scene(Relief.Brush b, double x, double y, double px) {
		cloth(b, x, y, px);
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.color.mul(0.66 + 0.34 * Art.smooth(0, 0.14, edge));
		double frame = Math.abs(edge - 0.040);
		b.lay(Art.cover(frame - 0.0055, px), 0xc99a48, 1, 0, 0, 0.0055 - frame);
		b.lay(Art.cover(Math.abs(edge - 0.056) - 0.0013, px) * 0.8, 0xa98242, 0.9, 0, 0, 0);

		b.color.mul(1 - 0.62 * Art.smooth(0.055, -0.05, board(x - 0.022, y - 0.036)));
		board(b, x, y, px);
		if (y > 0.98 && y < 1.50) {
			slices(b, x, y, px);
		}
		radish(b, x, y, 0.735, 1.085, 0.062, 81, px);
		radish(b, x, y, 0.795, 1.140, 0.055, 82, px);
		pretzel(b, x, y, px);
	}

	/** Leinentuch mit bayerischen Rauten. */
	private static void cloth(Relief.Brush b, double x, double y, double px) {
		double p = x / 0.20 + y / 0.32;
		double q = x / 0.20 - y / 0.32;
		double dp = (Art.fract(p) - 0.5) * 0.17;
		double dq = (Art.fract(q) - 0.5) * 0.17;
		double seam = Math.min(0.085 - Math.abs(dp), 0.085 - Math.abs(dq));
		boolean light = ((int) Math.floor(p) + (int) Math.floor(q) & 1) == 0;
		b.color.set(light ? 0xa9bfd5 : 0x184f90);
		b.color.mix(0x7396bb, 0.5 * Art.cover(seam, px));
		double fine = Art.smooth(0.004, 0.0016, px);
		b.color.mul(1 + 0.09 * fine * Math.sin(x * 760) * Math.sin(y * 760));
		b.color.mul(0.92 + 0.16 * Art.fbm(x * 3, y * 3, 2, 5));
		b.h = 0.012 * Art.fbm(x * 3.2 + 4, y * 2.4, 2, 6);
	}

	/** Abstand zum Rand des Bretts mit Griff (negativ = drauf). */
	private static double board(double x, double y) {
		double body = box(x - 0.5, y - 0.955, 0.375, 0.535, 0.085);
		double grip = box(x - 0.5, y - 0.28, 0.085, 0.20, 0.08);
		double k = 0.09;
		double h = Art.clamp01(0.5 + (grip - body) / (2 * k));
		double d = Art.mix(grip, body, h) - k * h * (1 - h);
		double hole = 0.034 - Math.sqrt((x - 0.5) * (x - 0.5) + (y - 0.165) * (y - 0.165));
		return Math.max(d, hole);
	}

	private static double box(double x, double y, double w, double h, double r) {
		double qx = Math.abs(x) - w + r;
		double qy = Math.abs(y) - h + r;
		double ox = Math.max(qx, 0);
		double oy = Math.max(qy, 0);
		return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
	}

	private static void board(Relief.Brush b, double x, double y, double px) {
		double d = board(x, y);
		double on = Art.cover(d, px);
		if (on <= 0) {
			return;
		}
		Rgb c = b.color;
		double kr = c.r;
		double kg = c.g;
		double kb = c.b;
		// drei verleimte Bohlen, jede mit eigener Maserung
		int plank = x < 0.335 ? 0 : x < 0.665 ? 1 : 2;
		double joint = Math.min(Math.abs(x - 0.335), Math.abs(x - 0.665));
		double bend = 0.035 * Math.sin(y * 3.1 + plank * 2) + 0.05 * (Art.fbm(x * 3 + plank * 7, y * 1.3, 2, 51 + plank) - 0.5);
		double lane = (x + bend) * 34 + plank * 11.3;
		double ring = Art.noise(lane, y * 0.9, 54 + plank);
		double pore = Art.noise((x + bend) * 260, y * 9, 57);
		double tone = 0.36 + 0.10 * (plank == 1 ? 1 : plank == 2 ? 0.3 : 0);
		c.ramp(WOOD, tone + 0.55 * (ring - 0.5) + 0.32 * (Art.fbm(x * 22, y * 2.2, 2, 58) - 0.5) + 0.2);
		c.mul(1 - 0.24 * Art.smooth(0.70, 0.86, pore));
		c.mul(1 - 0.35 * Art.smooth(0.004, 0.0, joint));
		// ein Ast
		double kx = (x - 0.79) * 1.7;
		double ky = y - 0.60;
		double knot = Math.sqrt(kx * kx + ky * ky);
		c.mix(0x5e3214, Art.smooth(0.040, 0.012, knot) * 0.55);
		c.mul(1 - 0.18 * Math.max(0, Math.sin(knot * 420)) * Art.smooth(0.075, 0.03, knot));
		double h = 0.0016 * ring - 0.0014 * Art.smooth(0.70, 0.86, pore) - 0.002 * Art.smooth(0.004, 0, joint);
		// Saftrille
		double body = box(x - 0.5, y - 0.955, 0.375, 0.535, 0.085);
		double groove = Math.abs(body + 0.047) - 0.0095;
		double in = Art.smooth(0.0035, -0.0035, groove);
		c.mul(1 - 0.30 * in);
		h -= 0.010 * in;
		// Schnittspuren
		for (int i = 0; i < 7; i++) {
			double ax = 0.24 + 0.5 * Art.rnd(i, 1, 61);
			double ay = 0.52 + 0.88 * Art.rnd(i, 2, 61);
			double an = 0.5 + 0.7 * Art.rnd(i, 3, 61);
			double l = 0.05 + 0.07 * Art.rnd(i, 4, 61);
			double scratch = Art.segment(x, y, ax, ay, ax + l * Math.cos(an), ay - l * Math.sin(an));
			c.mix(0x6b3d1a, Art.cover(scratch - 0.0009, px) * 0.55);
		}
		// eingebranntes Zeichen im Griff: die Salamischeibe
		double sx = x - 0.5;
		double sy = y - 0.335;
		double mark = Math.sqrt(sx * sx + sy * sy);
		double burn = Math.max(Art.cover(Math.abs(mark - 0.040) - 0.0035, px), Art.cover(Math.abs(mark - 0.0315) - 0.0012, px));
		for (int i = 0; i < 6; i++) {
			double an = i * Art.TAU / 5 + 0.4;
			double rr = i == 5 ? 0 : 0.018;
			double ex = sx - rr * Math.cos(an);
			double ey = sy - rr * Math.sin(an);
			burn = Math.max(burn, Art.cover(Math.sqrt(ex * ex + ey * ey) - 0.0050, px));
		}
		c.mix(0x3a1a0a, burn * 0.85);
		h -= 0.002 * burn;
		// gerundete Kante
		double bevel = Art.smooth(-0.020, 0, d);
		c.mul(1 - 0.22 * bevel);
		h -= 0.012 * bevel * bevel;
		c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
		b.surface(on, 0.30, 0, 0, 0.03 + h);
	}

	/** Vier Salamischeiben, aufgefächert. */
	private static void slices(Relief.Brush b, double x, double y, double px) {
		for (int i = 0; i < 4; i++) {
			double cx = 0.270 + i * 0.145;
			double cy = 1.300 - 0.055 * Math.sin((i + 0.3) / 3.6 * Math.PI);
			double size = 0.138;
			double dx = x - cx;
			double dy = y - cy;
			double r = Math.sqrt(dx * dx + dy * dy);
			if (r > size * 1.5) {
				continue;
			}
			double sx = dx - 0.008;
			double sy = dy - 0.016;
			b.color.mul(1 - 0.58 * Art.smooth(0.026, -0.008, Math.sqrt(sx * sx + sy * sy) - size));
			double on = Art.cover(r - size, px);
			if (on <= 0) {
				continue;
			}
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			double gloss = b.gloss;
			double h = b.h;
			double c = Math.cos(i * 1.7);
			double s = Math.sin(i * 1.7);
			SalamiCape.cut(b, (dx * c - dy * s) * 1.6, (dx * s + dy * c) * 1.6, r * 1.6, size * 1.6, 200 + i * 40, px * 1.6);
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
			b.gloss = Art.mix(gloss, b.gloss, on);
			b.h = Art.mix(h, 0.04 + b.h * 0.7, on);
			// liegt leicht gekippt auf der nächsten
			b.nx = -0.10 * on;
			b.ny = -0.04 * on;
		}
	}

	/** Radieschenscheibe: weiß, pinker Rand, feine Strahlen. */
	private static void radish(Relief.Brush b, double x, double y, double cx, double cy, double size, int seed, double px) {
		double dx = x - cx;
		double dy = y - cy;
		double r = Math.sqrt(dx * dx + dy * dy);
		if (r > size * 1.7) {
			return;
		}
		double an = Math.atan2(dy, dx);
		double edge = size * (1 + 0.025 * Math.sin(an * 2 + seed) + 0.015 * Math.sin(an * 5 + seed));
		double sx = dx - 0.006;
		double sy = dy - 0.012;
		b.color.mul(1 - 0.5 * Art.smooth(0.018, -0.006, Math.sqrt(sx * sx + sy * sy) - edge));
		double on = Art.cover(r - edge, px);
		if (on <= 0) {
			return;
		}
		double q = r / edge;
		Rgb c = b.color;
		double kr = c.r;
		double kg = c.g;
		double kb = c.b;
		double ray = Art.noise(an * 22 / Art.TAU * 2 + 60, q * 2.5, seed);
		c.set(0xf7f6ee).mix(0xb9cdb4, 0.9 * Art.smooth(0.40, 0.70, ray) * Art.smooth(0.10, 0.35, q));
		c.mix(0xffffff, Art.smooth(0.22, 0.10, q) * 0.6);
		c.mix(0xf3a6bd, Art.smooth(0.78, 0.90, q) * 0.65);
		c.mix(0xc8184a, Art.cover((0.905 - q) * edge, px));
		c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
		b.surface(on, 0.65, -0.05, -0.05, b.h + 0.004 + 0.0012 * ray - 0.004 * Art.smooth(0.93, 1, q));
	}

	/** Der Teigstrang als Linienzug (Catmull-Rom durch {@link #ROPE}): x, y, Dicke, Höhe je Punkt. */
	private static double[] strand() {
		int n = ROPE.length / 4;
		double[] out = new double[((n - 1) * FINE + 1) * 4];
		int o = 0;
		for (int i = 0; i < n - 1; i++) {
			for (int f = 0; f < FINE; f++) {
				o = point(out, o, i, f / (double) FINE, n);
			}
		}
		point(out, o, n - 2, 1, n);
		return out;
	}

	private static int point(double[] out, int o, int i, double f, int n) {
		for (int k = 0; k < 4; k++) {
			double p1 = ROPE[i * 4 + k];
			double p2 = ROPE[(i + 1) * 4 + k];
			// vor dem Bauch geht es gespiegelt weiter
			double p0 = i > 0 ? ROPE[(i - 1) * 4 + k] : k == 0 ? -ROPE[4] : ROPE[4 + k];
			double p3 = i + 2 < n ? ROPE[(i + 2) * 4 + k] : 2 * p2 - p1;
			out[o++] = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
		}
		return o;
	}

	private static void pretzel(Relief.Brush b, double x, double y, double px) {
		double qx = (x - BX) / BS;
		double qy = (y - BY) / BS;
		if (Math.abs(qx) > 1.35 || Math.abs(qy) > 1.25) {
			return;
		}
		double best = -1;
		double near = 9;
		double shadow = 9;
		double nx = 0;
		double ny = 0;
		double lane = 0;
		double along = 0;
		double thick = 1;
		int which = 0;
		int points = STRAND.length / 4;
		for (int side = 0; side < 2; side++) {
			double mx = side == 0 ? qx : -qx;
			double sx = (side == 0 ? qx - 0.05 : -(qx - 0.05));
			double sy = qy - 0.10;
			for (int i = 0; i + 1 < points; i++) {
				int o = i * 4;
				double ax = STRAND[o];
				double ay = STRAND[o + 1];
				double ex = STRAND[o + 4] - ax;
				double ey = STRAND[o + 5] - ay;
				double ll = ex * ex + ey * ey;
				if ((mx - ax) * (mx - ax) + (qy - ay) * (qy - ay) > 0.36) {
					continue; // zu weit weg für Strang und Schatten
				}
				double f = Art.clamp01(((mx - ax) * ex + (qy - ay) * ey) / ll);
				double dx = mx - ax - ex * f;
				double dy = qy - ay - ey * f;
				double d = Math.sqrt(dx * dx + dy * dy);
				double r = Art.mix(STRAND[o + 2], STRAND[o + 6], f);
				near = Math.min(near, d - r);
				double g = Art.clamp01(((sx - ax) * ex + (sy - ay) * ey) / ll);
				double gx = sx - ax - ex * g;
				double gy = sy - ay - ey * g;
				shadow = Math.min(shadow, Math.sqrt(gx * gx + gy * gy) - Art.mix(STRAND[o + 2], STRAND[o + 6], g));
				if (d >= r) {
					continue;
				}
				double z = Art.mix(STRAND[o + 3], STRAND[o + 7], f);
				// an der ersten Kreuzung liegt der rechte Arm oben, an der zweiten der linke
				if (side == 1) {
					double u = (i + f) / FINE;
					z += 0.09 * (Art.smooth(7.4, 8.2, u) * Art.smooth(10.5, 9.7, u) - Art.smooth(5.5, 6.5, u) * Art.smooth(8.2, 7.4, u));
				}
				double top = z + Math.sqrt(r * r - d * d);
				if (top > best) {
					best = top;
					nx = (side == 0 ? dx : -dx) / r;
					ny = dy / r;
					lane = (dx * ey - dy * ex) / Math.sqrt(ll) / r;
					along = (i + f) / FINE;
					thick = r;
					which = side;
				}
			}
		}
		b.color.mul(1 - 0.60 * Art.smooth(0.10, -0.08, shadow));
		double on = Art.cover(near * BS, px);
		if (on <= 0) {
			return;
		}
		Rgb c = b.color;
		double kr = c.r;
		double kg = c.g;
		double kb = c.b;
		double round = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
		double bake = Art.fbm(x * 13, y * 13, 3, 71);
		double fine = Art.fbm(x * 70, y * 70, 2, 72);
		c.ramp(LYE, 0.10 + 0.55 * round + 0.50 * (bake - 0.5) + 0.18 * (fine - 0.5));
		double gloss = 0.62;
		double h = 0.0015 * fine;
		// der aufgerissene Bauch: heller, grober Teig
		double slit = Math.abs(lane - 0.18 - 0.10 * (Art.noise(x * 26, 3, 73) - 0.5)) - 0.44 * Math.sqrt(Math.max(0, 1 - along * along / 3.25));
		if (along < 1.8) {
			double open = Art.cover(slit * thick * BS + 0.004 * (fine - 0.5), px);
			c.mul(1 - 0.35 * Art.smooth(0.10, 0.0, slit) * (1 - open));
			double crumb = Art.fbm(x * 38, y * 60, 3, 74);
			double cr = c.r;
			double cg = c.g;
			double cb = c.b;
			c.set(0xf3d49a).mix(0xd79c52, Art.smooth(0.42, 0.68, crumb)).mix(0xb9702c, 0.7 * Art.smooth(-0.16, 0, slit));
			c.set(Art.mix(cr, c.r, open), Art.mix(cg, c.g, open), Art.mix(cb, c.b, open));
			gloss = Art.mix(gloss, 0.12, open);
			h += open * (0.010 * crumb - 0.004);
		}
		c.mul(0.72 + 0.28 * Art.smooth(0.0, 0.55, round));
		// Salz: kleine Würfel
		double spark = 0;
		double gx = x * 30;
		double gy = y * 30;
		int ix = (int) Math.floor(gx);
		int iy = (int) Math.floor(gy);
		double chance = along < 6.8 ? 0.34 : 0.16;
		if (Art.rnd(ix, iy, 75) < chance && round > 0.55) {
			double an = Art.rnd(ix, iy, 76) * Math.PI;
			double fx = gx - ix - 0.35 - 0.3 * Art.rnd(ix, iy, 77);
			double fy = gy - iy - 0.35 - 0.3 * Art.rnd(ix, iy, 78);
			double u = Math.abs(fx * Math.cos(an) + fy * Math.sin(an));
			double v = Math.abs(-fx * Math.sin(an) + fy * Math.cos(an));
			double size = 0.12 + 0.11 * Art.rnd(ix, iy, 79);
			double grain = (Math.max(u, v * 1.25) - size) / 30;
			c.mul(1 - 0.45 * Art.smooth(0.0035, 0, grain));
			double salt = Art.cover(grain, px);
			c.mix(0xf4f2ec, salt);
			c.mix(0xc9cdd4, salt * Art.smooth(-0.002, 0, grain) * 0.7);
			gloss = Art.mix(gloss, 0.9, salt);
			h += salt * 0.6 * Math.min(0.004, Math.max(0, -grain));
			spark = salt > 0.5 ? 0.05 + 0.95 * Art.rnd(ix, iy, 80) : 0;
		}
		c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
		b.surface(on, gloss, nx * 0.84, ny * 0.84, h);
		b.extra = spark;
	}

	/** Schatten zweier Kastanienzweige, die rechts oben hereinhängen. */
	private static void leaves(Relief.Brush b, double x, double y, double px) {
		b.color.set(branch(x, y, 91, 0.0), branch(x, y, 95, 0.55), 0);
	}

	private static double branch(double x, double y, int seed, double down) {
		double light = 1;
		for (int i = 0; i < 9; i++) {
			double f = i / 8.0;
			double cx = 1.12 - 1.05 * f + 0.10 * (Art.rnd(i, 1, seed) - 0.5);
			double cy = -0.02 + down + (0.75 - 0.35 * down) * f * f + 0.55 * (Art.rnd(i, 2, seed) - 0.3);
			// ein Kastanienblatt: fünf Finger aus einem Punkt
			double turn = 1.2 + 1.6 * Art.rnd(i, 3, seed);
			double size = 0.18 + 0.08 * Art.rnd(i, 4, seed);
			if (Math.abs(x - cx) > size * 1.3 || Math.abs(y - cy) > size * 1.3) {
				continue;
			}
			double blur = 0.014 + 0.022 * Art.rnd(i, 5, seed);
			double best = 1;
			for (int k = -2; k <= 2; k++) {
				double an = turn + k * 0.62;
				double c = Math.cos(an);
				double s = Math.sin(an);
				double len = size * (1 - 0.13 * k * k);
				double u = ((x - cx) * c + (y - cy) * s) / len;
				double v = (-(x - cx) * s + (y - cy) * c) / len;
				double w = u <= 0 || u >= 1 ? 0 : 0.85 * u * Math.sqrt(1 - u) * (0.45 + u * 0.55);
				double d = (u < 0 ? Math.sqrt(u * u + v * v) : u > 1 ? Math.sqrt((u - 1) * (u - 1) + v * v) : Math.abs(v) - w) * len;
				best = Math.min(best, d);
			}
			light *= 1 - Art.smooth(blur, -blur, best);
		}
		return 1 - light;
	}

	/** Futter: blaue Rauten, gedämpft. */
	private static void lining(Rgb out, double x, double y, double px) {
		double p = x / 0.20 + y / 0.32;
		double q = x / 0.20 - y / 0.32;
		boolean light = ((int) Math.floor(p) + (int) Math.floor(q) & 1) == 0;
		double seam = Math.min(0.5 - Math.abs(Art.fract(p) - 0.5), 0.5 - Math.abs(Art.fract(q) - 0.5)) * 0.17;
		out.set(light ? 0x3f73a8 : 0x1b4f8c);
		out.mix(0x2d619a, Art.cover(seam, px));
	}

	/** Flügel: Rautentuch mit drei Salamischeiben. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		cloth(b, x * 0.8 + 0.1, y, px);
		double v = y * 1.25;
		for (int i = 0; i < 3; i++) {
			double dx = x - (i == 0 ? 0.34 : i == 1 ? 0.62 : 0.50);
			double dy = v - (i == 0 ? 0.68 : i == 1 ? 1.02 : 1.46);
			double size = 0.20 + 0.02 * i;
			double r = Math.sqrt(dx * dx + dy * dy);
			b.color.mul(1 - 0.55 * Art.smooth(0.05, -0.02, Math.sqrt((dx - 0.012) * (dx - 0.012) + (dy - 0.024) * (dy - 0.024)) - size));
			double on = Art.cover(r - size, px);
			if (on <= 0) {
				continue;
			}
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			double h = b.h;
			SalamiCape.cut(b, dx, dy, r, size, 300 + i * 40, px);
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
			b.h = Art.mix(h, 0.04 + b.h, on);
		}
	}
}
