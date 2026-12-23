package dev.salamiclient.capes.art;

/**
 * Drache: ein blutroter Drachenkopf im Profil, gehörnt, der Hals schwingt rechts herab; aus dem
 * aufgerissenen Maul stürzt ein Feuerstrahl nach unten. Die Flammen strömen, ihr Schein flackert
 * weich über Schuppen, Zähne und Bauchplatten, Funken steigen in die Nacht.
 */
final class DragonCape extends CapeDesign {
	/** Kopf: Lage der Nasenspitze, Größe, Drehung (Schnauze zeigt nach links unten). */
	private static final double HX = 0.150;
	private static final double HY = 0.790;
	private static final double HS = 0.590;
	private static final double HCOS = Math.cos(0.70);
	private static final double HSIN = Math.sin(0.70);

	private static final int[] HIDE = {0x2a0509, 0x6d0d14, 0xa81a1c, 0xd8402a};
	private static final int[] BELLY = {0x5a2412, 0xa8602c, 0xdca35c, 0xf6d798};
	private static final int[] HORN = {0x2a1a18, 0x6e5242, 0xc4a57c, 0xf4e4c0};
	private static final int[] NIGHT = {0x1f4a5c, 0x12303f, 0x0a1a26, 0x050c14};
	private static final int[] FIRE = {0x6a0c04, 0xc62a06, 0xff6a0c, 0xffa81e, 0xffdc5a, 0xfff8d8};

	// Kopf in eigenen Einheiten: Schnauze bei x = 0, Hinterkopf bei x = 1, y nach unten; doppelte Punkte = Ecken
	private static final double[] SKULL = outline(
		0.000, 0.245, 0.000, 0.245, -0.035, 0.130, -0.020, 0.020, 0.025, -0.045, 0.060, -0.062, 0.085, -0.150, 0.085, -0.150, 0.150, -0.068, 0.230, -0.040,
		0.330, -0.055, 0.430, -0.110, 0.500, -0.190, 0.600, -0.270, 0.600, -0.270, 0.650, -0.200, 0.780, -0.190, 0.900, -0.130, 1.000, -0.095, 1.000, -0.095,
		0.990, 0.010, 1.080, 0.090, 1.080, 0.090, 0.990, 0.150, 1.055, 0.255, 1.055, 0.255, 0.960, 0.275, 0.965, 0.420, 0.965, 0.420, 0.850, 0.370, 0.740, 0.320, 0.660, 0.235, 0.660, 0.235,
		0.560, 0.200, 0.460, 0.150, 0.360, 0.152, 0.260, 0.192, 0.170, 0.178, 0.085, 0.172);
	private static final double[] JAW = outline(
		0.870, 0.270, 0.720, 0.255, 0.640, 0.330, 0.540, 0.430, 0.430, 0.510, 0.320, 0.575, 0.230, 0.590, 0.165, 0.560, 0.165, 0.560,
		0.150, 0.640, 0.200, 0.705, 0.265, 0.715, 0.275, 0.790, 0.275, 0.790, 0.350, 0.710, 0.470, 0.670, 0.500, 0.735, 0.500, 0.735, 0.570, 0.630,
		0.720, 0.530, 0.860, 0.430, 0.960, 0.330);
	private static final double[] MOUTH = outline(
		0.330, 0.120, 0.500, 0.150, 0.680, 0.200, 0.800, 0.260, 0.760, 0.380, 0.580, 0.500, 0.400, 0.560, 0.400, 0.560, 0.500, 0.450, 0.535, 0.350, 0.500, 0.260, 0.400, 0.190);
	/** Hörner, Stacheln und Hals: je Punkt x, y, Dicke. */
	private static final double[] HORN_NEAR = path(0.76, -0.10, 0.085, 0.93, -0.27, 0.078, 1.15, -0.38, 0.062, 1.38, -0.36, 0.042, 1.56, -0.22, 0.020, 1.64, -0.08, 0.002);
	private static final double[] HORN_FAR = path(0.66, -0.16, 0.070, 0.80, -0.36, 0.062, 0.98, -0.52, 0.050, 1.19, -0.57, 0.034, 1.38, -0.50, 0.016, 1.48, -0.40, 0.002);
	private static final double[][] SPIKES = {
		path(0.98, 0.02, 0.050, 1.14, 0.00, 0.036, 1.30, 0.07, 0.002),
		path(1.00, 0.15, 0.050, 1.16, 0.18, 0.036, 1.29, 0.28, 0.002),
		path(0.93, 0.28, 0.046, 1.06, 0.36, 0.032, 1.13, 0.47, 0.002),
	};
	private static final double[] NECK = path(
		0.520, 0.480, 0.120, 0.640, 0.520, 0.135, 0.745, 0.660, 0.142, 0.765, 0.860, 0.150,
		0.725, 1.060, 0.160, 0.700, 1.260, 0.175, 0.760, 1.460, 0.200, 0.900, 1.700, 0.230);
	private static final double[][] FINGERS = {
		path(0.02, -0.14, 0.042, -0.06, 0.25, 0.034, -0.10, 0.70, 0.026, -0.02, 1.20, 0.018, 0.14, 1.70, 0.012),
		path(0.05, -0.14, 0.042, 0.12, 0.25, 0.034, 0.20, 0.70, 0.026, 0.32, 1.20, 0.018, 0.46, 1.70, 0.012),
		path(0.08, -0.14, 0.042, 0.28, 0.22, 0.034, 0.48, 0.65, 0.026, 0.66, 1.15, 0.018, 0.80, 1.70, 0.012),
		path(0.12, -0.14, 0.042, 0.45, 0.14, 0.034, 0.76, 0.50, 0.026, 0.98, 0.95, 0.018, 1.10, 1.50, 0.012),
	};
	/** Zähne: x, y des Ansatzes, Richtung, Länge, Breite (oben, dann unten). */
	private static final double[] TEETH_UP = {
		0.045, 0.195, 1.45, 0.120, 0.022, 0.110, 0.165, 1.55, 0.070, 0.016, 0.165, 0.168, 1.60, 0.085, 0.018, 0.235, 0.182, 1.65, 0.125, 0.024,
		0.310, 0.166, 1.70, 0.075, 0.018, 0.375, 0.150, 1.75, 0.070, 0.017, 0.440, 0.150, 1.80, 0.065, 0.016, 0.505, 0.172, 1.90, 0.055, 0.015, 0.565, 0.200, 2.00, 0.045, 0.014,
	};
	private static final double[] TEETH_LOW = {
		0.190, 0.580, -1.90, 0.135, 0.023, 0.262, 0.592, -1.95, 0.080, 0.018, 0.330, 0.572, -2.00, 0.095, 0.019, 0.400, 0.532, -2.05, 0.070, 0.017,
		0.465, 0.488, -2.10, 0.065, 0.016, 0.530, 0.440, -2.15, 0.055, 0.015, 0.590, 0.382, -2.20, 0.045, 0.014,
	};
	private static final double EYE_X = 0.565;
	private static final double EYE_Y = -0.055;

	/** Feuer: Ursprung im Maul, Richtung. */
	private static final double FX = 0.440;
	private static final double FY = 0.740;
	private static final double FDX = -0.315;
	private static final double FDY = 0.949;

	private static final int EMBER = 4;
	private static final int TILE = 256;
	private static final int STEP = 6;

	private final float[] tile = tile();
	private final Relief scene = new Relief(0, 0, 1, HEIGHT, DragonCape::scene);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, DragonCape::wing);
	private final Drift embers = new Drift(18, 311, 0.0018, 0.0052, 0.07, true);

	DragonCape() {
		super("dragon", 40, 62);
	}

	/** 0 Schein des Feuers, 1–2 seine Mitte, 3 Glut in Auge und Kehle, dann die Funken. */
	@Override
	protected double[] prepare(double t) {
		double[] d = embers.at(t);
		double[] p = new double[EMBER + d.length];
		p[0] = 1 + 0.13 * Math.sin(Art.TAU * 2 * t) + 0.07 * Math.sin(Art.TAU * 5 * t + 1);
		p[1] = 0.25 + 0.03 * Math.sin(Art.TAU * 2 * t + 2);
		p[2] = 1.06 + 0.05 * Math.sin(Art.TAU * 3 * t);
		p[3] = 0.8 + 0.2 * Math.sin(Art.TAU * t);
		System.arraycopy(d, 0, p, EMBER, d.length);
		// statt des Drehwinkels gleich die Helligkeit
		for (int o = EMBER; o < p.length; o += Drift.STRIDE) {
			p[o + 3] = Art.smooth(0.05, 0.6, p[o + 1]) * (0.7 + 0.3 * Math.sin(p[o + 3]));
		}
		return p;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		long v = face == WING ? wing.at(x, y, px) : scene.at(x, y, px);
		light(out, v, x, y, face, pre);
		double front = Relief.alpha(v);
		if (face == OUTSIDE && front < 1) {
			double r = out.r;
			double g = out.g;
			double b = out.b;
			fire(out, x, y, t);
			if (front > 0) {
				out.set(Art.mix(out.r, r, front), Art.mix(out.g, g, front), Art.mix(out.b, b, front));
			}
		}
		for (int o = EMBER; o < pre.length; o += Drift.STRIDE) {
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = pre[o + 2];
			double q = dx * dx + dy * dy;
			if (q < 30 * size * size) {
				q /= size * size;
				double fade = pre[o + 3];
				out.add(0xffc060, Art.cover((Math.sqrt(q) - 1) * size, px) * fade);
				out.add(0xff5a14, 0.55 * Math.exp(-q * 0.16) * fade);
			}
		}
	}

	/** Kühles Mondlicht von rechts oben, heißes Licht vom Feuer unten links. */
	private static void light(Rgb out, long v, double x, double y, int face, double[] pre) {
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double fx = face == WING ? 0.1 - x : pre[1] - x;
		double fy = pre[2] - y;
		double far = fx * fx + fy * fy;
		double len = Math.sqrt(far + 0.10);
		double hot = Math.max(0, (nx * fx + ny * fy + nz * 0.24) / len) * pre[0] * 1.55 / (1 + 2.2 * far);
		double moon = Math.max(0, nx * 0.50 - ny * 0.62 + nz * 0.60);
		double rim = Math.max(0, nx * 0.62 - ny * 0.62 - 0.45);
		double r = Relief.red(v);
		double g = Relief.green(v);
		double b = Relief.blue(v);
		out.set(r * (0.20 + 0.46 * moon + 1.15 * hot), g * (0.22 + 0.50 * moon + 0.78 * hot), b * (0.26 + 0.62 * moon + 0.40 * hot));
		double gloss = Relief.gloss(v);
		if (gloss > 0.01) {
			out.add(0x9fd4ff, gloss * rim * 0.95);
			// Kosinus zum Halbvektor hoch 16, ohne Wurzel
			double s = Math.max(0, nx * fx + ny * fy + nz * (0.30 + len));
			s = s * s / (far + (0.30 + len) * (0.30 + len));
			s *= s;
			s *= s;
			s *= s;
			out.add(0xffb25a, gloss * s * 0.42 * pre[0] / (1 + 2 * far));
		}
		double glow = Relief.extra(v);
		if (glow > 0) {
			out.add(0xff8a1e, glow * pre[3]);
		}
	}

	/** Feuerstrahl: Rauschen strömt vom Maul nach unten, wird breiter und reißt am Ende auf. */
	private void fire(Rgb out, double x, double y, double t) {
		double ox = x - FX;
		double oy = y - FY;
		double along = ox * FDX + oy * FDY;
		if (along < -0.06) {
			return;
		}
		double run = Math.max(0, along);
		double side = -ox * FDY + oy * FDX;
		side += 0.16 * run * run;
		double width = 0.030 + 0.30 * run + 0.20 * run * run;
		if (Math.abs(side) > width * 1.9 + 0.02) {
			return;
		}
		double u = 1.35 * Math.sqrt(run + 0.04);
		double w = side / (width + 0.10);
		double big = noise(w * 0.42 + 0.3, u * 0.9 - t);
		double bend = (big - 0.5) * (0.12 + 0.9 * run);
		double mid = noise(w * 0.8 + bend + 0.6, u * 1.5 - t * 2);
		double fine = noise(w * 1.7 + bend * 1.6 + 0.1, u * 2.6 - t * 3);
		double v = side / width;
		double shape = 1.05 - v * v * 0.95;
		double tear = 0.35 + 1.55 * run;
		double heat = shape + (big - 0.5) * 1.6 * tear * 0.7 + (mid - 0.5) * 1.5 * tear * 0.6 + (fine - 0.5) * 0.9 * (0.3 + run);
		heat -= 0.30 * Art.smooth(0.45, 1.0, run);
		heat *= Art.smooth(-0.06, 0.02, along);
		if (heat <= 0) {
			return;
		}
		double a = Art.smooth(0.05, 0.30, heat);
		out.add(0xff3a08, 0.25 * a);
		out.mixRamp(FIRE, heat * 0.60 + 0.34 * (mid - 0.5) + 0.42 * (fine - 0.5) + 0.05 + 0.40 * Art.smooth(0.22, 0, run), a);
	}

	/** Kachelbares Rauschen 0..1, beide Richtungen wiederholen sich nach 1. */
	private float noise(double x, double y) {
		double fx = (x - Math.floor(x)) * TILE;
		double fy = (y - Math.floor(y)) * TILE;
		int ix = (int) fx;
		int iy = (int) fy;
		float ax = (float) (fx - ix);
		float ay = (float) (fy - iy);
		int x0 = ix & TILE - 1;
		int x1 = ix + 1 & TILE - 1;
		int y0 = (iy & TILE - 1) * TILE;
		int y1 = (iy + 1 & TILE - 1) * TILE;
		float a = tile[y0 + x0] + (tile[y0 + x1] - tile[y0 + x0]) * ax;
		float b = tile[y1 + x0] + (tile[y1 + x1] - tile[y1 + x0]) * ax;
		return a + (b - a) * ay;
	}

	private static float[] tile() {
		float[] out = new float[TILE * TILE];
		for (int y = 0; y < TILE; y++) {
			for (int x = 0; x < TILE; x++) {
				double sum = 0;
				double amp = 0.55;
				int cells = 5;
				for (int i = 0; i < 4; i++) {
					sum += amp * Art.noise(x * cells / (double) TILE, y * cells / (double) TILE, cells, cells, 90 + i);
					amp *= 0.5;
					cells *= 2;
				}
				out[y * TILE + x] = (float) Art.clamp01((sum / 1.03 - 0.5) * 1.5 + 0.5);
			}
		}
		return out;
	}

	// ------------------------------------------------------------------ einmal gemalt

	private static void scene(Relief.Brush b, double x, double y, double px) {
		night(b, x, y, px);
		b.alpha = 0;
		// in Kopf-Einheiten
		double ox = (x - HX) / HS;
		double oy = (y - HY) / HS;
		double hx = ox * HCOS - oy * HSIN;
		double hy = ox * HSIN + oy * HCOS;
		double hp = px / HS;
		double[] q = new double[3];
		horn(b, HORN_FAR, hx, hy, hp, 0.55, q);
		neck(b, x, y, px, q);
		for (double[] spike : SPIKES) {
			horn(b, spike, hx, hy, hp, 0.85, q);
		}
		double mouth = Art.cover(inside(MOUTH, hx, hy) * HS, px);
		if (mouth > 0) {
			// Rachen: vorn dunkle Haut mit Falten, hinten glüht der Schlund
			double gx = hx - 0.66;
			double gy = hy - 0.31;
			double deep = Math.sqrt(gx * gx + gy * gy);
			double fold = 0.5 + 0.5 * Math.sin(Math.atan2(gy, gx) * 22 + 3 * Art.noise(hx * 14, hy * 14, 73));
			b.lay(mouth, 0x3c070c, 0.6, 0, 0, 0.0012 * fold);
			b.color.mix(0x1c0308, mouth * 0.6 * (1 - fold));
			b.extra = Math.max(b.extra, mouth * (0.95 * Art.smooth(0.17, 0.01, deep) + 0.10));
			b.alpha *= 1 - mouth;
		}
		teeth(b, TEETH_LOW, hx, hy, hp);
		jaw(b, hx, hy, hp);
		teeth(b, TEETH_UP, hx, hy, hp);
		skull(b, hx, hy, hp);
		horn(b, HORN_NEAR, hx, hy, hp, 1, q);
	}

	private static void night(Relief.Brush b, double x, double y, double px) {
		double gx = x - 0.42;
		double gy = (y - 0.52) * 0.75;
		b.color.ramp(NIGHT, Math.sqrt(gx * gx + gy * gy) / 0.85);
		double smoke = Art.fbm(x * 2.6 + 3, y * 2.2, 4, 12);
		b.color.mul(0.72 + 0.62 * smoke);
		b.color.mix(0x47201a, 0.5 * Art.smooth(0.9, 1.6, y));
		// Mond hinter den Hörnern, von Rauch halb verdeckt
		double mx = x - 0.47;
		double my = y - 0.47;
		double mr = Math.sqrt(mx * mx + my * my);
		double veil = Art.smooth(0.72, 0.30, Art.fbm(x * 2.1 + 9, y * 5.5, 4, 14)) * Art.smooth(0.85, 0.25, y);
		b.color.mix(0x2c6a78, 0.55 * Art.smooth(0.62, 0.32, mr));
		double seas = Art.fbm(x * 7, y * 7, 4, 15);
		double disc = Art.cover(mr - 0.345, px);
		b.color.mix(0x9fc3bd, disc * (0.22 + 0.60 * veil) * (0.72 + 0.28 * Art.smooth(0.40, 0.58, seas)));
		b.color.mix(0xe4f2e2, disc * veil * 0.35 * Art.smooth(0.300, 0.345, mr));
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.color.mul(0.55 + 0.45 * Art.smooth(0, 0.16, edge));
		double frame = Math.abs(edge - 0.040);
		b.lay(Art.cover(frame - 0.0055, px), 0xb8863c, 1, 0, 0, 0.0055 - frame);
		b.lay(Art.cover(Math.abs(edge - 0.056) - 0.0013, px) * 0.8, 0x9a7034, 0.9, 0, 0, 0);
	}

	/** Neue Lage mit Deckung {@code a} über das bisher Gemalte. */
	private static void over(Relief.Brush b, double a, double r, double g, double bl, double gloss, double h) {
		b.color.set(Art.mix(r, b.color.r, a), Art.mix(g, b.color.g, a), Art.mix(bl, b.color.b, a));
		b.surface(a, gloss, 0, 0, h);
		b.alpha += (1 - b.alpha) * a;
		b.extra *= 1 - a;
	}

	private static void neck(Relief.Brush b, double x, double y, double px, double[] q) {
		Rgb c = b.color;
		limb(NECK, x, y, q);
		double d = q[0];
		double s = q[1];
		double w = q[2];
		// Schatten auf dem Hintergrund
		c.mul(1 - 0.5 * Art.smooth(0.06, -0.02, d));
		// Rückenstacheln
		if (w < 0 && d < 0.10 && s > 0.12) {
			double step = 0.112;
			double k = s / step;
			double f = k - Math.floor(k);
			double tall = 0.066 + 0.026 * Math.sin(Math.min(1, s / 0.9) * Math.PI);
			double up = Math.max(0, d) / tall;
			// gebogenes, nach unten gezogenes Dreieck
			double from = 0.16 + 0.80 * Math.pow(up, 1.5);
			double to = 0.86 + 0.12 * up;
			double lean = Math.min(f - from, to - f) * step;
			double spike = Math.max(-lean, d - tall) * 0.8;
			double on = Art.cover(spike, px);
			if (on > 0) {
				double r = c.r;
				double g = c.g;
				double bl = c.b;
				double grain = Art.fbm(f * 14, up * 2.2, 3, 71) - 0.5;
				c.ramp(HORN, 0.05 + 0.95 * up * up + 0.35 * grain);
				c.mul(0.5 + 0.5 * Art.smooth(0, 0.35, up));
				over(b, on, r, g, bl, 0.6, Math.min(0.012, 0.9 * Math.max(0, lean)));
			}
		}
		double on = Art.cover(d, px);
		if (on <= 0) {
			return;
		}
		double r = c.r;
		double g = c.g;
		double bl = c.b;
		double round = Math.sqrt(Math.max(0, 1 - w * w));
		double thick = 0.16;
		double h = thick * round * 0.9;
		double gloss;
		double plate = 0.34;
		if (w > plate) {
			// Bauchplatten
			double step = 0.062;
			double k = (s - 0.05 * (w - plate)) / step;
			double f = k - Math.floor(k);
			c.ramp(BELLY, 0.25 + 0.55 * f + 0.25 * (Art.fbm(s * 30, w * 5, 3, 51) - 0.5));
			c.mul(1 - 0.75 * Art.smooth(0.12, 0.0, f) - 0.25 * Art.smooth(0.94, 1.0, f));
			h += 0.010 * f;
			gloss = 0.5;
			c.mul(0.45 + 0.55 * Art.smooth(0, 0.10, w - plate));
		} else {
			double arc = Math.asin(Math.max(-1, w)) * thick;
			gloss = scales(b, s / 0.036, arc / 0.040, 0.0075, 0.80);
			h += b.h * Art.smooth(0, 0.012, -d);
			c.mul(1 - 0.45 * Art.smooth(plate - 0.10, plate, w));
		}
		c.mul(0.55 + 0.45 * Art.smooth(0, 0.4, round));
		// der Kopf wirft Schatten auf den Hals
		double free = 0.22 + 0.78 * Art.smooth(0.12, 0.42, s + 0.10 * w);
		c.mul(free);
		gloss *= free * free;
		over(b, on, r, g, bl, gloss * Art.smooth(0, 0.008, -d) * (0.55 + 0.45 * Art.smooth(1.5, 0.6, y)), h);
	}

	/** Schuppen wie Dachziegel, Spitze nach +u; malt Farbe und Höhe (Summand in b.h), liefert den Glanz. */
	private static double scales(Relief.Brush b, double u, double v, double high, double tone) {
		int row = (int) Math.floor(u);
		for (int j = row - 1; j <= row + 1; j++) {
			double shift = (j & 1) == 0 ? 0 : 0.5;
			double i = Math.rint(v - shift);
			double dv = v - shift - i;
			double du = u - j;
			double e = du > 0 ? du / 1.55 : du / 3;
			double a = Math.abs(dv) / (0.66 * (1 - 0.35 * Math.max(0, e)));
			double d = Math.sqrt(a * a + e * e);
			if (d >= 1 && j <= row) {
				continue;
			}
			double pick = Art.rnd((int) i, j, 5);
			b.color.ramp(HIDE, (0.22 + 0.34 * e + 0.26 * pick + 0.12 * (1 - a)) * tone);
			b.color.mix(0xff7a48, 0.32 * Art.smooth(0.70, 0.93, d) * Art.smooth(0.2, 0.8, e));
			b.color.mul(1 - 0.80 * Art.smooth(0.92, 1.0, d));
			b.h = high * (0.35 * e + (1 - d * d) * 0.55 + 0.25 * Math.max(0, 1 - Math.abs(dv) / 0.10) * (1 - d));
			return 0.75;
		}
		return 0;
	}

	/** Horn mit Rillen; {@code tone} macht ferne dunkler. */
	private static void horn(Relief.Brush b, double[] path, double x, double y, double px, double tone, double[] q) {
		limb(path, x, y, q);
		if (q[0] > 0.05) {
			return;
		}
		Rgb c = b.color;
		c.mul(1 - 0.45 * Art.smooth(0.045, 0.0, q[0]));
		double on = Art.cover(q[0], px);
		if (on <= 0) {
			return;
		}
		double r = c.r;
		double g = c.g;
		double bl = c.b;
		double total = path[path.length - STEP + 3];
		double s = q[1] / total;
		double w = q[2];
		double turn = q[1] * 24 - 0.35 * (1 - w * w);
		double ring = turn - Math.floor(turn);
		ring = ring * Art.smooth(1, 0.85, ring);
		c.ramp(HORN, (0.14 + 0.80 * s + 0.20 * ring * (1 - s) + 0.22 * (Art.fbm(q[1] * 9, w * 9, 3, 61) - 0.5)));
		c.mul(tone * (0.80 + 0.20 * Art.smooth(0, 0.6, Math.sqrt(Math.max(0, 1 - w * w)))));
		double thick = 0.07 * (1 - s) + 0.004;
		over(b, on, r, g, bl, 0.55 * tone * Art.smooth(0, 0.012, -q[0]), (thick * Math.sqrt(Math.max(0, 1 - w * w)) + 0.009 * ring * (1 - s)) * HS);
	}

	private static void teeth(Relief.Brush b, double[] teeth, double x, double y, double px) {
		for (int o = 0; o < teeth.length; o += 5) {
			double dx = x - teeth[o];
			double dy = y - teeth[o + 1];
			double len = teeth[o + 3];
			if (dx * dx + dy * dy > len * len * 1.3) {
				continue;
			}
			double c = Math.cos(teeth[o + 2]);
			double s = Math.sin(teeth[o + 2]);
			double a = dx * c + dy * s;
			double w = -dx * s + dy * c + 0.16 * a * a / len;
			double half = teeth[o + 4] * (1 - Art.clamp01(a / len));
			double d = Math.max(Math.abs(w) - half, Math.max(-a - 0.02, a - len));
			double on = Art.cover(d, px);
			if (on <= 0) {
				continue;
			}
			double r = b.color.r;
			double g = b.color.g;
			double bl = b.color.b;
			b.color.set(0xb98a55).mix(0xfff6dc, Art.smooth(0, 0.55, a / len));
			over(b, on, r, g, bl, 1, Math.sqrt(Math.max(0, half * half - w * w)) * HS);
		}
	}

	private static void jaw(Relief.Brush b, double x, double y, double px) {
		double d = inside(JAW, x, y);
		if (d > 0.06) {
			return;
		}
		Rgb c = b.color;
		double on = Art.cover(d, px);
		if (on <= 0) {
			return;
		}
		double r = c.r;
		double g = c.g;
		double bl = c.b;
		double in = -d;
		scales(b, x * -0.85 / 0.05 + y * 0.52 / 0.05 + 40, (x * 0.52 + y * 0.85) / 0.052, 0.006, 0.95);
		double h = b.h * Art.smooth(0, 0.03, in);
		// Lippe und Unterkante heller
		c.mix(0xc98a4a, 0.75 * Art.smooth(0.030, 0.010, in) * Art.smooth(0.0, 0.5, y - x * 0.6));
		c.mul(0.40 + 0.60 * Art.smooth(0, 0.03, in));
		over(b, on, r, g, bl, 0.7 * Art.smooth(0, 0.014, in), h + puff(in, 0.11) * HS);
	}

	private static void skull(Relief.Brush b, double x, double y, double px) {
		double d = inside(SKULL, x, y);
		if (d > 0.08) {
			return;
		}
		Rgb c = b.color;
		double on = Art.cover(d, px);
		c.mul(1 - 0.35 * Art.smooth(0.05, 0, d) * (b.alpha));
		if (on <= 0) {
			return;
		}
		double r = c.r;
		double g = c.g;
		double bl = c.b;
		double in = -d;
		// Schuppen werden zur Schnauze hin kleiner
		double grow = 26 * Math.log(0.35 + x + 0.12);
		scales(b, grow, y / (0.040 * (0.55 + 0.6 * x)), 0.0055, 1);
		double h = b.h * Art.smooth(0, 0.03, in) + puff(in, 0.15) * HS * 1.15;
		double gloss = 0.75;
		// Lefze
		c.mix(0x4a0a0c, 0.8 * Art.smooth(0.030, 0.018, in) * Art.smooth(0.05, 0.12, y));
		// Wangenmuskel und Schnauzenrücken
		h += 0.045 * HS * bump(x, y, 0.86, 0.13, 0.17, 0.17) + 0.045 * HS * bump(x, y, 0.06, 0.04, 0.12, 0.10);
		// Jochbein und Nasenrücken als Grate
		double bone = Art.segment(x, y, 0.64, 0.075, 0.93, 0.10) / 0.055;
		h += 0.028 * HS * Math.exp(-bone * bone);
		double nose = Art.segment(x, y, 0.16, 0.035, 0.44, -0.015) / 0.040;
		h += 0.022 * HS * Math.exp(-nose * nose);
		c.mul(1 - 0.35 * Art.smooth(0.075, 0.0, Math.abs(Art.segment(x, y, 0.60, 0.135, 0.90, 0.21))));
		// Augenhöhle
		double ex = x - EYE_X;
		double ey = y - EYE_Y;
		double socket = bump(x, y, EYE_X, EYE_Y + 0.01, 0.115, 0.075);
		h -= 0.045 * HS * socket;
		c.mul(1 - 0.75 * Art.smooth(0.15, 0.75, socket));
		// Brauenwulst: dunkler Horngrat schräg über dem Auge
		double brow = ey + 0.052 - 0.42 * ex;
		double ridge = Math.max(Math.abs(brow) - 0.030 * Art.smooth(-0.20, 0.02, ex), Math.max(-ex - 0.17, ex - 0.13));
		double ro = Art.cover(ridge, px);
		c.mix(0x5e3a2c, ro * 0.9);
		c.mix(0xd8b888, ro * 0.8 * Art.smooth(-0.10, 0.13, ex + 0.05 * (Art.noise(ex * 120, ey * 40, 72) - 0.5)));
		h += ro * 0.022 * HS * Math.sqrt(Math.max(0, 1 - brow * brow / 0.0009));
		// Nüster
		double nxx = x - 0.040;
		double nyy = y - 0.030 + 0.55 * nxx;
		double nostril = Math.sqrt(nxx * nxx * 0.5 + nyy * nyy * 2.6) - 0.024;
		c.mul(1 - 0.92 * Art.smooth(0.012, -0.004, nostril));
		double extra = 0.80 * Art.smooth(-0.004, -0.020, nostril);
		// Auge: geschlitzte Mandel, glüht
		double tilt = ey - 0.25 * ex;
		double lid = Math.abs(tilt) - 0.036 * (1 - ex * ex / 0.0052);
		double open = Art.cover(lid, px);
		if (open > 0) {
			double pupil = Math.abs(ex + 0.004) - 0.0095 * (1 - tilt * tilt / 0.0016);
			double iris = Math.sqrt(ex * ex + tilt * tilt) / 0.070;
			c.mix(0xffd23c, open);
			c.mix(0xf05a0a, open * Art.smooth(0.25, 1, iris));
			c.mix(0x100204, open * Art.cover(pupil, px));
			extra = Math.max(extra, open * (1 - Art.cover(pupil, px)) * 0.75);
			gloss = 1;
			h = Art.mix(h, 0.05 - 0.9 * (ex * ex + tilt * tilt), open);
		}
		c.mul(0.45 + 0.55 * Art.smooth(0, 0.025, in));
		over(b, on, r, g, bl, gloss * Art.smooth(0, 0.014, in), h);
		b.extra = Math.max(b.extra, extra * on);
	}

	private static double bump(double x, double y, double cx, double cy, double rx, double ry) {
		double dx = (x - cx) / rx;
		double dy = (y - cy) / ry;
		double q = 1 - dx * dx - dy * dy;
		return q <= 0 ? 0 : q * q * (3 - 2 * q);
	}

	/** Gewölbter Rand: steigt vom Umriss aus rund an und ist ab {@code r} eben. */
	private static double puff(double in, double r) {
		double q = 1 - Art.clamp01(in / r);
		return r * Math.sqrt(1 - q * q) * 0.75;
	}

	/** Flügel: gespannte Flughaut zwischen Fingerknochen, von hinten durchglüht. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		double ox = x + 0.02;
		double oy = y + 0.10;
		double reach = Math.sqrt(ox * ox + oy * oy);
		double angle = Math.atan2(ox, oy);
		double[] q = new double[3];
		double best = 9;
		int bone = 0;
		double s = 0;
		double w = 0;
		for (int i = 0; i < FINGERS.length; i++) {
			limb(FINGERS[i], x, y, q);
			if (q[0] < best) {
				best = q[0];
				bone = i;
				s = q[1];
				w = q[2];
			}
		}
		// Haut: Falten laufen mit den Fingern, feine Adern zweigen ab
		double warp = Art.fbm(x * 5, y * 5, 3, 81);
		double fold = Math.sin(angle * 46 + 5 * warp);
		double wx = x + 0.30 * Art.fbm(x * 4, y * 4, 3, 82);
		double wy = y + 0.30 * Art.fbm(x * 4 + 30, y * 4, 3, 83);
		double vein = Math.min(vein(wx * 4 + wy * 2, wy * 4 - wx * 2, 84), 1.6 * vein(wx * 9 - wy * 5, wy * 9 + wx * 5, 85));
		b.color.set(0x3c090e).mix(0x8c1c16, Art.smooth(0.25, 1.5, reach) * (0.55 + 0.7 * (warp - 0.3)));
		b.color.mix(0xd8561e, 0.42 * Art.smooth(0.9, 1.75, reach) * Art.smooth(0, 0.12, best));
		b.color.mul(0.94 + 0.09 * fold);
		b.color.mix(0x2a0508, 0.55 * Art.smooth(0.030, 0.004, vein) * Art.smooth(0.0, 0.03, best));
		b.color.mul(0.42 + 0.58 * Art.smooth(0, 0.07, best));
		b.gloss = 0.25;
		b.h = 0.025 * Art.smooth(0.07, 0, best) + 0.0016 * fold;
		double on = Art.cover(best, px);
		if (on > 0) {
			double r = b.color.r;
			double g = b.color.g;
			double bl = b.color.b;
			double thick = 0.030;
			scales(b, s / 0.045 + bone * 7, Math.asin(w) * thick / 0.026, 0.004, 0.9);
			double round = Math.sqrt(Math.max(0, 1 - w * w));
			b.color.mul(0.5 + 0.5 * round);
			over(b, on, r, g, bl, 0.7 * Art.smooth(0, 0.01, -best), b.h + 0.05 + thick * round);
		}
	}

	/** Abstand zu einem Netz feiner Adern (Nulllinien von Rauschen). */
	private static double vein(double x, double y, int seed) {
		return Math.abs(Art.fbm(x, y, 2, seed) - 0.5);
	}

	/** Futter: große flache Schuppen in Dunkelrot, Säume in Altgold. */
	private static void lining(Rgb out, double x, double y, double px) {
		double v = y / 0.0625;
		int row = (int) Math.floor(v);
		double shift = (row & 1) * 0.5;
		double u = x / 0.125 + shift;
		double du = u - Math.floor(u) - 0.5;
		double f = v - row;
		// Bogen: die Schuppe der Reihe darüber ragt herein
		double low = Math.sqrt(Math.max(0, 1 - 4 * du * du)) ;
		double line = (f - low) * 0.0625;
		out.set(0x8c1a1c).mix(0x3a080c, y / HEIGHT);
		out.mul(line < 0 ? 0.80 + 0.30 * f : 0.62 + 0.25 * f);
		out.mix(0xd09a4a, Art.cover(Math.abs(line) - 0.0022, px) * 0.75);
	}

	// ------------------------------------------------------------------ Formen

	/** Glatte geschlossene Kurve durch die Punkte, als Vieleck. */
	private static double[] outline(double... p) {
		int n = p.length / 2;
		int fine = 8;
		double[] out = new double[n * fine * 2];
		for (int i = 0; i < n; i++) {
			boolean corner = p[i * 2] == p[(i + 1) % n * 2] && p[i * 2 + 1] == p[(i + 1) % n * 2 + 1];
			for (int k = 0; k < fine; k++) {
				double f = k / (double) fine;
				for (int c = 0; c < 2; c++) {
					out[(i * fine + k) * 2 + c] = corner ? p[i * 2 + c] : curve(p[(i + n - 1) % n * 2 + c], p[i * 2 + c], p[(i + 1) % n * 2 + c], p[(i + 2) % n * 2 + c], f);
				}
			}
		}
		return out;
	}

	private static double curve(double a, double b, double c, double d, double f) {
		return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
	}

	/** Glatter Strang durch Punkte (x, y, Dicke); je Stelle x, y, Dicke, Länge bis dort, Richtung. */
	private static double[] path(double... p) {
		int n = p.length / 3;
		int fine = 7;
		int count = (n - 1) * fine + 1;
		double[] out = new double[count * STEP];
		for (int i = 0; i < count; i++) {
			int k = Math.min(i / fine, n - 2);
			double f = i / (double) fine - k;
			int o = i * STEP;
			for (int c = 0; c < 3; c++) {
				out[o + c] = curve(p[Math.max(0, k - 1) * 3 + c], p[k * 3 + c], p[(k + 1) * 3 + c], p[Math.min(n - 1, k + 2) * 3 + c], f);
			}
			if (i > 0) {
				out[o + 3] = out[o - STEP + 3] + Math.hypot(out[o] - out[o - STEP], out[o + 1] - out[o - STEP + 1]);
			}
		}
		for (int i = 0; i < count; i++) {
			int a = Math.max(0, i - 1) * STEP;
			int b = Math.min(count - 1, i + 1) * STEP;
			double len = Math.hypot(out[b] - out[a], out[b + 1] - out[a + 1]);
			out[i * STEP + 4] = (out[b] - out[a]) / len;
			out[i * STEP + 5] = (out[b + 1] - out[a + 1]) / len;
		}
		return out;
	}

	/** Abstand zum Umriss, negativ = innen. */
	private static double inside(double[] p, double x, double y) {
		double best = 9;
		boolean in = false;
		int n = p.length;
		double ax = p[n - 2];
		double ay = p[n - 1];
		for (int i = 0; i < n; i += 2) {
			double bx = p[i];
			double by = p[i + 1];
			double dx = bx - ax;
			double dy = by - ay;
			double len = dx * dx + dy * dy;
			double h = len == 0 ? 0 : Art.clamp01(((x - ax) * dx + (y - ay) * dy) / len);
			double ex = x - ax - dx * h;
			double ey = y - ay - dy * h;
			best = Math.min(best, ex * ex + ey * ey);
			if (ay > y != by > y && x < ax + (y - ay) / dy * dx) {
				in = !in;
			}
			ax = bx;
			ay = by;
		}
		return in ? -Math.sqrt(best) : Math.sqrt(best);
	}

	/** Lage am Strang: Abstand zur Oberfläche, Länge entlang, Stelle quer (−1..1, positiv = links in Laufrichtung). */
	private static void limb(double[] p, double x, double y, double[] q) {
		q[0] = 9;
		int last = p.length - STEP;
		for (int i = 0; i < last; i += STEP) {
			int k = i + STEP;
			// zwischen den Querschnitten an beiden Enden teilen, so läuft die Länge auch in Kurven stetig
			double a = (x - p[i]) * p[i + 4] + (y - p[i + 1]) * p[i + 5];
			double b = (p[k] - x) * p[k + 4] + (p[k + 1] - y) * p[k + 5];
			double h;
			if (a >= 0 && b >= 0) {
				h = a / (a + b + 1e-12);
			} else if (i == 0 && a < 0 && b > 0) {
				h = 0;
			} else if (k == last && b < 0 && a > 0) {
				h = 1;
			} else {
				continue;
			}
			double ex = x - Art.mix(p[i], p[k], h);
			double ey = y - Art.mix(p[i + 1], p[k + 1], h);
			double r = Art.mix(p[i + 2], p[k + 2], h);
			double away = Math.sqrt(ex * ex + ey * ey);
			if (away - r < q[0]) {
				q[0] = away - r;
				q[1] = Art.mix(p[i + 3], p[k + 3], h);
				q[2] = Math.min(1, away / r) * (ey * p[i + 4] - ex * p[i + 5] > 0 ? 1 : -1);
			}
		}
	}
}
