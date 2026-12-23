package dev.salamiclient.capes.art;

/**
 * Magma: ein Lavafall stürzt zwischen sechseckigen Basaltsäulen in einen glühenden See. Oben kommt
 * der Strom über die Hochfläche, unten treiben Krustenschollen auf den Betrachter zu; in den Rissen
 * der Säulen läuft Glut nach außen. Säulen und Krusten sind einmal gemalte {@link Relief}s.
 */
final class MagmaCape extends CapeDesign {
	/** Schrägblick: Tiefe z zählt {@link #K} nach unten, Höhe nach oben; am Fuß des Falls ist z = 0. */
	private static final double K = 0.55;
	private static final double FOOT = 1.00;
	private static final double DROP = 0.52;
	private static final double LIP = FOOT - DROP;
	private static final double CX = 0.47;

	/** Säulen: Umkreis, Abstände, Raster. */
	private static final double R = 0.070;
	private static final double SX = 1.5 * R;
	private static final double SZ = 1.7320508 * R;
	private static final double IN = 0.8660254 * R - 0.0022;
	private static final int COLS = 13;
	private static final int ROWS = 26;
	private static final int BACK = 14;
	private static final double[] HIGH = new double[COLS * ROWS];

	/** Wiederholung der Kruste in Fließrichtung und der Fallsträhnen. */
	private static final double CRUST = 0.75;
	private static final double STRAND = 1.0;

	private static final int[] ROCK = {0x04060a, 0x0c1119, 0x18202b, 0x2d3947};
	private static final int[] HEAT = {0x0d0506, 0x2a0605, 0x6e0c03, 0xb91d02, 0xf04a05, 0xff7d10, 0xffb02a, 0xffd964, 0xfff4bf};
	/** Glutfarben 0..1 in 512 Stufen, je drei Werte. */
	private static final float[] GLOW = new float[513 * 3];

	static {
		Rgb c = new Rgb();
		for (int i = 0; i <= 512; i++) {
			c.ramp(HEAT, i / 512.0);
			GLOW[i * 3] = (float) c.r;
			GLOW[i * 3 + 1] = (float) c.g;
			GLOW[i * 3 + 2] = (float) c.b;
		}
		for (int row = 0; row < ROWS; row++) {
			for (int col = 0; col < COLS; col++) {
				HIGH[row * COLS + col] = high(col, row);
			}
		}
	}

	private final Relief scene = new Relief(0, 0, 1, HEIGHT, MagmaCape::scene);
	private final Relief crust = new Relief(0, 0, 1, CRUST + 0.05, MagmaCape::crust);
	private final Relief strand = new Relief(0, 0, 1, STRAND + 0.05, MagmaCape::strand);
	private final Relief plates = new Relief(-0.2, 0, 1, HEIGHT, MagmaCape::plates);
	private final Drift embers = new Drift(14, 91, 0.0022, 0.0055, 0.06, true);

	MagmaCape() {
		super("magma", 48, 75);
	}

	private static double columnX(int col) {
		return CX + (col - 6) * SX;
	}

	private static double columnZ(int col, int row) {
		return (row - BACK + ((col & 1) == 0 ? 0.0 : 0.5)) * SZ;
	}

	/** Halbe Breite des Stroms oben, des Sees unten. */
	private static double shore(double z) {
		return z < 0 ? 0.115 + 0.05 * Math.sin(z * 5.2) * Math.min(1, -z * 3) : 0.115 + 0.40 * Math.sqrt(z);
	}

	/** Höhe einer Säule über dem See; negativ = hier fließt Lava. */
	private static double high(int col, int row) {
		double x = columnX(col);
		double z = columnZ(col, row);
		double off = Math.abs(x - CX) - shore(z);
		double pick = Art.rnd(col, row, 5);
		if (z < -0.03) {
			if (off < 0.02) {
				return DROP - 0.012; // Bett des Stroms
			}
			return DROP + 0.025 + 0.30 * Math.max(0, off) + 0.085 * pick;
		}
		if (off < 0) {
			// einzelne Stümpfe im See, nicht vor dem Fall
			return pick < 0.17 && Math.abs(x - CX) > 0.12 || pick < 0.10 && z > 0.6 ? 0.025 + 0.06 * Art.rnd(col, row, 6) : -1;
		}
		double wall = 0.10 + 1.25 * off + 0.13 * pick;
		return Math.min(wall, DROP + 0.05 + 0.10 * pick) * (0.45 + 0.55 * Art.smooth(1.15, 0.2, z)) + 0.02;
	}

	@Override
	protected double[] prepare(double t) {
		double[] d = embers.at(t);
		for (int o = 0; o < d.length; o += Drift.STRIDE) {
			// aus dem See heraus, oben verglühen sie
			d[o] = CX + (d[o] - 0.4) * (0.45 + 0.35 * d[o + 1]);
			d[o + 3] = Art.smooth(0.05, 0.8, d[o + 1]) * Art.smooth(1.6, 1.4, d[o + 1]) * (0.75 + 0.25 * Math.sin(d[o + 3] * 2));
		}
		return d;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face != OUTSIDE) {
			rock(out, plates.at(x, y, px), t);
			return;
		}
		long v = scene.at(x, y, px);
		double solid = Relief.alpha(v);
		if (solid < 1) {
			lava(out, x, y, t, px);
			if (solid > 0) {
				double r = out.r;
				double g = out.g;
				double b = out.b;
				rock(out, v, t);
				out.set(Art.mix(r, out.r, solid), Art.mix(g, out.g, solid), Art.mix(b, out.b, solid));
			}
		} else {
			rock(out, v, t);
		}
		for (int o = 0; o < pre.length; o += Drift.STRIDE) {
			double dy = y - pre[o + 1];
			if (dy > 0.03 || dy < -0.03) {
				continue;
			}
			double dx = x - pre[o];
			double size = pre[o + 2];
			double q = (dx * dx + dy * dy * 0.5) / (size * size);
			if (q < 24) {
				double k = pre[o + 3];
				out.add(0xffc860, Art.cover((Math.sqrt(q) - 1) * size, px) * k);
				out.add(0xff5a10, 0.45 * Math.exp(-q * 0.22) * k);
			}
		}
	}

	/** Basalt im flackernden Schein der Lava; {@code gloss} = Glut im Riss, {@code nx} = Abstand für den Puls. */
	private static void rock(Rgb out, long v, double t) {
		double away = Relief.nx(v);
		double wave = 0.5 + 0.5 * Math.sin(Art.TAU * (away * 1.6 - t));
		double lit = Relief.extra(v) * (0.80 + 0.34 * wave);
		out.set(Relief.red(v) + 1.05 * lit, Relief.green(v) + (0.17 + 0.28 * lit) * lit, Relief.blue(v) + 0.10 * lit * lit);
		double crack = Relief.gloss(v);
		if (crack > 0.004) {
			double heat = crack * (0.34 + 0.66 * wave * wave);
			glow(out, 0.10 + 0.80 * heat, Art.clamp01(crack * 2.2) * (0.35 + 0.65 * wave));
		}
	}

	private static void glow(Rgb out, double heat, double a) {
		int i = (int) (Art.clamp01(heat) * 512) * 3;
		out.r += (GLOW[i] - out.r) * a;
		out.g += (GLOW[i + 1] - out.g) * a;
		out.b += (GLOW[i + 2] - out.b) * a;
	}

	private void lava(Rgb out, double x, double y, double t, double px) {
		double dx = x - CX;
		double heat;
		// der Fall wölbt sich nach vorn und spritzt am Fuß auf
		double foot = FOOT + Math.max(0, 0.030 * (1 - dx * dx * 38));
		if (y < LIP) {
			// Strom auf der Hochfläche
			double z = (y - LIP) / K;
			double c = Relief.extra(flow(crust, 0.5 + dx * 0.9, z, t, CRUST, px));
			double side = Math.abs(dx) / shore(z);
			heat = c * (1.0 + 0.10 * z) + 0.10 - 0.16 * side * side + 0.34 * Math.exp(z / 0.05);
		} else if (y < foot) {
			double fall = (y - LIP) / (foot - LIP);
			double wide = 1 / (0.135 + 0.05 * fall * fall);
			double u = dx * wide;
			// nahe und ferne Strähnen fallen verschieden schnell; oben biegen sie über die Kante
			double run = fall * (0.55 + 0.25 * fall);
			double a = Relief.extra(flow(strand, 0.5 + u * 0.26, run, t * 2, STRAND, px));
			double b = Relief.extra(flow(strand, 0.5 - u * 0.17 + 0.2, run * 0.8 + 0.37, t, STRAND, px));
			heat = 0.30 + 0.52 * a + 0.34 * b - 0.30 * u * u * u * u + 0.26 * Math.exp(-fall / 0.07) + 0.34 * Math.exp((fall - 1) / 0.09);
		} else {
			double z = (y - FOOT) / K;
			double c = Relief.extra(flow(crust, 0.5 + dx / (0.75 + 0.75 * z), z * 0.8 + 0.2, t, CRUST, px));
			double hot = Math.exp(-(z * z * 16 + dx * dx * 26));
			heat = c * (1.04 - 0.16 * z) + 0.62 * hot + 0.55 * Math.exp((foot - y) / 0.014) * Math.max(0, 1 - dx * dx * 26);
		}
		glow(out, heat, 1);
	}

	/** Kachel {@code r}, um {@code t} Wiederholungen in Fließrichtung geschoben. */
	private static long flow(Relief r, double u, double v, double t, double period, double px) {
		double p = v / period - t;
		return r.soft(Math.max(0.01, Math.min(0.99, u)), (p - Math.floor(p)) * period + 0.01, px);
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Krustenschollen mit glühenden Fugen; wiederholt sich in y nach {@link #CRUST}. */
	private static void crust(Relief.Brush b, double x, double y, double px) {
		y -= 0.01;
		int n = 6;
		double cell = CRUST / n;
		double sy = y / cell;
		double wx = x / cell * 0.8 + 0.40 * (Art.noise(x * 16, sy * 2, 0, n * 2, 11) - 0.5) + 0.16 * (Art.noise(x * 48, sy * 6, 0, n * 6, 12) - 0.5);
		double wy = sy + 0.40 * (Art.noise(x * 16 + 50, sy * 2, 0, n * 2, 13) - 0.5) + 0.16 * (Art.noise(x * 48 + 50, sy * 6, 0, n * 6, 14) - 0.5);
		int ix = (int) Math.floor(wx);
		int iy = (int) Math.floor(wy);
		double d1 = 9;
		double d2 = 9;
		double size = 0;
		double tone = 0;
		for (int oy = -1; oy <= 1; oy++) {
			for (int ox = -1; ox <= 1; ox++) {
				int kx = ix + ox;
				int ky = Math.floorMod(iy + oy, n);
				double ex = kx + 0.06 + 0.88 * Art.rnd(kx, ky, 15) - wx;
				double ey = iy + oy + 0.06 + 0.88 * Art.rnd(kx, ky, 16) - wy;
				double d = Math.sqrt(ex * ex + ey * ey);
				if (d < d1) {
					d2 = d1;
					d1 = d;
					size = Art.rnd(kx, ky, 17);
					tone = Art.rnd(kx, ky, 18);
				} else if (d < d2) {
					d2 = d;
				}
			}
		}
		double seam = (d2 - d1) * 0.5;
		double melt = 0.5 * Art.noise(x * 22, sy * 2, 0, n * 2, 19) + 0.3 * Art.noise(x * 60, sy * 5, 0, n * 5, 20) + 0.2 * Art.noise(x * 130, sy * 12, 0, n * 12, 21);
		double molten = 0.50 + 0.26 * melt;
		// manche Zellen sind offen, die anderen tragen eine Scholle
		double gap = 0.035 + 0.075 * size;
		double plate = size > 0.90 ? 0 : Art.cover((gap - seam) * cell, px);
		double inside = Art.smooth(gap, gap + 0.22, seam);
		double fine = Art.noise(x * 90, sy * 8, 0, n * 8, 22);
		double skin = 0.36 - 0.29 * inside + 0.07 * tone * melt + 0.08 * (fine - 0.5);
		// Haarrisse in der Scholle
		double hair = Math.abs(Art.noise(x * 34 + 9, sy * 3, 0, n * 3, 23) - 0.5);
		skin += 0.24 * Art.smooth(0.030, 0.0, hair) * inside;
		b.extra = Art.mix(molten + 0.18 * Art.smooth(gap, 0, seam), skin, plate);
	}

	/** Strähnen des Lavafalls; wiederholt sich in y nach {@link #STRAND}. */
	private static void strand(Relief.Brush b, double x, double y, double px) {
		y -= 0.01;
		double wx = x + 0.030 * (Art.noise(x * 7, y * 4, 0, 4, 31) - 0.5);
		double wide = Art.noise(wx * 26, y * 3, 0, 3, 32);
		double mid = Art.noise(wx * 64, y * 5, 0, 5, 33);
		double fine = Art.noise(wx * 170, y * 9, 0, 9, 34);
		double v = 0.52 * wide + 0.32 * mid + 0.16 * fine;
		double skin = Art.smooth(0.52, 0.30, Art.noise(wx * 34 + 30, y * 6, 0, 6, 35)) * Art.smooth(0.3, 0.6, mid);
		b.extra = Art.clamp01(Art.smooth(0.16, 0.80, v) - 0.55 * skin);
	}

	private static void scene(Relief.Brush b, double x, double y, double px) {
		int n = px < 0.002 ? 2 : 1;
		double r = 0;
		double g = 0;
		double bl = 0;
		double gloss = 0;
		double extra = 0;
		double away = 0;
		int solid = 0;
		for (int j = 0; j < n; j++) {
			for (int i = 0; i < n; i++) {
				b.color.set(0, 0, 0);
				b.gloss = b.extra = b.nx = 0;
				if (columns(b, x + ((i + 0.5) / n - 0.5) * px, y + ((j + 0.5) / n - 0.5) * px, px)) {
					solid++;
					r += b.color.r;
					g += b.color.g;
					bl += b.color.b;
					gloss += b.gloss;
					extra += b.extra;
					away += b.nx;
				}
			}
		}
		b.alpha = solid / (double) (n * n);
		double k = solid == 0 ? 0 : 1.0 / solid;
		b.color.set(r * k, g * k, bl * k);
		b.gloss = gloss * k;
		b.extra = extra * k;
		b.nx = away * k;
	}

	/** Vorderste Säule am Punkt malen; {@code false} = dort liegt Lava offen. */
	private static boolean columns(Relief.Brush b, double x, double y, double px) {
		// Lava, die der Blick hier trifft
		double front;
		if (y >= FOOT) {
			front = (y - FOOT) / K;
		} else if (y >= LIP) {
			double fall = (y - LIP) / DROP;
			double wide = 0.122 + 0.045 * fall * fall + 0.022 * (Art.noise(y * 9, x > CX ? 3 : 8, 41) - 0.5) + 0.008 * (Art.noise(y * 40, x > CX ? 3 : 8, 42) - 0.5);
			front = Math.abs(x - CX) < wide ? 0.0 : -9;
		} else {
			front = Math.abs(x - CX) < Math.min(0.16, 0.124 + 0.10 * (LIP - y)) + 0.012 * (Art.noise(y * 30, 6, 43) - 0.5) ? (y - LIP) / K : -9;
		}
		int near = (int) Math.floor((x - CX) / SX + 6);
		int hit = -1;
		double hitTop = 0;
		boolean top = false;
		for (int col = Math.max(0, near - 1); col <= Math.min(COLS - 1, near + 2); col++) {
			double dx = Math.abs(x - columnX(col));
			if (dx >= R - 0.0025) {
				continue;
			}
			double lead = Math.min(IN, (R - 0.0025 - dx) * 1.7320508);
			for (int row = 0; row < ROWS; row++) {
				double h = HIGH[row * COLS + col];
				if (h < 0) {
					continue;
				}
				double z = columnZ(col, row);
				double dz = (y - FOOT + h) / K - z;
				if (Math.abs(dz) <= lead) {
					if (z + dz > front) {
						front = z + dz;
						hit = row * COLS + col;
						hitTop = dz;
						top = true;
					}
				} else if (dz > lead && z + lead > front && FOOT + K * (z + lead) - y >= 0) {
					front = z + lead;
					hit = row * COLS + col;
					top = false;
				}
			}
		}
		if (hit < 0) {
			if (y < FOOT && front < -8) {
				// Spalt zwischen den Säulen
				b.color.set(0x040304);
				b.gloss = 0;
				b.extra = 0.10 * Math.exp(-Math.abs(x - CX) / 0.2);
				return true;
			}
			return false;
		}
		paint(b, x, y, px, hit, front, hitTop, top);
		return true;
	}

	private static void paint(Relief.Brush b, double x, double y, double px, int hit, double z, double dz, boolean top) {
		int col = hit % COLS;
		int row = hit / COLS;
		double h = HIGH[hit];
		double dx = x - columnX(col);
		double level = FOOT + K * z - y;
		double pick = Art.rnd(col, row, 51);
		double toFall = Math.sqrt((x - CX) * (x - CX) + z * z * 0.8);
		// Nähe zur Lava daneben: unten der See, hinten auch der Strom auf der Hochfläche
		double up = Math.exp(-Math.max(0, level) / 0.075) + (z < -0.02 ? Math.exp(-Math.abs(level - DROP) / 0.075) : 0);
		double open = Math.abs(x - CX) - shore(z);
		double pool = Math.exp(-Math.max(0, open) / 0.13);
		double lit;
		if (top) {
			double grain = Art.fbm(x * 38, z * 38, 4, 52);
			double pits = Art.smooth(0.70, 0.80, Art.noise(x * 150, z * 150, 53));
			double rim = IN - Math.max(Math.abs(dz), Math.abs(dx) * 0.8660254 + Math.abs(dz) * 0.5);
			b.color.ramp(ROCK, 0.42 + 0.30 * pick + 0.42 * (grain - 0.4));
			b.color.mul(1 - 0.45 * pits);
			// Kante: oben kühl, zur Lava hin heiß
			double bevel = Art.smooth(0.0075, 0.0015, rim);
			b.color.mix(0x7d8b9c, bevel * (dz < 0 ? 0.18 : 0.42));
			double toward = dx * (x > CX ? -1 : 1) / R;
			lit = 0.05 * pool + 0.46 * Math.exp(-toFall / 0.20) + bevel * (0.12 + 0.85 * Math.max(0, toward)) * Math.exp(-toFall / 0.40);
			// Risse in der Deckplatte, in einem Teil der Säulen glühend
			double wx = x * 21 + 1.1 * (Art.noise(x * 26, z * 26, 54) - 0.5) + pick * 9;
			double wz = z * 21 + 1.1 * (Art.noise(x * 26 + 9, z * 26, 55) - 0.5);
			double crack = crack(wx, wz, 56) / 21;
			double hot = Art.smooth(0.50, 0.62, Art.rnd(col, row, 57)) * Math.exp(-Math.max(0, open) / 0.30);
			b.color.mul(1 - 0.75 * Art.smooth(0.0030, 0.0004, crack));
			b.gloss = hot * (Art.smooth(0.0034, 0.0006, crack) * 0.95 + 0.20 * Art.smooth(0.014, 0, crack));
			lit += hot * 0.12 * Art.smooth(0.022, 0, crack);
		} else {
			// Seitenflächen: links, vorn, rechts
			double edge = Math.abs(Math.abs(dx) - R / 2);
			int side = dx < -R / 2 ? -1 : dx > R / 2 ? 1 : 0;
			double grain = Art.fbm(x * 60 + side * 7, level * 22 + pick * 30, 4, 58);
			double tone = side == 0 ? 0.36 : side < 0 ? 0.50 : 0.16;
			b.color.ramp(ROCK, tone + 0.16 * pick + 0.36 * (grain - 0.45));
			// Querfugen in unregelmäßigen Abständen
			double seg = level / 0.095 + pick * 5 + 0.05 * Math.sin(dx * 60);
			double joint = Math.abs(seg - Math.rint(seg)) * 0.095;
			b.color.mul(0.84 + 0.30 * Art.rnd(hit, (int) Math.floor(seg + 0.5), 59));
			b.color.mul(1 - 0.70 * Art.smooth(0.0032, 0.0006, joint));
			b.color.mix(0x7d8b9c, 0.22 * Art.smooth(0.0030, 0.0008, edge) + 0.40 * Art.smooth(0.0050, 0.0010, h - level));
			// nach unten verschluckt es das kühle Licht, dafür leuchtet die Lava herauf
			b.color.mul(0.40 + 0.60 * Art.smooth(0.30, 0.0, h - level));
			double facing = side == 0 ? 0.62 : side * (x - CX) < 0 ? 1.0 : 0.16;
			lit = facing * (0.95 * up * pool + 1.05 * Math.exp(-toFall / 0.15) + 0.05 * pool) * (0.72 + 0.5 * grain);
			lit += 0.55 * facing * Art.smooth(0.0034, 0.0008, edge) * Math.exp(-toFall / 0.35);
			lit *= 1 - 0.55 * Art.smooth(0.0032, 0.0006, joint);
			double hot = Art.smooth(0.55, 0.7, Art.rnd(hit, (int) Math.rint(seg), 60)) * Math.exp(-Math.max(0, open) / 0.22);
			b.gloss = hot * 0.8 * Art.smooth(0.0026, 0.0006, joint);
		}
		// hinten verschwindet alles im Rauch, unten vorn im Dunkel
		double back = Art.smooth(-0.15, -1.0, z);
		b.color.mul(1 - 0.55 * back).add(0x4a0f08, 0.26 * back);
		b.color.mul(1 - 0.35 * Art.smooth(0.55, 1.1, z));
		b.extra = Art.clamp01(lit);
		b.nx = Math.min(0.94, toFall) - 0.02;
	}

	/** Abstand zur nächsten Fuge eines unregelmäßigen Zellmusters. */
	private static double crack(double x, double y, int seed) {
		int ix = (int) Math.floor(x);
		int iy = (int) Math.floor(y);
		double d1 = 9;
		double d2 = 9;
		for (int oy = -1; oy <= 1; oy++) {
			for (int ox = -1; ox <= 1; ox++) {
				double ex = ix + ox + 0.1 + 0.8 * Art.rnd(ix + ox, iy + oy, seed) - x;
				double ey = iy + oy + 0.1 + 0.8 * Art.rnd(ix + ox, iy + oy, seed + 100) - y;
				double d = Math.sqrt(ex * ex + ey * ey);
				if (d < d1) {
					d2 = d1;
					d1 = d;
				} else if (d < d2) {
					d2 = d;
				}
			}
		}
		return (d2 - d1) * 0.5;
	}

	/** Innenseite und Flügel: Basaltpflaster von oben, Glut in den Fugen. */
	private static void plates(Relief.Brush b, double x, double y, double px) {
		double r = 0.105;
		double sx = 1.5 * r;
		double sy = 1.7320508 * r;
		double best = -9;
		int id = 0;
		int c0 = (int) Math.floor(x / sx);
		for (int c = c0; c <= c0 + 1; c++) {
			double off = (c & 1) == 0 ? 0 : 0.5;
			int row = (int) Math.rint(y / sy - off);
			double dx = Math.abs(x - c * sx);
			double dy = Math.abs(y - (row + off) * sy);
			double in = 0.8660254 * r - Math.max(dy, dx * 0.8660254 + dy * 0.5);
			if (in > best) {
				best = in;
				id = Art.hash(c, row, 71);
			}
		}
		double pick = (id >>> 8 & 255) / 255.0;
		double grain = Art.fbm(x * 30, y * 30, 4, 72);
		b.color.ramp(ROCK, 0.25 + 0.34 * pick + 0.45 * (grain - 0.4));
		// ein glühender Streifen zieht sich schräg durchs Pflaster
		double band = x - 0.45 - 0.16 * Math.sin(y * 3.1 + 0.6);
		double hot = Math.exp(-band * band / 0.045);
		double gap = 0.0040 + 0.0055 * hot;
		b.color.mix(0x7d8b9c, 0.40 * Art.smooth(0.011, 0.002, best - gap));
		double seam = Art.cover(best - gap, px);
		b.color.mix(0x050304, seam);
		b.gloss = seam * (0.12 + 0.88 * hot);
		b.extra = hot * 0.42 * Math.exp(-Math.max(0, best - gap) / 0.018) * (0.7 + 0.6 * grain) * (1 - seam);
		b.nx = Math.min(0.9, Math.abs(band) * 0.6 + y * 0.35);
	}
}
