package dev.salamiclient.capes.art;

/**
 * Kirschblüte als moderner Farbholzschnitt: große rote Sonne auf hellem Papier, davor ein dunkler Ast
 * mit weiß-rosa Blüten, unten Wellen aus Goldlinien. Der Ast wiegt sich, die Blüten nicken, Blätter
 * trudeln in drei Tiefen herab.
 */
final class SakuraCape extends CapeDesign {
	private static final int[] PAPER = {0xfff6ec, 0xfde9e2, 0xf9d3d3, 0xf0b3bd};
	private static final int[] SUN = {0xff8a5c, 0xf4553f, 0xdc2a45, 0xb3163f};
	private static final int[] PETAL = {0xc21d58, 0xee6c9b, 0xfbb4cb, 0xffdde7, 0xfff3f4};
	private static final int[] BARK = {0x1c0c14, 0x3a1d27, 0x5d3338, 0x8a5650};
	private static final int GOLD = 0xc9943c;

	private static final double SUN_X = 0.52;
	private static final double SUN_Y = 0.60;
	private static final double SUN_R = 0.385;

	/** Äste als Bögen durch vier Punkte: x, y, Dicke. Der erste ist der Hauptast. */
	private static final double[][] BOUGHS = {
		{-0.12, 1.24, 0.050, 0.14, 1.10, 0.043, 0.36, 0.86, 0.035, 0.58, 0.72, 0.028, 0.76, 0.48, 0.020, 0.93, 0.26, 0.011, 1.08, 0.14, 0.006},
		{0.28, 0.96, 0.026, 0.25, 0.76, 0.018, 0.29, 0.58, 0.013, 0.23, 0.40, 0.008, 0.26, 0.27, 0.004},
		{0.52, 0.76, 0.020, 0.68, 0.84, 0.014, 0.80, 0.83, 0.010, 0.92, 0.91, 0.005},
		{0.70, 0.57, 0.016, 0.64, 0.40, 0.011, 0.67, 0.25, 0.008, 0.61, 0.13, 0.004},
		{0.25, 0.74, 0.011, 0.13, 0.66, 0.007, 0.07, 0.56, 0.004},
		{0.84, 0.38, 0.009, 0.93, 0.44, 0.006, 0.97, 0.52, 0.004},
	};
	/** Knospen: x, y, Größe, Richtung. */
	private static final double[] BUDS = {
		0.262, 0.262, 0.030, -1.4,
		0.612, 0.122, 0.030, -1.9,
		0.068, 0.552, 0.026, -2.2,
		0.925, 0.915, 0.028, 0.7,
		0.975, 0.530, 0.024, 1.1,
		0.655, 0.330, 0.022, -2.6,
		0.225, 0.440, 0.022, -2.9,
		0.80, 0.825, 0.022, -0.8,
	};
	/** Blüten von hinten nach vorn: x, y, Halbmesser, Drehung, Stauchung, Richtung der Stauchung. */
	private static final double[] BLOOMS = {
		0.300, 0.545, 0.098, 0.4, 0.80, 2.4,
		0.665, 0.235, 0.092, 1.0, 0.78, 1.0,
		0.905, 0.290, 0.115, 0.2, 0.84, -0.6,
		0.770, 0.845, 0.100, 0.7, 0.80, 0.6,
		0.075, 1.120, 0.135, 0.9, 0.86, 2.2,
		0.735, 0.525, 0.165, 0.5, 0.90, -0.5,
		0.400, 0.815, 0.235, 0.1, 0.95, 0.9,
	};
	private static final int BLOOM_COUNT = BLOOMS.length / 6;

	/** Drei Blätter teilen sich eine Bahn; jedes rückt je Schleife um einen Platz weiter – so fallen sie langsam. */
	private static final int TRAIN = 3;
	private static final int FAR = 5;
	private static final int MID = 5;
	private static final int NEAR = 1;
	private static final int PETAL_COUNT = (FAR + MID + NEAR) * TRAIN;

	/** Werte je bewegtem Teil: Mitte, Umrechnung ins Bild (2×2), Neigung x/y, Helligkeit, Reichweite². */
	private static final int STRIDE = 10;
	private static final int HEAD = 10;
	private static final int PETALS = HEAD + BLOOM_COUNT * STRIDE;
	/** Raster: welche Teile (Bits) eine Zelle berühren. */
	private static final int BINS = PETALS + PETAL_COUNT * STRIDE;
	private static final int BIN_W = 16;
	private static final int BIN_H = 26;

	/** Drehpunkt des Astes. */
	private static final double ROOT_X = -0.15;
	private static final double ROOT_Y = 1.28;
	/** Schatten sind weich: ein grobes Bild genügt für jede Auflösung. */
	private static final double BLUR = 0.005;
	private static final double UNIT = 0.25;

	private static final double[][] LINES = lines();

	private final Relief paper = new Relief(0, 0, 1, HEIGHT, SakuraCape::paper);
	private final Relief bough = new Relief(-0.04, 0, 1.04, 1.36, SakuraCape::bough);
	private final Relief boughShade = new Relief(-0.1, 0, 1.1, 1.5, SakuraCape::boughShade);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, SakuraCape::wing);
	private final Relief bloomShade = new Relief(-0.36, -0.36, 0.36, 0.36, SakuraCape::bloomShade);
	private final Relief[] blooms = new Relief[BLOOM_COUNT];
	/** Einzelnes Blatt, scharf und unscharf (fern, nah). */
	private final Relief leaf = new Relief(-0.05, -0.05, 0.05, 0.05, (b, x, y, px) -> leaf(b, x, y, px, 0));
	private final Relief leafFar = new Relief(-0.05, -0.05, 0.05, 0.05, (b, x, y, px) -> leaf(b, x, y, px, 0.004));
	private final Relief leafNear = new Relief(-0.13, -0.13, 0.13, 0.13, (b, x, y, px) -> leaf(b, x * 0.42, y * 0.42, px * 0.42, 0.005));
	/** Wo der Ast samt Schatten höchstens hinkommt. */
	private final boolean[] wood = new boolean[BIN_W * BIN_H];

	SakuraCape() {
		super("sakura", 48, 83);
		for (int i = 0; i < BLOOM_COUNT; i++) {
			double size = BLOOMS[i * 6 + 2];
			double half = size * 1.12;
			int seed = 100 + i * 17;
			blooms[i] = new Relief(-half, -half, half, half, (b, x, y, px) -> bloom(b, x / size, y / size, px / size, seed));
		}
		for (int j = 0; j < BIN_H; j++) {
			for (int i = 0; i < BIN_W; i++) {
				wood[j * BIN_W + i] = boughDistance((i + 0.5) / BIN_W, (j + 0.5) / BIN_W) < 0.11;
			}
		}
	}

	// ------------------------------------------------------------------ je Bild

	/** 0–2 Licht, 3 Glanzstreifen, 4 seine Stärke, 5–6 Drehung des Astes, dann Blüten, Blätter und das Raster. */
	@Override
	protected double[] prepare(double t) {
		double[] p = new double[BINS + BIN_W * BIN_H];
		double s = Math.sin(Art.TAU * t);
		double c = Math.cos(Art.TAU * t);
		double lx = -0.42 + 0.16 * c;
		double ly = -0.52 + 0.10 * s;
		double len = Math.sqrt(lx * lx + ly * ly + 0.7);
		p[0] = lx / len;
		p[1] = ly / len;
		p[2] = Math.sqrt(0.7) / len;
		p[3] = -0.5 + 2.8 * t;
		p[4] = Art.smooth(0, 0.12, t) * Art.smooth(1, 0.88, t);
		double turn = 0.021 * s + 0.005 * Math.sin(Art.TAU * 2 * t + 1);
		double cos = Math.cos(turn);
		double sin = Math.sin(turn);
		p[5] = cos;
		p[6] = sin;
		for (int i = 0; i < BLOOM_COUNT; i++) {
			int b = i * 6;
			double dx = BLOOMS[b] - ROOT_X;
			double dy = BLOOMS[b + 1] - ROOT_Y;
			double phase = Art.TAU * (t - 0.13 * i);
			double nod = Math.sin(phase);
			double roll = Math.cos(phase + 0.7);
			double squash = BLOOMS[b + 4] + 0.045 * nod;
			double dir = BLOOMS[b + 5] + 0.25 * roll;
			place(p, HEAD + i * STRIDE, ROOT_X + dx * cos - dy * sin, ROOT_Y + dy * cos + dx * sin,
				BLOOMS[b + 3] + 0.055 * roll, squash, dir, 1, BLOOMS[b + 2] * 1.1);
			p[HEAD + i * STRIDE + 8] = 1;
		}
		for (int i = 0; i < PETAL_COUNT; i++) {
			int lane = i / TRAIN;
			double way = Art.fract((i % TRAIN + t) / TRAIN + Art.rnd(lane, 1, 5));
			boolean near = lane >= FAR + MID;
			boolean far = lane < FAR;
			double size = near ? 1 : far ? 0.42 + 0.16 * Art.rnd(lane, 2, 5) : 0.80 + 0.30 * Art.rnd(lane, 2, 5);
			double x = (near ? 0.80 : 0.06 + 0.88 * Art.fract(lane * 0.618 + 0.17))
				+ 0.055 * Math.sin(Art.TAU * (way * 2 + Art.rnd(lane, 3, 5))) - 0.16 * (way - 0.5);
			double y = -0.12 + 1.86 * way + 0.012 * Math.sin(Art.TAU * way * 4);
			int spins = Art.hash(lane, 4, 5) % 2 == 0 ? 2 : -2;
			double flip = Art.TAU * (way * 3 + Art.rnd(lane, 5, 5));
			double open = Math.cos(flip);
			int o = PETALS + i * STRIDE;
			// kippt um die Querachse: schmal, wenn die Kante zu uns zeigt
			place(p, o, x, y, Art.TAU * (way * spins + Art.rnd(lane, 6, 5)), (near ? 0.50 : 0.30) + (near ? 0.50 : 0.70) * Math.abs(open), Art.TAU * Art.rnd(lane, 7, 5) + 1.5 * way * Art.TAU, size, near ? 0.115 : 0.046 * size);
			p[o + 8] = open > 0 ? 1.0 : 0.93;
		}
		for (int i = 0; i < BLOOM_COUNT + PETAL_COUNT; i++) {
			int o = HEAD + i * STRIDE;
			double reach = Math.sqrt(p[o + 9]);
			// der Schatten fällt nach rechts unten
			double shade = i < BLOOM_COUNT ? 0.10 : 0.035;
			for (int by = Math.max(0, (int) ((p[o + 1] - reach) * BIN_W)); by <= Math.min(BIN_H - 1, (int) Math.floor((p[o + 1] + reach + shade) * BIN_W)); by++) {
				for (int bx = Math.max(0, (int) ((p[o] - reach) * BIN_W)); bx <= Math.min(BIN_W - 1, (int) Math.floor((p[o] + reach + shade) * BIN_W)); bx++) {
					p[BINS + by * BIN_W + bx] += 1L << i;
				}
			}
		}
		return p;
	}

	/** Lage eines Teils: gedreht um {@code turn}, dann entlang {@code dir} auf {@code squash} gestaucht. */
	private static void place(double[] p, int o, double x, double y, double turn, double squash, double dir, double size, double reach) {
		double cd = Math.cos(dir);
		double sd = Math.sin(dir);
		double ct = Math.cos(turn);
		double st = Math.sin(turn);
		double k = 1 / squash - 1;
		// Bild → Teil: erst Stauchung aufheben, dann zurückdrehen
		double a = 1 + k * cd * cd;
		double b = k * cd * sd;
		double d = 1 + k * sd * sd;
		p[o] = x;
		p[o + 1] = y;
		p[o + 2] = (ct * a + st * b) / size;
		p[o + 3] = (ct * b + st * d) / size;
		p[o + 4] = (-st * a + ct * b) / size;
		p[o + 5] = (-st * b + ct * d) / size;
		double lean = Math.sqrt(Math.max(0, 1 - squash * squash)) * 0.32;
		p[o + 6] = cd * lean;
		p[o + 7] = sd * lean;
		p[o + 9] = reach * reach;
	}

	// ------------------------------------------------------------------ je Pixel

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		if (face == WING) {
			light(out, wing.at(x, y, px), pre, 0, 0, 1, x * 0.8 + y * 0.6);
			return;
		}
		double along = x * 0.8 + y * 0.6;
		light(out, paper.at(x, y, px), pre, 0, 0, 1, along);
		int bin = Math.min(BIN_H - 1, (int) (y * BIN_W)) * BIN_W + Math.min(BIN_W - 1, (int) (x * BIN_W));
		long bits = (long) pre[BINS + bin];
		long petals = bits >>> BLOOM_COUNT;
		long far = petals & (1L << FAR * TRAIN) - 1;
		for (; far != 0; far &= far - 1) {
			petal(out, leafFar, x, y, px, pre, PETALS + Long.numberOfTrailingZeros(far) * STRIDE, 0.55, along);
		}
		if (wood[bin]) {
			double dx = x - ROOT_X;
			double dy = y - ROOT_Y;
			double bx = ROOT_X + dx * pre[5] + dy * pre[6];
			double by = ROOT_Y + dy * pre[5] - dx * pre[6];
			shadow(out, Relief.alpha(boughShade.soft(bx - 0.022, by - 0.034, BLUR)) * 0.42);
			long v = bough.soft(bx, by, px);
			over(out, v, pre, 0, 0, 1, along);
		}
		for (long left = bits & (1L << BLOOM_COUNT) - 1; left != 0; left &= left - 1) {
			int i = Long.numberOfTrailingZeros(left);
			int o = HEAD + i * STRIDE;
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = BLOOMS[i * 6 + 2];
			double sx = dx - 0.10 * size;
			double sy = dy - 0.16 * size;
			double k = UNIT / size;
			if (sx * sx + sy * sy < pre[o + 9] * 1.5) {
				shadow(out, Relief.alpha(bloomShade.soft((sx * pre[o + 2] + sy * pre[o + 3]) * k, (sx * pre[o + 4] + sy * pre[o + 5]) * k, BLUR)) * 0.46);
			}
			if (dx * dx + dy * dy < pre[o + 9]) {
				over(out, blooms[i].soft(dx * pre[o + 2] + dy * pre[o + 3], dx * pre[o + 4] + dy * pre[o + 5], px), pre, pre[o + 6], pre[o + 7], 1, along);
			}
		}
		for (long left = petals >>> FAR * TRAIN; left != 0; left &= left - 1) {
			int i = Long.numberOfTrailingZeros(left);
			petal(out, i < MID * TRAIN ? leaf : leafNear, x, y, px, pre, PETALS + (FAR * TRAIN + i) * STRIDE, 1, along);
		}
	}

	private void petal(Rgb out, Relief sprite, double x, double y, double px, double[] pre, int o, double solid, double along) {
		double dx = x - pre[o];
		double dy = y - pre[o + 1];
		if (solid == 1 && sprite == leaf) {
			double sx = dx - 0.016;
			double sy = dy - 0.026;
			if (sx * sx + sy * sy < pre[o + 9]) {
				shadow(out, Relief.alpha(leafFar.soft(sx * pre[o + 2] + sy * pre[o + 3], sx * pre[o + 4] + sy * pre[o + 5], BLUR)) * 0.26);
			}
		}
		if (dx * dx + dy * dy < pre[o + 9]) {
			long v = sprite.soft(dx * pre[o + 2] + dy * pre[o + 3], dx * pre[o + 4] + dy * pre[o + 5], px);
			over(out, v, pre, pre[o + 6], pre[o + 7], pre[o + 8], along, solid);
		}
	}

	/** Warmer Schatten: Blau und Grün gehen stärker zurück als Rot. */
	private static void shadow(Rgb out, double a) {
		out.r *= 1 - 0.72 * a;
		out.g *= 1 - a;
		out.b *= 1 - 0.82 * a;
	}

	private static void over(Rgb out, long v, double[] pre, double tiltX, double tiltY, double bright, double along) {
		over(out, v, pre, tiltX, tiltY, bright, along, 1);
	}

	private static void over(Rgb out, long v, double[] pre, double tiltX, double tiltY, double bright, double along, double solid) {
		double a = Relief.alpha(v) * solid;
		if (a <= 0) {
			return;
		}
		double r = out.r;
		double g = out.g;
		double b = out.b;
		light(out, v, pre, tiltX, tiltY, bright, along);
		out.set(Art.mix(r, out.r, a), Art.mix(g, out.g, a), Art.mix(b, out.b, a));
	}

	/** Weiches Tageslicht von oben links; Gold bekommt Glanz und je Schleife einen Lichtstreifen. */
	private static void light(Rgb out, long v, double[] pre, double tiltX, double tiltY, double bright, double along) {
		double nx = Relief.nx(v) + tiltX;
		double ny = Relief.ny(v) + tiltY;
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[0] + ny * pre[1] + nz * pre[2]);
		// Schatten werden rosé statt grau
		out.set(Relief.red(v) * bright * (0.66 + 0.42 * diffuse), Relief.green(v) * bright * (0.44 + 0.68 * diffuse), Relief.blue(v) * bright * (0.54 + 0.56 * diffuse));
		double gloss = Relief.gloss(v);
		if (gloss > 0.01) {
			double hz = pre[2] + 1;
			double s = Math.max(0, (nx * pre[0] + ny * pre[1] + nz * hz) / Math.sqrt(pre[0] * pre[0] + pre[1] * pre[1] + hz * hz));
			s *= s;
			s *= s;
			s *= s;
			s *= s;
			double band = along - pre[3];
			double sweep = pre[4] / (1 + band * band * 90);
			out.add(0xffe9c0, gloss * (0.22 * s + 0.55 * sweep * sweep));
		}
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Büttenpapier mit Sonne, Goldring und Wellenmuster. */
	private static void paper(Relief.Brush b, double x, double y, double px) {
		sheet(b, x, y);
		double dx = x - SUN_X;
		double dy = y - SUN_Y;
		double r = Math.sqrt(dx * dx + dy * dy);
		b.color.mix(0xffb7a0, 0.40 * Art.smooth(0.30, 0, r - SUN_R));
		double on = Art.cover(r - SUN_R, px);
		if (on > 0) {
			double grain = Art.fbm(x * 60, y * 9, 3, 12);
			double v = (dy + 0.25 * dx) / SUN_R * 0.5 + 0.5;
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			b.color.ramp(SUN, v + 0.07 * (grain - 0.5));
			b.color.mul(0.97 + 0.06 * grain);
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
		}
		// feiner Goldring, nach unten offen
		double ring = Math.abs(r - SUN_R - 0.032);
		b.lay(Art.cover(ring - 0.0026, px), GOLD, 1, 0, 0, 0.0026 - ring);
		waves(b, x, y, px);
		frame(b, x, y, px);
	}

	private static void sheet(Relief.Brush b, double x, double y) {
		b.color.ramp(PAPER, y / HEIGHT * 0.95 + 0.05 * (x - 0.5));
		double pulp = Art.fbm(x * 7, y * 7, 3, 3);
		double fibre = Art.noise(x * 40 + 6 * pulp, y * 190, 4) * Art.noise(x * 210, y * 36 + 6 * pulp, 5);
		b.color.mul(0.975 + 0.05 * pulp);
		b.color.mix(0xffffff, 0.35 * Art.smooth(0.55, 0.85, fibre));
		b.h = 0.0010 * fibre + 0.004 * pulp;
	}

	private static void frame(Relief.Brush b, double x, double y, double px) {
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		double line = Math.abs(edge - 0.034);
		b.lay(Art.cover(line - 0.0036, px), GOLD, 1, 0, 0, 0.0036 - line);
		b.lay(Art.cover(Math.abs(edge - 0.045) - 0.0010, px) * 0.8, GOLD, 0.9, 0, 0, 0);
	}

	/** Seigaiha: Reihen übereinandergreifender Wellenbögen, nach unten dichter gefärbt. */
	private static void waves(Relief.Brush b, double x, double y, double px) {
		double size = 0.125;
		double top = 1.215 + 0.045 * Math.sin(x * 5.2 + 0.6);
		if (y < top - 0.13) {
			return;
		}
		double step = size * 0.5;
		// die unterste Reihe liegt vorn: von dort nach oben suchen, welcher Kreis zuerst trifft
		int from = (int) Math.ceil((y + size - 1.0) / step);
		for (int row = from; row >= 0; row--) {
			double cy = 1.0 + row * step;
			double shift = (row & 1) * size;
			double cx = Math.rint((x - shift) / (2 * size)) * 2 * size + shift;
			double dx = x - cx;
			double dy = y - cy;
			double r = Math.sqrt(dx * dx + dy * dy);
			if (r > size + px) {
				continue;
			}
			if (cy - size * 0.35 < 1.17 + 0.045 * Math.sin(cx * 5.2 + 0.6)) {
				return;
			}
			double deep = Art.clamp01((cy - 1.15) / 0.5);
			double q = r / size;
			double on = Art.cover(r - size, px);
			b.color.mul(1 - 0.10 * Art.smooth(size + 0.01, size, r) * (1 - on));
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			// Farbbänder von Rosé nach Beere
			b.color.set(0xf7b9c0).mix(0xc4274f, 0.95 * Math.pow(deep, 0.8)).mix(0xffe9e4, (0.50 * (1 - Art.smooth(0.0, 1.0, q)) + 0.06) * (1 - 0.45 * deep));
			b.color.mul(0.94 + 0.10 * q);
			double line = 1;
			for (double at = 0.28; at < 1.05; at += 0.235) {
				line = Math.min(line, Math.abs(q - at) * size - (at > 0.95 ? 0.0032 : 0.0017));
			}
			line = Math.min(line, Math.abs(size - r - 0.0016) - 0.0026);
			double gold = Art.cover(line, px);
			b.color.mix(GOLD, gold);
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
			b.surface(on, gold, 0, 0, 0.004 * Math.sqrt(Math.max(0, 1 - q * q)) + 0.0012 * gold);
			if (on >= 1) {
				return;
			}
		}
	}

	/** Bögen als Linienzüge (Catmull-Rom), je Punkt x, y, Dicke. */
	private static double[][] lines() {
		double[][] all = new double[BOUGHS.length][];
		int fine = 10;
		for (int b = 0; b < all.length; b++) {
			double[] q = BOUGHS[b];
			int n = q.length / 3;
			double[] line = new double[((n - 1) * fine + 1) * 3];
			for (int i = 0; i <= (n - 1) * fine; i++) {
				int s = Math.min(i / fine, n - 2);
				double f = i / (double) fine - s;
				for (int k = 0; k < 3; k++) {
					double p1 = q[s * 3 + k];
					double p2 = q[s * 3 + 3 + k];
					double p0 = s > 0 ? q[s * 3 - 3 + k] : 2 * p1 - p2;
					double p3 = s + 2 < n ? q[s * 3 + 6 + k] : 2 * p2 - p1;
					line[i * 3 + k] = 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
				}
			}
			all[b] = line;
		}
		return all;
	}

	private static double boughDistance(double x, double y) {
		double best = 9;
		for (double[] l : LINES) {
			for (int i = 0; i + 5 < l.length; i += 3) {
				best = Math.min(best, Art.segment(x, y, l[i], l[i + 1], l[i + 3], l[i + 4]) - l[i + 2]);
			}
		}
		for (int i = 0; i < BUDS.length; i += 4) {
			double dx = x - BUDS[i];
			double dy = y - BUDS[i + 1];
			best = Math.min(best, Math.sqrt(dx * dx + dy * dy) - BUDS[i + 2] * 0.7);
		}
		return best;
	}

	private static void boughShade(Relief.Brush b, double x, double y, double px) {
		b.alpha = Art.smooth(0.016, -0.016, boughDistance(x, y));
	}

	/** Ast mit Rinde und Knospen. */
	private static void bough(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		for (int n = LINES.length - 1; n >= 0; n--) {
			double[] l = LINES[n];
			double best = 9;
			double side = 0;
			double thick = 1;
			double run = 0;
			double ux = 0;
			double uy = 0;
			for (int i = 0; i + 5 < l.length; i += 3) {
				if (Math.abs(x - l[i]) > 0.13 || Math.abs(y - l[i + 1]) > 0.13) {
					continue;
				}
				double ex = l[i + 3] - l[i];
				double ey = l[i + 4] - l[i + 1];
				double len = Math.sqrt(ex * ex + ey * ey);
				double f = Art.clamp01(((x - l[i]) * ex + (y - l[i + 1]) * ey) / (len * len));
				double dx = x - l[i] - ex * f;
				double dy = y - l[i + 1] - ey * f;
				double w = Art.mix(l[i + 2], l[i + 5], f);
				double d = Math.sqrt(dx * dx + dy * dy) - w;
				if (d < best) {
					best = d;
					ux = ex / len;
					uy = ey / len;
					side = (-dx * uy + dy * ux) / w;
					thick = w;
					run = (i / 3 + f) * 0.022;
				}
			}
			if (best > 0.012) {
				continue;
			}
			// knorriger Umriss
			double lump = Art.fbm(x * 26, y * 26, 3, 31 + n);
			double d = best + 0.30 * thick * (lump - 0.62);
			double on = Art.cover(d, px);
			if (on <= 0 && (b.alpha > 0 || d > 3 * px)) {
				continue;
			}
			double q = Math.max(-1, Math.min(1, side));
			double round = Math.sqrt(1 - q * q);
			// Kirschrinde: feine Querbänder, dazu Längsrisse
			double wrap = run + 0.35 * thick * round * 0.6;
			double band = Art.noise(wrap * 210, q * 2.2 + 9 * n, 33);
			double pore = Art.smooth(0.66, 0.80, Art.noise(wrap * 330, q * 4 + 5, 34));
			double crack = Art.smooth(0.70, 0.86, Art.fbm(run * 26, q * 7 + 3 * n, 3, 35));
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			b.color.ramp(BARK, 0.20 + 0.40 * round + 0.40 * (band - 0.5) + 0.25 * (lump - 0.5));
			b.color.mix(0xc08a78, 0.50 * pore * round);
			b.color.mul(1 - 0.55 * crack);
			// Licht streift die Oberseite
			double rim = Art.smooth(0.55, 0.95, uy * ux < 0 ? -q * Math.signum(ux) : q * 0.5);
			b.color.mix(0xe39a86, 0.45 * rim * Art.smooth(-0.0005, -0.0035, d));
			b.color.set(b.alpha > 0 ? Art.mix(kr, b.color.r, on) : b.color.r, b.alpha > 0 ? Art.mix(kg, b.color.g, on) : b.color.g, b.alpha > 0 ? Art.mix(kb, b.color.b, on) : b.color.b);
			b.alpha = Math.max(b.alpha, on);
			b.surface(b.alpha > on ? on : 1, 0.10, -uy * q * 0.85, ux * q * 0.85, 0.0010 * band + 0.0012 * pore - 0.0022 * crack);
		}
		for (int i = 0; i < BUDS.length; i += 4) {
			bud(b, x - BUDS[i], y - BUDS[i + 1], BUDS[i + 2], BUDS[i + 3], px);
		}
	}

	/** Knospe: dunkler Kelch, darin eingerollte Blätter. */
	private static void bud(Relief.Brush b, double x, double y, double size, double dir, double px) {
		double a = (x * Math.cos(dir) + y * Math.sin(dir)) / size;
		double c = (-x * Math.sin(dir) + y * Math.cos(dir)) / size;
		if (Math.abs(a) > 1.4 || Math.abs(c) > 1) {
			return;
		}
		double w = 0.62 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(a - 0.15) / 0.95, 2.2)));
		double d = (Math.abs(c) - w) * size * 0.8;
		double on = Art.cover(d, px);
		if (on <= 0 && (b.alpha > 0 || d > 3 * px)) {
			return;
		}
		double kr = b.color.r;
		double kg = b.color.g;
		double kb = b.color.b;
		double q = Math.max(-1, Math.min(1, c / Math.max(w, 1e-3)));
		double roll = q + 0.55 * Math.sin(a * 2.4 + 0.4);
		b.color.ramp(PETAL, 0.24 + 0.34 * Art.smooth(-0.5, 0.8, a) + 0.22 * Math.sqrt(1 - q * q));
		b.color.mul(1 - 0.30 * Art.smooth(0.10, 0.0, Math.abs(roll)));
		double cup = Art.cover((a + 0.42 - 0.24 * Math.cos(q * 7.5)) * size, px);
		b.color.mix(0x5e2030, cup);
		b.color.mix(0xa8505a, cup * 0.4 * Art.smooth(0.3, 0.9, -q));
		if (b.alpha > on) {
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
		}
		b.alpha = Math.max(b.alpha, on);
		double nx = -Math.sin(dir) * q * 0.8;
		double ny = Math.cos(dir) * q * 0.8;
		b.surface(on, 0.12, nx, ny, 0);
	}

	/** Umriss eines Blütenblatts: Reichweite je Winkel zur Blattachse (Einheit: Blütenhalbmesser). */
	private static double lobe(double an, double notch) {
		double c = Math.cos(Math.min(1.5, Math.abs(an) * 1.95));
		return (0.30 + 0.70 * Math.pow(Math.max(0, c), 0.42)) * (1 - notch * Math.exp(-an * an / 0.0075));
	}

	private static double wrap(double an) {
		return an - Art.TAU * Math.rint(an / Art.TAU);
	}

	private static void bloomShade(Relief.Brush b, double x, double y, double px) {
		x /= UNIT;
		y /= UNIT;
		double an = Math.atan2(y, x);
		double step = Art.TAU / 5;
		double d = Math.sqrt(x * x + y * y) - lobe(wrap(an - Math.rint(an / step) * step), 0.06);
		b.alpha = Art.smooth(0.16, -0.18, d);
	}

	/** Blüte mit Halbmesser 1: fünf Blätter wie ein Windrad, Staubfäden mit goldenen Beuteln. */
	private static void bloom(Relief.Brush b, double x, double y, double px, int seed) {
		double r = Math.sqrt(x * x + y * y);
		double an = Math.atan2(y, x);
		double step = Art.TAU / 5;
		b.alpha = 0;
		// drei Blätter kommen in Frage, das im Uhrzeigersinn vordere liegt oben
		int mid = (int) Math.rint(an / step);
		for (int i = 1; i >= -1; i--) {
			int leaf = mid + i;
			int id = Math.floorMod(leaf, 5);
			double grow = 0.94 + 0.06 * Art.rnd(id, 1, seed);
			double off = wrap(an - leaf * step - 0.10 * (Art.rnd(id, 2, seed) - 0.5));
			if (Math.abs(off) > 0.86) {
				continue;
			}
			double wavy = 0.022 * Math.sin(off * 13 + id * 2 + seed) + 0.010 * Math.sin(off * 31 + id);
			double edge = lobe(off, 0.10 + 0.05 * Art.rnd(id, 3, seed)) * grow + wavy * Art.smooth(0.2, 0.7, r);
			// Abstand quer zum Umriss statt entlang des Strahls
			double slope = (lobe(off + 0.02, 0.12) - lobe(off - 0.02, 0.12)) / 0.04;
			double d = (r - edge) * r / Math.sqrt(r * r + slope * slope + 1e-6);
			// Schatten aufs Blatt darunter
			if (b.alpha > 0) {
				double a = Art.smooth(0.085, -0.01, d);
				b.color.r *= 1 - 0.20 * a;
				b.color.g *= 1 - 0.42 * a;
				b.color.b *= 1 - 0.30 * a;
			}
			double on = Art.cover(d, px);
			// die Farbe reicht etwas über den Rand, sonst mischt sich beim weichen Abtasten Schwarz hinein
			if (on <= 0 && (b.alpha > 0 || d > 3 * px)) {
				continue;
			}
			double q = Art.clamp01(r / edge);
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			double tone = Math.pow(q, 0.72) * 1.04 + 0.05 * (Art.fbm(x * 5 + id, y * 5, 2, seed + 3) - 0.5);
			b.color.ramp(PETAL, tone);
			// Adern fächern sich zum Rand auf
			double line = vein(off, r, q, px, seed + id * 9);
			b.color.mix(0xdf5f90, 0.42 * line);
			double fold = Art.smooth(0.05, 0.0, Math.abs(off)) * Art.smooth(0.95, 0.3, q);
			b.color.mix(0xe26a94, 0.30 * fold);
			// heller, leicht aufgebogener Rand
			b.color.mix(0xffffff, 0.75 * Art.smooth(-0.035, -0.008, d));
			boolean first = b.alpha <= 0;
			if (!first) {
				b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
			}
			b.alpha = Math.max(b.alpha, on);
			// gewölbt: seitlich abfallend, zur Spitze hin aufgebogen
			double axis = an - off;
			double side = off * r * 1.5;
			double lift = -0.42 * Art.smooth(0.55, 1.0, q) + 0.40 * Art.smooth(0.55, 0.05, q);
			double nx = -Math.sin(axis) * side - Math.cos(axis) * -lift;
			double ny = Math.cos(axis) * side - Math.sin(axis) * -lift;
			b.surface(first ? 1 : on, 0.05, nx * 0.62, ny * 0.62, 0.0012 * Math.sin(off * 9 + id) * q);
		}
		if (r < 0.62) {
			heart(b, x, y, r, px, seed);
		}
	}

	/** Feine Adern vom Ansatz zum Rand, jede zweite kürzer. */
	private static double vein(double off, double r, double q, double px, int seed) {
		double bent = (off + 0.10 * (Art.noise(q * 2.5, 3.5, seed) - 0.5) * q) / 0.105;
		double k = Math.rint(bent);
		double away = Math.abs(bent - k + 0.35 * (Art.rnd((int) k, 1, seed) - 0.5)) * 0.105 * r;
		double end = 0.70 + 0.22 * Art.rnd((int) k, 2, seed);
		double start = ((int) k & 1) == 0 ? 0.12 : 0.42;
		return Art.cover(away - 0.0040 * (1.1 - q), px) * Art.smooth(start, start + 0.15, q) * Art.smooth(end, end - 0.25, q);
	}

	private static void heart(Relief.Brush b, double x, double y, double r, double px, int seed) {
		b.color.mix(0xb0144c, 0.80 * Art.smooth(0.24, 0.05, r));
		// erst alle Schatten, dann die Fäden
		for (int pass = 0; pass < 2; pass++) {
			for (int i = 0; i < 24; i++) {
				double an = (i + 0.6 * Art.rnd(i, 5, seed)) * Art.TAU / 24;
				double len = 0.24 + 0.24 * Art.rnd(i, 6, seed);
				double tx = Math.cos(an) * len;
				double ty = Math.sin(an) * len;
				double sx = pass == 0 ? x - 0.020 : x;
				double sy = pass == 0 ? y - 0.032 : y;
				double ex = sx - tx;
				double ey = sy - ty;
				if (sx * tx + sy * ty < -0.01 || ex * ex + ey * ey > 0.3) {
					continue; // auf der anderen Seite der Mitte
				}
				double line = Art.segment(sx, sy, tx * 0.12, ty * 0.12, tx, ty);
				double tip = Math.sqrt(ex * ex + ey * ey) - 0.030;
				if (pass == 0) {
					double a = 0.40 * Math.max(Art.smooth(0.016, 0.0, line), Art.smooth(0.022, -0.012, tip));
					b.color.r *= 1 - 0.5 * a;
					b.color.g *= 1 - a;
					b.color.b *= 1 - 0.8 * a;
					continue;
				}
				double on = Art.cover(line - 0.0065, px);
				b.lay(on, 0xffd9dc, 0.1, 0, 0, 0);
				double dot = Art.cover(tip, px);
				if (dot > 0) {
					b.color.mix(0xd98a1e, dot);
					b.color.mix(0xffdf83, dot * Art.smooth(-0.004, -0.022, tip + 0.35 * (ex + ey)));
					b.surface(dot, 0.55, ex * 18, ey * 18, 0);
				}
			}
		}
		double pistil = Art.cover(r - 0.040, px);
		b.lay(pistil, 0xe9c35a, 0.5, x * 14, y * 14, 0);
	}

	/** Umriss des losen Blatts: anders als in der Blüte läuft es zum Ansatz spitz zu. */
	private static double blade(double an) {
		double c = Math.max(0, Math.cos(Math.min(Math.PI / 2, Math.abs(an) * 1.85)));
		return Math.max(0.004, Math.pow(c, 0.55) * (1 - 0.17 * Math.exp(-an * an / 0.010)) * 0.97);
	}

	/** Einzelnes Blütenblatt, Länge 0,08; {@code blur} macht die Kante weich. */
	private static void leaf(Relief.Brush b, double x, double y, double px, double blur) {
		double sx = (x + 0.040) / 0.080;
		double sy = y / 0.080;
		double r = Math.sqrt(sx * sx + sy * sy);
		double off = Math.atan2(sy, sx);
		double edge = blade(off);
		// Abstand quer zum Umriss statt entlang des Strahls
		double slope = (blade(off + 0.02) - blade(off - 0.02)) / 0.04;
		double d = (r - edge) * r / Math.sqrt(r * r + slope * slope + 1e-6) * 0.080;
		b.alpha = blur > 0 ? Art.smooth(blur, -blur, d) : Art.cover(d, px);
		if (b.alpha <= 0 && d > Math.max(0.004, 3 * px)) {
			return;
		}
		double q = Art.clamp01(r / edge);
		b.color.ramp(PETAL, 0.28 + 0.72 * q);
		if (blur == 0) {
			b.color.mix(0xe5709a, 0.45 * vein(off, r, q, px / 0.080, 77));
			b.color.mix(0xffffff, 0.7 * Art.smooth(-0.0030, -0.0008, d) * Art.smooth(0.05, 0.45, r));
		}
		b.nx = -0.42 * Art.smooth(0.5, 1.0, q) + 0.2;
		b.ny = off * r * 0.9;
		b.gloss = 0.05;
	}

	/** Futter: Rosé mit feinem Wellenmuster. */
	private static void lining(Rgb out, double x, double y, double px) {
		out.set(0xf6b3bf).mix(0xcf4a68, y / HEIGHT * 0.8);
		double size = 0.1;
		double step = size * 0.5;
		for (int row = (int) Math.ceil((y + size) / step); row >= 0; row--) {
			double shift = (row & 1) * size;
			double dx = x - Math.rint((x - shift) / (2 * size)) * 2 * size - shift;
			double dy = y - row * step;
			double r = Math.sqrt(dx * dx + dy * dy);
			if (r <= size) {
				double q = r / size * 3;
				double line = Math.abs(q - Math.rint(q)) * size / 3;
				out.mix(0xffe6d8, 0.45 * Art.cover(line - 0.0016, px));
				return;
			}
		}
	}

	/** Flügel: Papier mit Sonne und Wellen, darauf ein Zweig mit großer Blüte. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		sheet(b, x, y);
		// der Flügel zeigt y gestaucht
		double v = y * 1.25;
		double dx = x - 0.40;
		double dy = v - 0.86;
		double r = Math.sqrt(dx * dx + dy * dy);
		double on = Art.cover(r - 0.40, px);
		if (on > 0) {
			double kr = b.color.r;
			double kg = b.color.g;
			double kb = b.color.b;
			b.color.ramp(SUN, dy / 0.8 + 0.5 + 0.06 * (Art.fbm(x * 60, y * 9, 3, 12) - 0.5));
			b.color.set(Art.mix(kr, b.color.r, on), Art.mix(kg, b.color.g, on), Art.mix(kb, b.color.b, on));
		}
		double ring = Math.abs(r - 0.435);
		b.lay(Art.cover(ring - 0.003, px), GOLD, 1, 0, 0, 0.003 - ring);
		waves(b, x, 0.88 + (v - 1.18) * 0.8, px);
		// der Ast von der Außenseite, so geschoben, dass die große Blüte mitten im Flügel sitzt
		double zoom = 0.90;
		double ax = 0.40 + (x - 0.46) * zoom;
		double ay = 0.815 + (v - 0.98) * zoom;
		double shade = 1 - 0.42 * Art.smooth(0.016, -0.016, boughDistance(ax - 0.022, ay - 0.034));
		b.color.set(b.color.r * (0.28 + 0.72 * shade), b.color.g * shade, b.color.b * (0.18 + 0.82 * shade));
		double kr = b.color.r;
		double kg = b.color.g;
		double kb = b.color.b;
		bough(b, ax, ay, px * zoom);
		b.color.set(Art.mix(kr, b.color.r, b.alpha), Art.mix(kg, b.color.g, b.alpha), Art.mix(kb, b.color.b, b.alpha));
		b.alpha = 1;
		for (int i = 0; i < BLOOM_COUNT; i++) {
			int o = i * 6;
			flower(b, (ax - BLOOMS[o]) / zoom, (ay - BLOOMS[o + 1]) / zoom, BLOOMS[o + 2] / zoom, BLOOMS[o + 3], 100 + i * 17, px);
		}
	}

	/** Eine Blüte samt Schatten fest ins Bild gemalt. */
	private static void flower(Relief.Brush b, double x, double y, double size, double turn, int seed, double px) {
		if (Math.abs(x) > size * 1.5 || Math.abs(y) > size * 1.5) {
			return;
		}
		double cos = Math.cos(turn);
		double sin = Math.sin(turn);
		double sx = (x - 0.10 * size) / size * UNIT;
		double sy = (y - 0.16 * size) / size * UNIT;
		double kr = b.color.r;
		double kg = b.color.g;
		double kb = b.color.b;
		double gloss = b.gloss;
		double nx = b.nx;
		double ny = b.ny;
		double h = b.h;
		bloomShade(b, sx * cos - sy * sin, sx * sin + sy * cos, px);
		double dark = 0.46 * b.alpha;
		kr *= 1 - 0.72 * dark;
		kg *= 1 - dark;
		kb *= 1 - 0.82 * dark;
		bloom(b, (x * cos - y * sin) / size, (x * sin + y * cos) / size, px / size, seed);
		double a = b.alpha;
		double ax = b.nx * cos + b.ny * sin;
		double ay = b.ny * cos - b.nx * sin;
		b.color.set(Art.mix(kr, b.color.r, a), Art.mix(kg, b.color.g, a), Art.mix(kb, b.color.b, a));
		b.gloss = Art.mix(gloss, b.gloss, a);
		b.nx = Art.mix(nx, ax, a);
		b.ny = Art.mix(ny, ay, a);
		b.h = Art.mix(h, b.h, a);
		b.alpha = 1;
	}
}
