package dev.salamiclient.capes.art;

/**
 * Galaxie: ein großer Ringplanet über dem Kraterhorizont eines Eismonds, dahinter violett-türkiser
 * Nebel. Wolkenbänder und Sturm strömen, die Ringe kreisen mit blitzenden Eisbrocken, und die
 * Ebenen verschieben sich leicht gegeneinander, als schwebe man vorbei.
 */
final class GalaxyCape extends CapeDesign {
	/** Planet: Mitte, Radius; die Ringachse fällt nach rechts ab, K = Stauchung der Ringe. */
	private static final double PX = 0.50;
	private static final double PY = 0.665;
	private static final double R = 0.292;
	private static final double UX = Math.cos(Math.toRadians(33));
	private static final double UY = Math.sin(Math.toRadians(33));
	private static final double K = 0.27;
	private static final double KC = Math.sqrt(1 - K * K);
	/** Ringe von–bis in Planetenradien. */
	private static final double INNER = 1.22;
	private static final double OUTER = 2.12;
	/** Licht im System des Planeten: längs der Ringachse, quer, zum Betrachter. */
	private static final double LU = -0.76;
	private static final double LV = -0.27;
	private static final double LW = 0.592;
	/** Licht · Polachse. */
	private static final double LN = -LV * KC + LW * K;
	/** Sturm auf dem Planeten: Länge und Sinus der Breite. */
	private static final double SX = 0.12;
	private static final double SY = 0.30;

	/** Eismond am unteren Rand. */
	private static final double MX = 0.36;
	private static final double MY = 2.66;
	private static final double MR = 1.36;

	private static final int[] BANDS = {
		0x6b3a55, 0x9a5560, 0xc97f63, 0xf0bd86, 0xfbe3b8, 0xd98d5f, 0xa94f4b, 0xe9a873, 0xfff0d0, 0xf6cf9a,
		0xc4694f, 0x8f3f4c, 0xdb9468, 0xf7d6a4, 0xe0a077, 0xa65a5e, 0xc98a7a, 0x8a5068, 0x5b365c, 0x432a52};
	private static final int[] SPACE = {0x03040f, 0x070a22, 0x11123c, 0x2a1a5c, 0x57297f, 0x9b3f98};
	private static final int[] ICE = {0x10183a, 0x2b3b66, 0x5a719c, 0x9db7d3};

	/** Himmel: Nebel ist weich, ein festes grobes Bild reicht für alles. */
	private static final double SOFT = 0.004;
	private final Relief sky = new Relief(-0.3, -0.1, 1.1, 1.7, GalaxyCape::sky);
	private final Relief clouds = new Relief(-3.5, -1, 3.5, 1, GalaxyCape::clouds);
	private final Relief stars = new Relief(-0.1, -0.1, 1.1, 1.7, GalaxyCape::stars);
	private final Relief moon = new Relief(-0.06, 1.24, 1.06, 1.66, GalaxyCape::moon);
	/** Ringe als aufsummierter Verlauf (Rot, Grün, Blau, Deckung): Mittelwerte über jede Breite ohne Flimmern. */
	private static final int STEPS = 1024;
	private final double[][] ring = rings();

	GalaxyCape() {
		super("galaxy", 48, 83);
	}

	/** 0–3 Versatz Himmel und Sterne, 4–5 Mond, 6–8 Strömung (zwei Phasen, Anteil), 9–12 Sternschnuppe. */
	@Override
	protected double[] prepare(double t) {
		double c = Math.cos(Art.TAU * t);
		double s = Math.sin(Art.TAU * t);
		double p0 = Art.fract(t);
		double p1 = Art.fract(t + 0.5);
		double fly = Art.fract(t + 0.35) / 0.34;
		return new double[] {
			0.010 * c, 0.007 * s, 0.018 * c, 0.012 * s,
			-0.022 * c, -0.007 * s,
			p0 - 0.5, p1 - 0.5, Art.smooth(0, 1, 1 - Math.abs(2 * p0 - 1)),
			1.08 - 0.72 * fly, 0.02 + 0.30 * fly, fly < 1 ? Math.sin(Math.PI * fly) : 0, t};
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == WING) {
			// kleiner Planet im unteren Teil; der Flügel zeigt y gestaucht
			space(out, x, y, px, pre, false);
			planet(out, PX + (x - 0.46) * 0.78, PY + (y - 0.98) * 0.975, px * 0.85, t, pre);
			return;
		}
		if (face == INSIDE) {
			space(out, x, y, px, pre, false);
			out.mul(1.5);
			return;
		}
		// was Planet oder Mond ganz verdecken, wird gar nicht erst gemalt
		double cx = x - PX;
		double cy = y - PY;
		double gx = x - pre[4] - MX;
		double gy = y - pre[5] - MY;
		double limb = y > 1.05 ? Math.sqrt(gx * gx + gy * gy) - MR : 1;
		if (limb > -0.004) {
			if (cx * cx + cy * cy > 0.96 * R * R) {
				space(out, x, y, px, pre, true);
			}
			planet(out, x, y, px, t, pre);
		}
		if (limb < 0.2) {
			ground(out, x, y, px, pre, limb);
		}
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		out.mul(0.66 + 0.34 * Art.smooth(0, 0.11, edge));
	}

	private void space(Rgb out, double x, double y, double px, double[] pre, boolean fine) {
		long v = sky.soft(x + pre[0], y + pre[1], SOFT);
		out.set(Relief.red(v), Relief.green(v), Relief.blue(v));
		if (!fine) {
			out.add(0xdfe8ff, 0.9 * Art.star(x, y, 13, pre[12], 0.5, 60));
			return;
		}
		long s = stars.soft(x + pre[2], y + pre[3], px);
		double lum = Relief.red(s) + Relief.blue(s);
		if (lum > 0.01) {
			double wave = pre[12] + Relief.extra(s) * 2;
			wave = Math.abs(Art.fract(wave) * 2 - 1);
			double k = 0.45 + 0.9 * wave * wave * (3 - 2 * wave);
			out.set(out.r + Relief.red(s) * k, out.g + Relief.green(s) * k, out.b + Relief.blue(s) * k);
		}
		if (pre[11] > 0) {
			// Sternschnuppe mit Schweif nach rechts oben
			double dx = x - pre[9];
			double dy = y - pre[10];
			double along = dx * 0.923 - dy * 0.385;
			double across = Math.abs(dx * 0.385 + dy * 0.923);
			if (across < 0.03 && along > -0.03 && along < 0.32) {
				double tail = along < 0 ? 0 : (1 - along / 0.32);
				double wide = 0.0012 + 0.0022 * tail;
				double beam = tail * tail * Art.clamp01(1 - (across - wide) / (px + 0.002));
				double head = Math.exp(-(along * along + across * across) / 0.00005);
				out.add(0xcfe6ff, pre[11] * (0.85 * beam + 1.2 * head));
			}
		}
	}

	// ------------------------------------------------------------------ Planet und Ringe

	private void planet(Rgb out, double x, double y, double px, double t, double[] pre) {
		double dx = (x - PX) / R;
		double dy = (y - PY) / R;
		double far = dx * dx + dy * dy;
		if (far > OUTER * OUTER + 0.05) {
			return;
		}
		double u = dx * UX + dy * UY;
		double v = -dx * UY + dy * UX;
		double fine = px / R;
		double rr = Math.sqrt(far);
		if (v < 0) {
			ring(out, u, v, fine, t);
		}
		// Lufthülle: Schein um die Lichtseite
		double lit = Art.clamp01(0.45 + 0.75 * (u * LU + v * LV) / Math.max(rr, 0.2));
		if (rr > 0.98) {
			double air = rr - 1;
			out.add(0xff9d6a, lit * (0.50 * Math.exp(-air * 26) + 0.16 * Math.exp(-air * 6)));
		}
		double cover = Art.cover(rr - 1, fine);
		if (cover > 0) {
			double r0 = out.r;
			double g0 = out.g;
			double b0 = out.b;
			ball(out, u, v, Math.sqrt(Math.max(0, 1 - far)), fine, pre);
			out.set(Art.mix(r0, out.r, cover), Art.mix(g0, out.g, cover), Art.mix(b0, out.b, cover));
		}
		if (v >= 0) {
			ring(out, u, v, fine, t);
		}
	}

	private void ball(Rgb out, double u, double v, double w, double fine, double[] pre) {
		double lat = -v * KC + w * K;
		double lon = angle(u, v * K + w * KC);
		// Strömung: jedes Band zieht verschieden schnell, der Sturm dreht sich am Ort
		double ex = (lon - SX) / 0.40;
		double ey = (lat - SY) / 0.17;
		double eye = ex * ex + ey * ey;
		double calm = eye / (0.9 + eye);
		calm *= calm;
		double wind = (0.42 + 0.30 * wave(lat * 2.3 + 0.1)) * calm;
		double turn = 1.5 * Math.exp(-eye * 0.9);
		double r = 0;
		double g = 0;
		double b = 0;
		for (int i = 0; i < 2; i++) {
			double phase = pre[6 + i];
			double part = i == 0 ? pre[8] : 1 - pre[8];
			double sx = lon - wind * phase;
			double sy = lat;
			if (turn > 0.01) {
				double a = turn * phase;
				double c = 1 - a * a * 0.5 + a * a * a * a / 24;
				double s = a - a * a * a / 6;
				sx = SX + (ex * c - ey * s) * 0.40 - wind * phase;
				sy = SY + (ex * s + ey * c) * 0.17;
			}
			long q = clouds.soft(sx, Math.max(-0.99, Math.min(0.99, sy)), 0.005);
			r += Relief.red(q) * part;
			g += Relief.green(q) * part;
			b += Relief.blue(q) * part;
		}
		double light = u * LU + v * LV + w * LW;
		double day = Art.smooth(-0.16, 0.85, light);
		// Schatten der Ringe: Strahl zum Licht trifft die Ringebene
		if (lat < 0) {
			double s = -lat / LN;
			double hu = u + s * LU;
			double hv = v + s * LV;
			double hw = w + s * LW;
			double hit = Math.sqrt(hu * hu + hv * hv + hw * hw);
			if (hit > INNER && hit < OUTER) {
				day *= 1 - 0.80 * band(3, hit, 0.05 + fine);
			}
		}
		double limb = 0.55 + 0.45 * Math.min(1, w * 1.7);
		double k = 1.04 * day * limb;
		out.set(r * k + 0.020, g * k * (0.86 + 0.14 * day) + 0.012, b * k * (0.80 + 0.20 * day) + 0.050);
		// Dämmerung glüht, auf der Nachtseite ein kühler Saum
		double dusk = Math.max(0, 1 - Math.abs(light - 0.06) * 5);
		out.add(0xd0405a, 0.16 * dusk * dusk);
		double rim = 1 - w;
		rim *= rim;
		out.add(0xffd9a8, 0.55 * rim * rim * day);
		out.add(0x3f6cff, 0.34 * rim * rim * (1 - day));
	}

	/** atan2, schnell und auf etwa 0,0001 genau. */
	private static double angle(double y, double x) {
		double ax = Math.abs(x);
		double ay = Math.abs(y);
		double q = Math.min(ax, ay) / (Math.max(ax, ay) + 1e-12);
		double s = q * q;
		double a = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * q + q;
		if (ay > ax) {
			a = Math.PI / 2 - a;
		}
		if (x < 0) {
			a = Math.PI - a;
		}
		return y < 0 ? -a : a;
	}

	/** Sinus-Ersatz mit Periode 1, Bereich −1..1. */
	private static double wave(double v) {
		double f = Math.abs(Art.fract(v) * 2 - 1);
		return 2 * f * f * (3 - 2 * f) - 1;
	}

	/** Mittelwert des Ringverlaufs um den Radius {@code r} in der Breite {@code width}. */
	private double band(int channel, double r, double width) {
		return sum(ring[channel], r + width * 0.5, r - width * 0.5) / width;
	}

	private static double sum(double[] table, double hi, double lo) {
		return cumulative(table, hi) - cumulative(table, lo);
	}

	private static double cumulative(double[] table, double r) {
		double p = (r - INNER) / (OUTER - INNER) * STEPS;
		if (p <= 0) {
			return 0;
		}
		if (p >= STEPS) {
			return table[STEPS];
		}
		int i = (int) p;
		return table[i] + (table[i + 1] - table[i]) * (p - i);
	}

	private void ring(Rgb out, double u, double v, double fine, double t) {
		double vk = v / K;
		double r = Math.sqrt(u * u + vk * vk);
		if (r < INNER - 0.05 || r > OUTER + 0.05) {
			return;
		}
		// wie viel Ring ein Pixel hier überdeckt
		double foot = 1.2 * fine * Math.sqrt(u * u + vk * vk / (K * K)) / r;
		double alpha = band(3, r, foot);
		if (alpha < 0.004) {
			return;
		}
		double cr = band(0, r, foot);
		double cg = band(1, r, foot);
		double cb = band(2, r, foot);
		double turn = angle(vk, u) / Art.TAU + 1;
		// Verdichtungen laufen mit den Ringen um
		double k = 1.02 + 0.16 * wave(turn * 3 - t + r * 1.4) * wave(turn * 5 - 2 * t - r * 2.3 + 0.3);
		// Schatten des Planeten auf den Ringen (Punkt in der Ringebene: u, vk*K, vk*KC)
		double toLight = u * LU + v * LV + vk * KC * LW;
		double shadow = 1;
		if (toLight < 0) {
			double miss = Math.sqrt(Math.max(0, r * r - toLight * toLight));
			shadow = 0.07 + 0.93 * Art.smooth(0.94, 1.05, miss);
		}
		k *= shadow * (0.86 + 0.20 * Art.smooth(-0.25, 0.25, v));
		out.set(out.r * (1 - alpha) + cr * k, out.g * (1 - alpha) + cg * k, out.b * (1 - alpha) + cb * k);

		// Eisbrocken: Spuren mit Zellen, jede Spur rückt je Schleife um ein ganzes Muster weiter
		double lane = (r - INNER) / 0.058;
		int l = (int) Math.floor(lane);
		int step = l < 6 ? 14 : 12;
		double cell = turn * 84 - t * step;
		int c = (int) Math.floor(cell);
		int id = Math.floorMod(c, step);
		if (Art.rnd(id, l, 91) < 0.34) {
			double a = (cell - c - 0.25 - 0.5 * Art.rnd(id, l, 92)) * r * Art.TAU / 84;
			double d = (lane - l - 0.2 - 0.6 * Art.rnd(id, l, 93)) * 0.058;
			double real = 0.005 + 0.016 * Art.rnd(id, l, 94) * Art.rnd(id, l, 95);
			double size = real + foot * 0.45; // aus der Ferne größer, aber schwächer statt flimmernd
			double q = (a * a + d * d) / (size * size);
			if (q < 9) {
				double blink = 0.55 + 0.45 * wave(t * 2 + Art.rnd(id, l, 96));
				out.add(0xfff3dc, Math.exp(-q * 1.3) * blink * shadow * Math.min(1, alpha * 2) * Math.min(1, 1.5 * real / size));
			}
		}
	}

	/** Ringverlauf malen und aufsummieren; Farben sind schon mit der Deckung malgenommen. */
	private static double[][] rings() {
		double[][] sum = new double[4][STEPS + 1];
		Rgb c = new Rgb();
		double step = (OUTER - INNER) / STEPS;
		int[] tones = {0x6e4a63, 0x9c6a6a, 0xe0a983, 0xffe4bd, 0xf4c79c, 0xfff0d6, 0xd9a28f, 0xb58bb0, 0xcdb2dc, 0x8d84c4};
		for (int i = 0; i < STEPS; i++) {
			double p = (i + 0.5) / STEPS;
			double groove = Art.noise(p * 90, 0.5, 31);
			double fine = Art.noise(p * 260, 0.5, 32);
			double broad = Art.noise(p * 17, 0.5, 33);
			double a = p < 0.20 ? 0.16 + 0.45 * Art.smooth(0, 0.2, p) * (0.5 + groove) : 0.97 - 0.20 * groove * broad;
			if (p > 0.66) {
				a = 0.80 - 0.16 * groove;
			}
			a *= Art.smooth(0, 0.012, p) * Art.smooth(0.925, 0.915, p);
			a *= 1 - 0.95 * Art.smooth(0.605, 0.615, p) * Art.smooth(0.670, 0.660, p); // große Lücke
			a *= 1 - 0.9 * Art.smooth(0.836, 0.840, p) * Art.smooth(0.852, 0.848, p); // schmale Lücke
			a *= 1 - 0.7 * Art.smooth(0.196, 0.202, p) * Art.smooth(0.214, 0.208, p);
			a = Math.max(a, 0.75 * Art.smooth(0.968, 0.976, p) * Art.smooth(0.992, 0.984, p)); // dünner Außenring
			c.ramp(tones, p + 0.10 * (broad - 0.5)).mul(0.62 + 0.30 * groove + 0.24 * fine);
			sum[0][i + 1] = sum[0][i] + c.r * a * step;
			sum[1][i + 1] = sum[1][i] + c.g * a * step;
			sum[2][i + 1] = sum[2][i] + c.b * a * step;
			sum[3][i + 1] = sum[3][i] + a * step;
		}
		return sum;
	}

	private void ground(Rgb out, double x, double y, double px, double[] pre, double limb) {
		double haze = Art.clamp01(1 - limb * 5);
		out.add(0x59b8ff, 0.46 * haze * haze * haze * haze * haze * haze);
		long v = moon.soft(x - pre[4], y - pre[5], px);
		double a = Relief.alpha(v);
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		if (a <= 0) {
			return;
		}
		double nz = Math.sqrt(Math.max(0.03, 1 - nx * nx - ny * ny));
		double cold = Math.max(0, -0.62 * nx - 0.62 * ny + 0.30 * nz);
		double warm = Math.max(0, 0.15 * nx - 0.80 * ny + 0.10 * nz);
		double r = Relief.red(v);
		double g = Relief.green(v);
		double b = Relief.blue(v);
		double rim = Math.exp(limb * 90);
		double or = r * (0.10 + 1.20 * cold + 1.15 * warm) + 0.35 * rim;
		double og = g * (0.12 + 1.35 * cold + 0.50 * warm) + 0.62 * rim;
		double ob = b * (0.18 + 1.45 * cold + 0.28 * warm) + 0.85 * rim;
		out.set(Art.mix(out.r, or, a), Art.mix(out.g, og, a), Art.mix(out.b, ob, a));
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Nebel: ein heller Zug von links unten nach rechts oben, davor dunkle Staubwolken. */
	private static void sky(Relief.Brush b, double x, double y, double px) {
		double wx = Art.fbm(x * 2.1 + 3, y * 2.1, 4, 11) - 0.5;
		double wy = Art.fbm(x * 2.1 + 20, y * 2.1 + 8, 4, 12) - 0.5;
		double qx = x + 0.55 * wx;
		double qy = y + 0.55 * wy;
		double lane = (qx - 0.5) * 0.62 + (qy - 0.72) * 0.78;
		double veil = Math.exp(-lane * lane / 0.075);
		double puff = Art.fbm(qx * 3.4, qy * 3.4, 5, 13);
		double wisp = 1 - Math.abs(Art.fbm(qx * 4.2 + 9, qy * 4.2, 4, 14) * 2 - 1);
		Rgb c = b.color;
		c.ramp(SPACE, 0.10 + veil * (0.10 + 0.95 * Art.smooth(0.30, 0.78, puff)));
		c.add(0x1a8fa8, 0.55 * veil * Art.smooth(0.45, 0.75, Art.fbm(qx * 2.6 + 40, qy * 2.6, 4, 15)));
		c.add(0xff7fb0, 0.24 * veil * Math.pow(wisp, 7) * Art.smooth(0.4, 0.7, puff));
		double dust = Art.smooth(0.50, 0.68, Art.fbm(qx * 3.0 + 70, qy * 3.0 + 5, 5, 16));
		c.mul(1 - 0.72 * dust);
		c.mul(0.55 + 0.45 * Art.smooth(0, 0.35, y));
	}

	/** Wolkenbänder: x = Länge, y = Sinus der Breite. */
	private static void clouds(Relief.Brush b, double x, double y, double px) {
		double ex = (x - SX) / 0.40;
		double ey = (y - SY) / 0.17;
		double eye = Math.sqrt(ex * ex + ey * ey);
		// Bänder weichen dem Sturm aus, ihre Ränder verwirbeln
		double push = 0.10 * Math.signum(ey) * Math.exp(-eye * eye * 0.55) * Math.min(1, Math.abs(ey));
		double lat = y - push;
		double curl = Art.fbm(x * 2.6 + 5, lat * 9, 4, 41) - 0.5;
		double small = Art.fbm(x * 8 + 2.5 * curl, lat * 34, 4, 42) - 0.5;
		// um den Pol laufen die Längen zusammen: dort Muster von oben gesehen
		double pole = Art.smooth(0.62, 0.86, y);
		if (pole > 0) {
			double ring = Math.sqrt(Math.max(0, 1 - y * y));
			double ax = ring * Math.cos(x);
			double ay = ring * Math.sin(x);
			curl = Art.mix(curl, Art.fbm(ax * 5 + 3, ay * 5 + 3, 4, 45) - 0.5, pole);
			small = Art.mix(small, Art.fbm(ax * 14 + 4 * curl, ay * 14 + 9, 4, 46) - 0.5, pole);
		}
		double p = (1 - lat) * 0.5 + 0.034 * curl + 0.020 * small;
		Rgb c = b.color;
		c.ramp(BANDS, p);
		double streak = Art.fbm(x * 3.5 + 3 * curl, (lat + 0.03 * curl) * 60, 3, 43) - 0.5;
		c.mul(1 + 0.46 * (streak * (1 - pole) + small * pole));
		double lace = 1 - Math.abs(2 * Art.fbm(x * 7 + 4 * curl, lat * 22 + 3 * curl, 4, 44) - 1);
		c.mix(0xfff3da, (1 - pole) * 0.34 * Art.smooth(0.80, 0.99, lace));
		if (eye < 1.6) {
			// Sturm: Spirale in Rostrot mit hellem Saum
			double a = Math.atan2(ey, ex) + 7.5 * Math.sqrt(eye) + 0.9 * curl;
			double arm = 0.5 + 0.5 * Math.sin(2 * a + 4 * small);
			double in = Art.smooth(1.04, 0.90, eye + 0.10 * small);
			c.mix(0xfff0d2, 0.75 * Art.smooth(1.32, 1.05, eye + 0.2 * small));
			int[] storm = {0x7c2434, 0xb5403a, 0xe0734a, 0xf6b27c};
			c.mixRamp(storm, 0.12 + 0.34 * arm + 0.42 * eye + 0.5 * small, in);
		}
	}

	/** Sternfeld in zwei Größen; extra = Takt des Funkelns. */
	private static void stars(Relief.Brush b, double x, double y, double px) {
		int[] tint = {0xffffff, 0xbfd4ff, 0xffe0b8, 0xd9c2ff};
		for (int size = 0; size < 3; size++) {
			double cells = size == 0 ? 46 : size == 1 ? 17 : 4.5;
			double gx = (x + 1) * cells;
			double gy = (y + 1) * cells;
			int ix = (int) gx;
			int iy = (int) gy;
			if (Art.rnd(ix, iy, 71 + size) > (size == 0 ? 0.24 : size == 1 ? 0.20 : 0.34)) {
				continue;
			}
			double edge = size == 0 ? 0.08 : size == 1 ? 0.12 : 0.24;
			double dx = (gx - ix - edge - (1 - 2 * edge) * Art.rnd(ix, iy, 74 + size)) / cells;
			double dy = (gy - iy - edge - (1 - 2 * edge) * Art.rnd(ix, iy, 77 + size)) / cells;
			double r = Math.sqrt(dx * dx + dy * dy);
			double big = size == 0 ? 0.0011 : size == 1 ? 0.0022 : 0.0042;
			double lum = Art.cover(r - big, px) * (size == 0 ? 0.25 + 0.5 * Art.rnd(ix, iy, 80) : 1);
			if (size > 0) {
				lum += 0.5 * Math.exp(-r / (big * 1.8));
			}
			if (size == 2) {
				// Strahlenkreuz
				double ax = Math.abs(dx);
				double ay = Math.abs(dy);
				double len = 0.045;
				lum += Art.clamp01(1 - ax / len) * Math.exp(-ay / 0.0013) * 0.7 + Art.clamp01(1 - ay / len) * Math.exp(-ax / 0.0013) * 0.7;
			}
			if (lum > 0.004) {
				b.color.add(tint[Art.hash(ix, iy, 83) >>> 30], lum * 0.85);
				b.extra = Art.rnd(ix, iy, 84);
			}
		}
	}

	/** Oberfläche des Eismonds: Krater in drei Größen, zum Horizont hin gestaucht. */
	private static void moon(Relief.Brush b, double x, double y, double px) {
		double dx = x - MX;
		double dy = y - MY;
		double r = Math.sqrt(dx * dx + dy * dy);
		b.alpha = Art.cover(r - MR, px);
		if (r > MR + 0.004) {
			return;
		}
		double deep = Math.acos(Math.min(1, r / MR));
		double sx = Math.atan2(dx, -dy) * MR;
		double sy = deep * MR;
		double squash = Math.max(0.05, Math.sin(deep));
		double rough = Art.fbm(sx * 7, sy * 7, 5, 51);
		double h = 0.030 * Art.fbm(sx * 3 + 9, sy * 3, 3, 52) + 0.020 * rough;
		double tone = 0.25 + 0.55 * rough;
		double ground = h;
		double wx = sx + 0.030 * (Art.fbm(sx * 11, sy * 11, 3, 65) - 0.5);
		double wy = sy + 0.030 * (Art.fbm(sx * 11 + 30, sy * 11, 3, 66) - 0.5);
		for (int size = 0; size < 3; size++) {
			double cells = size == 0 ? 3.6 : size == 1 ? 9 : 24;
			double gx = (wx + 5) * cells;
			double gy = (wy + 5) * cells;
			int ix = (int) gx;
			int iy = (int) gy;
			for (int oy = -1; oy <= 1; oy++) {
				for (int ox = -1; ox <= 1; ox++) {
					int kx = ix + ox;
					int ky = iy + oy;
					if (Art.rnd(kx, ky, 53 + size) > (size == 0 ? 0.5 : size == 1 ? 0.34 : 0.26)) {
						continue;
					}
					double big = 0.20 + 0.26 * Art.rnd(kx, ky, 56 + size);
					double fx = kx + 0.3 + 0.4 * Art.rnd(kx, ky, 59 + size) - gx;
					double fy = ky + 0.3 + 0.4 * Art.rnd(kx, ky, 62 + size) - gy;
					double q = Math.sqrt(fx * fx + fy * fy) / big;
					if (q < 1.7) {
						double tall = big / cells * 0.36;
						// Schüssel mit flachem Boden, runder Wall, Auswurf; Altes darunter wird eingeebnet
						double wall = Math.exp(-(q - 1) * (q - 1) * (q < 1 ? 42 : 14));
						double pit = Art.smooth(1.0, 0.62, q);
						h = Art.mix(h, ground, 0.75 * pit) + tall * ((size == 2 ? 0.30 : 0.55) * wall - 0.85 * pit);
						tone += (-0.13 * pit + 0.17 * wall) * (size == 2 ? 0.6 : 1);
						if (size == 0) {
							h += tall * 0.45 * Math.exp(-q * q * 40); // Zentralberg
						}
					}
				}
			}
		}
		b.color.ramp(ICE, tone);
		b.color.mul(0.35 + 0.65 * Art.smooth(0.42, 0.02, MR - r));
		b.h = h * (0.35 + 0.65 * Art.smooth(0, 0.3, squash));
		b.nx = dx / MR * 0.6;
		b.ny = dy / MR * 0.45;
	}
}
