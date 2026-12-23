package dev.salamiclient.capes.art;

/**
 * Peperoni: ein großes Pizzastück, Spitze nach unten, schwebt über petrolfarbenem Karotuch.
 * Der Käse zieht Fäden und tropft, das Fett in den Peperoni-Schälchen glänzt im wandernden
 * Licht, von unten glimmt der Ofen und schickt Funken herauf.
 */
final class PepperoniCape extends CapeDesign {
	/** Spitze des Stücks, halber Öffnungswinkel, Länge bis zum Rand. */
	private static final double AX = 0.5;
	private static final double AY = 1.40;
	private static final double HALF = 0.375;
	private static final double LEN = 1.13;
	private static final double SIN = Math.sin(HALF);
	private static final double COS = Math.cos(HALF);

	private static final int[] CLOTH = {0x17595a, 0x0f3d42, 0x08252b, 0x041418};
	private static final int[] CHEESE = {0xdc7f12, 0xf5a522, 0xffc144, 0xffdc7c};
	private static final int[] CRUST = {0x7a3a14, 0xb86a26, 0xdc9a48, 0xf0c17a};
	private static final int GOLD = 0xe8bd6a;

	/** Peperoni: x, y, Radius. */
	private static final double[] ROUNDS = {
		0.315, 0.430, 0.108,
		0.655, 0.415, 0.118,
		0.485, 0.655, 0.122,
		0.700, 0.660, 0.080,
		0.415, 0.905, 0.092,
		0.560, 1.040, 0.074,
	};
	/** Basilikum: x, y, Länge, Winkel. */
	private static final double[] LEAVES = {
		0.485, 0.420, 0.088, -0.5,
		0.590, 0.835, 0.085, 0.75,
		0.318, 0.690, 0.070, 2.0,
	};
	/** Käsefäden: x, y des Ansatzes, kürzeste Länge, Hub, Dicke, Versatz in der Schleife. */
	private static final double[] DRIPS = {
		0.318, 0.925, 0.060, 0.080, 0.017, 0.00,
		0.392, 1.112, 0.090, 0.110, 0.021, 0.35,
		0.668, 0.960, 0.070, 0.130, 0.020, 0.62,
		0.588, 1.160, 0.060, 0.060, 0.015, 0.15,
		0.500, 1.330, 0.080, 0.070, 0.023, 0.80,
	};

	private final Relief ground = new Relief(0, 0, 1, HEIGHT, PepperoniCape::ground);
	private final Relief pizza = new Relief(0, 0, 1, HEIGHT, PepperoniCape::pizza);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, PepperoniCape::wing);
	private final Drift sparks = new Drift(18, 501, 0.0018, 0.0050, 0.06, true);

	private static final int LIGHT = 0;
	private static final int FLOAT = 5;
	private static final int DRIP = 8;
	private static final int SPARK = DRIP + 5 * 4;

	PepperoniCape() {
		super("pepperoni", 48, 83);
	}

	/** 0–2 Licht, 3 Glut, 4 frei, 5–7 Schweben (x, y, Drehung), dann je Faden Länge, Tropfen-y, Tropfengröße, Bauch, dann Funken. */
	@Override
	protected double[] prepare(double t) {
		double[] d = sparks.at(t);
		double[] p = new double[SPARK + d.length];
		double s = Math.sin(Art.TAU * t);
		double c = Math.cos(Art.TAU * t);
		double lx = -0.38 + 0.34 * c;
		double ly = -0.55 + 0.18 * s;
		double len = Math.sqrt(lx * lx + ly * ly + 0.6);
		p[LIGHT] = lx / len;
		p[LIGHT + 1] = ly / len;
		p[LIGHT + 2] = Math.sqrt(0.6) / len;
		p[3] = 0.75 + 0.15 * s + 0.10 * Math.sin(Art.TAU * 3 * t + 1);
		p[FLOAT] = 0.004 * c;
		p[FLOAT + 1] = 0.012 * s;
		p[FLOAT + 2] = 0.014 * Math.sin(Art.TAU * t + 1.1);
		for (int i = 0; i < 5; i++) {
			int o = i * 6;
			int q = DRIP + i * 4;
			double phase = Art.fract(t + DRIPS[o + 5]);
			// langsam länger werden, abreißen, zurückfedern; der Tropfen fällt weiter und wird dünner
			double grow = Art.smooth(0, 0.62, phase) * Art.smooth(0.80, 0.66, phase);
			p[q] = DRIPS[o + 2] + DRIPS[o + 3] * grow;
			double fall = Art.clamp01((phase - 0.64) / 0.36);
			p[q + 1] = DRIPS[o + 1] + DRIPS[o + 2] + DRIPS[o + 3] + 0.75 * fall * fall;
			p[q + 2] = phase > 0.64 ? DRIPS[o + 4] * 0.80 * Art.smooth(1.0, 0.80, fall) : 0;
			p[q + 3] = 1 + 0.35 * grow;
		}
		System.arraycopy(d, 0, p, SPARK, d.length);
		return p;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		if (face == WING) {
			light(out, wing.at(x, y, px), pre, 0.6);
			return;
		}
		light(out, ground.at(x, y, px), pre, 0.8);
		// Glut von unten
		double ember = Art.smooth(0.75, 1.75, y + 0.10 * Math.cos((x - 0.5) * 5));
		out.add(0xff6a1c, ember * ember * 0.50 * pre[3]);
		for (int o = SPARK; o < pre.length; o += Drift.STRIDE) {
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = pre[o + 2];
			double q = (dx * dx + dy * dy) / (size * size);
			if (q < 40) {
				double hot = Art.smooth(0.1, 1.2, pre[o + 1]);
				out.add(0xffb04a, (Art.cover((Math.sqrt(q) - 1) * size, px) + 0.40 * Math.exp(-q * 0.14)) * hot);
			}
		}
		// ins schwebende Stück umrechnen
		double qx = x - AX - pre[FLOAT];
		double qy = y - 0.8 - pre[FLOAT + 1];
		double sx = AX + qx - qy * pre[FLOAT + 2];
		double sy = 0.8 + qy + qx * pre[FLOAT + 2];
		long v = pizza.soft(sx, sy, px);
		double alpha = Relief.alpha(v);
		if (alpha < 1 && y > 0.8) {
			drips(out, x, y, sx, sy, px, pre);
		}
		if (alpha <= 0) {
			return;
		}
		double r = out.r;
		double g = out.g;
		double b = out.b;
		light(out, v, pre, 1);
		out.set(Art.mix(r, out.r, alpha), Art.mix(g, out.g, alpha), Art.mix(b, out.b, alpha));
	}

	/** Käsefäden unter dem Rand des Stücks, am Ende ein Tropfen; abgerissene fallen. */
	private static void drips(Rgb out, double x, double y, double sx, double sy, double px, double[] pre) {
		for (int i = 0; i < 5; i++) {
			int o = i * 6;
			int q = DRIP + i * 4;
			double dx = sx - DRIPS[o];
			double thick = DRIPS[o + 4];
			if (Math.abs(dx) > thick * 2.6) {
				continue;
			}
			double len = pre[q];
			double down = sy - DRIPS[o + 1];
			if (down > -0.06 && down < len + 0.05) {
				double f = Art.clamp01(down / len);
				// oben breit, in der Mitte dünn, unten ein Tropfen
				double width = thick * (0.50 + 0.9 * (1 - f) * (1 - f) * (1 - f) - 0.08 * f) * Art.smooth(-0.06, 0.02, down);
				double bulb = thick * pre[q + 3] * 0.92;
				double by = down - len;
				double ball = Math.sqrt(dx * dx + by * by) - bulb;
				double strand = by < 0 ? Math.abs(dx) - width : 1;
				double k = 0.012;
				double h = Art.clamp01(0.5 + (ball - strand) / (2 * k));
				double dist = Math.min(1, Art.mix(ball, strand, h) - k * h * (1 - h));
				cheese(out, dx / Math.max(width, bulb * (1 - h)), by / bulb * (1 - h), dist, Art.smooth(-0.02, 0.05, down), px, pre);
			}
			double drop = pre[q + 2];
			if (drop > 0) {
				double ddx = dx;
				double ddy = y - pre[FLOAT + 1] - pre[q + 1];
				double stretch = ddy < 0 ? 0.62 : 1;
				cheese(out, ddx / drop, ddy * stretch / drop, Math.sqrt(ddx * ddx + ddy * ddy * stretch * stretch) - drop, 1, px, pre);
			}
		}
	}

	/** Ein Stück flüssiger Käse mit runder Oberfläche: (nx, ny) = Neigung. */
	private static void cheese(Rgb out, double nx, double ny, double dist, double lit, double px, double[] pre) {
		double cover = Art.cover(dist, px);
		if (cover <= 0) {
			return;
		}
		nx = Math.max(-0.95, Math.min(0.95, nx));
		ny = Math.max(-0.95, Math.min(0.95, ny));
		double nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[LIGHT] + ny * pre[LIGHT + 1] + nz * pre[LIGHT + 2]);
		out.mix(0xc06f12, cover);
		out.mixRamp(CHEESE, 0.15 + 0.85 * diffuse, cover * (0.35 + 0.65 * lit));
		double hx = nx + 0.35;
		double hy = ny + 0.35;
		out.add(0xfff6dc, cover * lit * Math.exp(-(hx * hx + hy * hy) / 0.035) * 0.75);
	}

	private static void light(Rgb out, long v, double[] pre, double strength) {
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[LIGHT] + ny * pre[LIGHT + 1] + nz * pre[LIGHT + 2]);
		// Glut von unten als warmes Gegenlicht
		double back = Math.max(0, ny * 0.95 - 0.12) * pre[3] * strength;
		double k = 0.36 + 0.82 * diffuse;
		out.set(Relief.red(v) * (k + 0.75 * back), Relief.green(v) * (k + 0.30 * back), Relief.blue(v) * (k + 0.08 * back));
		double gloss = Relief.gloss(v);
		if (gloss > 0) {
			double hz = pre[LIGHT + 2] + 1;
			double len = Math.sqrt(pre[LIGHT] * pre[LIGHT] + pre[LIGHT + 1] * pre[LIGHT + 1] + hz * hz);
			double s = Math.max(0, (nx * pre[LIGHT] + ny * pre[LIGHT + 1] + nz * hz) / len);
			s *= s;
			s *= s;
			s *= s;
			s *= s;
			double tight = s * s;
			tight *= tight;
			out.add(0xfff3d8, gloss * gloss * (0.16 * s + 0.62 * tight));
		}
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Karotuch in Petrol mit Goldrahmen und dem Schatten des Stücks. */
	private static void ground(Relief.Brush b, double x, double y, double px) {
		cloth(b, x, y, px);
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.color.mul(0.60 + 0.40 * Art.smooth(0, 0.14, edge));
		double frame = Math.abs(edge - 0.040);
		b.lay(Art.cover(frame - 0.0055, px), 0xc99a48, 1, 0, 0, 0.0055 - frame);
		b.lay(Art.cover(Math.abs(edge - 0.056) - 0.0013, px) * 0.8, 0xa98242, 0.9, 0, 0, 0);
		double depth = inside(x - 0.030, y - 0.050);
		b.color.mul(1 - 0.72 * Art.smooth(-0.10, 0.06, depth));
	}

	private static void cloth(Relief.Brush b, double x, double y, double px) {
		double dx = x - 0.5;
		double dy = (y - 0.55) * 0.75;
		b.color.ramp(CLOTH, Math.sqrt(dx * dx + dy * dy) / 0.85);
		// Vichykaro: zwei Streifenscharen übereinander, mit Köperfäden
		double cell = 0.1;
		double sx = Math.abs(Art.fract(x / cell / 2) - 0.5) * 2 * cell;
		double sy = Math.abs(Art.fract(y / cell / 2) - 0.5) * 2 * cell;
		double a = Art.cover(sx - cell / 2, px);
		double c = Art.cover(sy - cell / 2, px);
		double twill = 0.5 + 0.5 * Math.sin((x + y) * 1100);
		double fine = Art.smooth(0.004, 0.0016, px);
		b.color.mul(0.78 + (a + c) * (0.30 + 0.10 * (twill - 0.5) * fine));
		b.color.mul(1 + 0.06 * fine * Math.sin(x * 800) * Math.sin(y * 800));
	}

	/** Wie weit der Punkt im Stück liegt (negativ = draußen), mit runder Spitze, bis zum Rand der Kruste. */
	private static double inside(double x, double y) {
		double dx = x - AX;
		double dy = AY - y;
		double left = dx * COS + dy * SIN;
		double right = -dx * COS + dy * SIN;
		double k = 0.05;
		double h = Art.clamp01(0.5 + (right - left) / (2 * k));
		double sides = Art.mix(right, left, h) - k * h * (1 - h);
		return Math.min(sides, LEN + 0.115 - Math.sqrt(dx * dx + dy * dy));
	}

	private static void pizza(Relief.Brush b, double x, double y, double px) {
		double wobble = 0.010 * (Art.noise(x * 14, y * 14, 3) - 0.5) + 0.005 * (Art.noise(x * 45, y * 45, 4) - 0.5);
		double in = inside(x, y) + wobble;
		b.alpha = Art.cover(-in, px);
		if (in < -0.02) {
			return;
		}
		double dx = x - AX;
		double dy = y - AY;
		double rho = Math.sqrt(dx * dx + dy * dy);
		double bump = Art.fbm(x * 8, y * 8, 3, 11);
		double fine = Art.fbm(x * 55, y * 55, 3, 12);

		// Schnittkante: Teig, darüber die Soße, dann der Käse
		b.lay(1, 0xf0c078, 0.1, 0, 0, 0);
		b.color.mul(0.84 + 0.35 * fine);
		b.color.mix(0x9c2a12, Art.smooth(0.008, 0.013, in));
		double melt = in - 0.018 - 0.010 * (bump - 0.5);
		double top = LEN - 0.035 + 0.030 * (Art.noise(x * 11, 5, 13) - 0.5) - rho;
		double field = Math.min(melt, top);
		// Soße glänzt am Übergang zur Kruste
		b.lay(Art.cover(-(LEN + 0.005 - rho), px) * Art.smooth(0.010, 0.016, in), 0xb02f15, 0.7, 0, 0, 0.004 * fine);
		double on = Art.cover(-field, px);
		if (on > 0) {
			Rgb c = b.color;
			double kr = c.r;
			double kg = c.g;
			double kb = c.b;
			double blister = Art.fbm(x * 17 + 9, y * 17, 3, 14);
			c.ramp(CHEESE, 0.10 + 0.75 * bump + 0.35 * (fine - 0.5) + 0.35 * Art.smooth(0.0, 0.05, field));
			// gebräunte Blasen
			double brown = Art.smooth(0.60, 0.72, blister);
			c.mix(0xc06a1c, brown * 0.75);
			c.mix(0x7d3a10, Art.smooth(0.70, 0.80, blister) * 0.7);
			c.mul(0.80 + 0.20 * Art.smooth(0, 0.03, field));
			double h = 0.016 * Art.smooth(0, 0.035, field) + 0.020 * bump + 0.010 * brown + 0.0012 * fine;
			c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
			b.surface(on, 0.62 - 0.25 * brown, 0, 0, h);
		}
		herbs(b, x, y, field, px);
		for (int i = 0; i < ROUNDS.length; i += 3) {
			round(b, x, y, x - ROUNDS[i], y - ROUNDS[i + 1], ROUNDS[i + 2], 60 + i, px);
		}
		for (int i = 0; i < LEAVES.length; i += 4) {
			leaf(b, x - LEAVES[i], y - LEAVES[i + 1], LEAVES[i + 2], LEAVES[i + 3], px);
		}
		crust(b, x, y, dx / rho, dy / rho, rho, fine, px);
		// angeschnittener Rand rundet ab
		b.color.mul(0.86 + 0.14 * Art.smooth(0, 0.012, in));
	}

	/** Oregano: kleine dunkle Krümel. */
	private static void herbs(Relief.Brush b, double x, double y, double field, double px) {
		if (field < 0.02) {
			return;
		}
		double gx = x * 26;
		double gy = y * 26;
		int ix = (int) Math.floor(gx);
		int iy = (int) Math.floor(gy);
		if (Art.rnd(ix, iy, 31) > 0.30) {
			return;
		}
		double an = Art.rnd(ix, iy, 32) * Math.PI;
		double fx = gx - ix - 0.35 - 0.3 * Art.rnd(ix, iy, 33);
		double fy = gy - iy - 0.35 - 0.3 * Art.rnd(ix, iy, 34);
		double u = fx * Math.cos(an) + fy * Math.sin(an);
		double v = (-fx * Math.sin(an) + fy * Math.cos(an)) * 2.4;
		double d = (Math.sqrt(u * u + v * v) - 0.13 - 0.10 * Art.rnd(ix, iy, 35)) / 26;
		b.color.mul(1 - 0.3 * Art.smooth(0.003, 0, d));
		b.lay(Art.cover(d, px), 0x3f5a22, 0.2, 0, 0, b.h + 0.003);
	}

	/** Eine Scheibe Peperoni: im Ofen zum Schälchen gewölbt, Rand kross, innen steht Fett. */
	private static void round(Relief.Brush b, double x, double y, double dx, double dy, double size, int seed, double px) {
		double r = Math.sqrt(dx * dx + dy * dy);
		if (r > size * 1.5) {
			return;
		}
		double an = Math.atan2(dy, dx);
		double edge = size * (1 + 0.05 * Math.sin(an * 3 + seed) + 0.03 * Math.sin(an * 5 + seed * 2.3));
		double sx = dx - 0.014;
		double sy = dy - 0.022;
		b.color.mul(1 - 0.60 * Art.smooth(0.030, -0.012, Math.sqrt(sx * sx + sy * sy) - edge));
		// Fett um die Scheibe
		b.color.mix(0xd9581a, 0.45 * Art.smooth(0.022, 0.0, r - edge));
		double on = Art.cover(r - edge, px);
		if (on <= 0) {
			return;
		}
		Rgb c = b.color;
		double kr = c.r;
		double kg = c.g;
		double kb = c.b;
		double q = r / edge;
		double grain = Art.fbm(x * 48, y * 48, 3, seed);
		c.set(0xc4301d).mix(0x9c1a12, Art.smooth(0.3, 0.7, grain)).mul(0.92 + 0.16 * grain);
		// helle Fettsprenkel
		double speck = Art.fbm((x + y) * 27 + 1.2 * grain, (x - y) * 27 + 1.2 * grain, 3, seed + 1);
		c.mix(0xf2a678, Art.smooth(0.63, 0.70, speck) * 0.70);
		// Fettsee in der Mitte
		double pool = Art.smooth(0.62, 0.50, q + 0.12 * (Art.noise(x * 22, y * 22, seed + 2) - 0.5));
		c.mix(0xe0551f, pool * 0.38);
		// krosser Rand
		c.mix(0x7a130c, Art.smooth(0.72, 0.92, q));
		c.mix(0x35100a, Art.smooth(0.88, 1.0, q + 0.10 * (grain - 0.5)) * 0.85);
		double wall = Art.smooth(0.60, 0.80, q) * Art.smooth(0.93, 0.86, q);
		double flank = Art.smooth(0.92, 0.99, q);
		double ux = r > 1e-6 ? dx / r : 0;
		double uy = r > 1e-6 ? dy / r : 0;
		double lean = -0.62 * wall + 0.70 * flank;
		c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
		b.surface(on, Art.mix(0.45, 0.98, pool), ux * lean, uy * lean, 0.03 + 0.0035 * grain * (1 - pool));
	}

	/** Basilikumblatt: Länge {@code size}, gedreht um {@code turn}. */
	private static void leaf(Relief.Brush b, double dx, double dy, double size, double turn, double px) {
		if (dx * dx + dy * dy > size * size * 2) {
			return;
		}
		double c = Math.cos(turn);
		double s = Math.sin(turn);
		double shadow = leafDistance((dx - 0.010) * c + (dy - 0.016) * s, -(dx - 0.010) * s + (dy - 0.016) * c, size);
		b.color.mul(1 - 0.5 * Art.smooth(0.014, -0.006, shadow));
		double u = dx * c + dy * s;
		double v = -dx * s + dy * c;
		v += 0.10 * size * Math.sin(u / size * 2.2);
		double d = leafDistance(u, v, size);
		double on = Art.cover(d, px);
		if (on <= 0) {
			return;
		}
		double q = u / size;
		double p = v / size;
		// Seitenadern laufen schräg nach vorn
		double vein = Art.fract((q - Math.abs(p) * 0.75) * 4.2);
		double side = Math.abs(vein - 0.5) * 2;
		double mid = Math.abs(p);
		double pillow = Math.sin(vein * Math.PI);
		b.lay(on, 0x2f7a2b, 0.55, 0, 0, 0.035);
		Rgb col = b.color;
		col.mix(0x6fb53a, on * 0.55 * pillow * Art.smooth(0.0, 0.25, mid));
		col.mix(0xb4d977, on * 0.75 * Math.max(Art.cover((mid - 0.022) * size, px), Art.smooth(0.90, 1.0, side) * 0.55));
		col.mul(1 - on * 0.30 * Art.smooth(-0.010, 0, d));
		double lift = (v > 0 ? 1 : -1) * Art.smooth(0, 0.3, mid) * 0.42 - (v > 0 ? 1 : -1) * 0.55 * Art.smooth(0.12, 0.0, mid);
		b.surface(on, 0.6, -s * lift, c * lift, 0.035 + 0.05 * size * pillow);
	}

	private static double leafDistance(double u, double v, double size) {
		double q = u / size;
		if (q <= -1 || q >= 1) {
			return Math.max(Math.abs(q) - 1, 0) * size + Math.abs(v) * 0.7;
		}
		return (Math.abs(v) - size * 0.52 * Math.pow(1 - q * q, 0.75) * (1 - 0.28 * q)) * 0.75;
	}

	/** Der dicke Rand: aufgegangener Teig mit gebräunten und verkohlten Blasen. */
	private static void crust(Relief.Brush b, double x, double y, double ux, double uy, double rho, double fine, double px) {
		double an = Math.atan2(ux, -uy);
		double puff = 0.012 * (Art.noise(an * 13, 3, 41) - 0.5) + 0.006 * (Art.noise(an * 34, 8, 42) - 0.5);
		double from = LEN - 0.020 + puff;
		double to = LEN + 0.115;
		double d = Math.max(from - rho, rho - to);
		b.color.mul(1 - 0.45 * Art.smooth(0.030, 0.0, from - rho));
		double on = Art.cover(d, px);
		if (on <= 0) {
			return;
		}
		double q = (rho - (from + to) / 2) / ((to - from) / 2);
		double bake = Art.fbm(x * 10, y * 14, 3, 43);
		Rgb c = b.color;
		double kr = c.r;
		double kg = c.g;
		double kb = c.b;
		c.ramp(CRUST, 0.18 + 0.75 * (1 - Math.abs(q)) + 0.55 * (bake - 0.5) + 0.25 * (fine - 0.5));
		double burn = Art.fbm(x * 15 + 5 + 1.4 * bake, y * 15 + 1.4 * fine, 3, 44);
		c.mix(0x8a4214, Art.smooth(0.56, 0.66, burn) * 0.60).mix(0x3e190a, Art.smooth(0.66, 0.75, burn) * 0.80);
		c.mix(0xfbe9c8, Art.smooth(0.66, 0.74, Art.noise(x * 95, y * 95, 45)) * 0.35 * Art.smooth(0.5, 0.62, bake));
		c.set(Art.mix(kr, c.r, on), Art.mix(kg, c.g, on), Art.mix(kb, c.b, on));
		double lean = 0.88 * q;
		b.surface(on, 0.30, ux * lean, uy * lean, 0.030 * bake + 0.0024 * fine);
	}

	/** Futter: dunkles Karo. */
	private static void lining(Rgb out, double x, double y, double px) {
		double cell = 0.1;
		double a = Art.cover(Math.abs(Art.fract(x / cell / 2) - 0.5) * 2 * cell - cell / 2, px);
		double c = Art.cover(Math.abs(Art.fract(y / cell / 2) - 0.5) * 2 * cell - cell / 2, px);
		out.set(0x1d6a68).mul(0.55 + 0.28 * (a + c));
		out.mix(0x7a2a12, 0.35 * Art.smooth(0.7, 1.6, y));
	}

	/** Flügel: Karotuch, darauf drei Scheiben Peperoni. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		cloth(b, 0.5 + (x - 0.4) * 0.6, 0.35 + y * 0.45, px);
		double v = y * 1.25;
		round(b, x, v, x - 0.28, v - 0.62, 0.19, 71, px);
		round(b, x, v, x - 0.68, v - 1.02, 0.21, 74, px);
		round(b, x, v, x - 0.44, v - 1.48, 0.23, 78, px);
		leaf(b, x - 0.27, v - 1.05, 0.13, 0.9, px);
	}
}
