package dev.salamiclient.capes.art;

/**
 * Neon: eine Fuchsmaske aus Leuchtröhren in Türkis und Magenta an einer dunklen Technikwand.
 * Lichtwellen laufen die Röhren hinauf bis in die Ohrspitzen, Impulse fließen durch die
 * Leiterbahnen nach außen, und die Wand glimmt im Takt mit.
 */
final class NeonCape extends CapeDesign {
	/** Mitte und Maßstab der Maske. */
	private static final double CX = 0.5;
	private static final double CY = 0.690;
	private static final double S = 0.405;
	private static final double FAR = 9;

	/** Röhren der rechten Hälfte (gespiegelt), Linienzüge in Maskenmaßen. */
	private static final double[][] CYAN = {
		// Umriss: Stirn, Ohr, Wange, Kinn
		{0.00, -0.40, 0.25, -0.50, 0.80, -1.22, 0.96, -0.34, 0.90, 0.06, 1.06, 0.46, 0.74, 0.54, 0.62, 0.80, 0.34, 0.88, 0.15, 1.20, 0.00, 1.28},
		// Schnauze
		{0.15, 0.10, 0.20, 0.52, 0.10, 0.80},
	};
	private static final double[][] PINK = {
		// Innenohr
		{0.47, -0.53, 0.74, -0.90, 0.80, -0.36},
		// Stirnzeichen
		{0.00, -0.20, 0.09, -0.02, 0.00, 0.24, -0.09, -0.02, 0.00, -0.20},
		// Wangenstriche
		{0.88, 0.32, 0.56, 0.36},
		{0.60, 0.62, 0.38, 0.54},
	};
	/** Augen und Nase als gefüllte Flächen. */
	private static final double[] EYE = {0.22, 0.20, 0.36, 0.02, 0.72, -0.14, 0.62, 0.12, 0.42, 0.25};
	private static final double[] NOSE = {-0.14, 0.86, 0.14, 0.86, 0.07, 0.99, 0.00, 1.05, -0.07, 0.99};

	/** Maske: Ecken (x, y, Höhe) und Dreiecke der rechten Hälfte, wie aus Blech gefaltet. */
	private static final double[] POINTS = {
		0.00, -0.40, 0.10, 0.25, -0.50, 0.07, 0.80, -1.22, 0.00, 0.96, -0.34, 0.00, 0.90, 0.06, 0.00, // 0–4 Stirn, Ohr, Schläfe
		1.06, 0.46, -0.04, 0.74, 0.54, 0.00, 0.62, 0.80, 0.00, 0.34, 0.88, 0.05, 0.15, 1.20, 0.06, 0.00, 1.28, 0.08, // 5–10 Wange, Kinn
		0.00, 0.06, 0.30, 0.15, 0.10, 0.22, 0.00, 0.50, 0.46, 0.20, 0.52, 0.26, 0.10, 0.80, 0.30, 0.00, 0.80, 0.50, // 11–16 Schnauze
		0.55, -0.30, 0.20, 0.47, 0.06, 0.06, 0.62, -0.62, -0.06, // 17 Braue, 18 Auge, 19 Ohrmuschel
	};
	private static final int[] FACES = {
		0, 1, 12, 0, 12, 11, 1, 17, 12, 1, 19, 17, 1, 2, 19, 2, 3, 19, 19, 3, 17, 17, 3, 4, 17, 4, 18, 12, 17, 18,
		18, 4, 6, 4, 5, 6, 12, 18, 14, 18, 6, 14, 14, 6, 7, 14, 7, 8, 14, 8, 15, 15, 8, 9, 15, 9, 10, 15, 10, 16,
		11, 12, 14, 11, 14, 13, 13, 14, 15, 13, 15, 16,
	};
	/** Halter der Röhre am Umriss (Weglängen). */
	private static final double[] CLIPS = {0.62, 1.42, 2.27, 3.38};

	/** Leiterbahnen der rechten Hälfte: Startpunkt, Knicke, Ende mit Lötauge (Malfläche, von der Mitte aus). */
	private static final double[][] TRACES = {
		{0.000, 1.208, 0.000, 1.60},
		{0.034, 1.192, 0.034, 1.345, 0.090, 1.401, 0.090, 1.60},
		{0.068, 1.166, 0.068, 1.300, 0.148, 1.380, 0.148, 1.500},
		{0.102, 1.110, 0.102, 1.255, 0.206, 1.359, 0.206, 1.60},
		{0.136, 1.048, 0.136, 1.210, 0.264, 1.338, 0.264, 1.440},
		{0.170, 1.036, 0.170, 1.165, 0.322, 1.317, 0.322, 1.60},
		{0.236, 1.018, 0.236, 1.150, 0.380, 1.294, 0.380, 1.520},
		{0.300, 0.909, 0.300, 1.085, 0.436, 1.221, 0.436, 1.60},
		{0.000, 0.527, 0.000, 0.250},
		{0.040, 0.512, 0.040, 0.300, 0.080, 0.260, 0.080, 0.00},
		{0.080, 0.496, 0.080, 0.370, 0.150, 0.300, 0.150, 0.130},
		{0.450, 0.00, 0.450, 0.388, 0.418, 0.420},
	};

	private final Relief wall = new Relief(0, 0, 1, HEIGHT, NeonCape::wall);
	private final Relief light = new Relief(0, 0, 1, HEIGHT, NeonCape::light);
	private final Relief wingWall = new Relief(-0.2, 0, 1, HEIGHT, NeonCape::wingWall);
	private final Relief wingLight = new Relief(-0.2, 0, 1, HEIGHT, (b, x, y, px) -> glow(b, CX + (x - 0.46) * 0.92, CY + (y - 0.98) * 1.15, px, false));

	NeonCape() {
		super("neon", 40, 70);
	}

	/** 0 Zeit, 1 Helligkeit Türkis, 2 Magenta, 3 Augen, 4–5 Richtung des kreisenden Lichts auf der Maske. */
	@Override
	protected double[] prepare(double t) {
		double s = Math.sin(Art.TAU * t);
		double eyes = 0.5 + 0.5 * Math.sin(Art.TAU * t + 2.4);
		return new double[] {t, 0.96 + 0.10 * s, 0.98 + 0.12 * Math.sin(Art.TAU * t + 2.1), 0.86 + 0.34 * eyes,
			0.62 * Math.cos(Art.TAU * t), -0.30 + 0.42 * Math.sin(Art.TAU * t)};
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px, t);
			return;
		}
		boolean wing = face == WING;
		long w = wing ? wingWall.at(x, y, px) : wall.at(x, y, px);
		long g = wing ? wingLight.at(x, y, px) : light.at(x, y, px);
		double cyan = Relief.red(g);
		double pink = Relief.green(g);
		cyan *= cyan * pre[1];
		pink *= pink * pre[2];

		// Wand: das Licht kommt von der Maske, Kanten leuchten auf der zugewandten Seite
		double dx = (wing ? 0.46 : CX) - x;
		double dy = (wing ? 0.98 : CY) - y;
		double len = 1 / Math.sqrt(dx * dx + dy * dy + 0.03);
		double nx = Relief.nx(w);
		double ny = Relief.ny(w);
		double facing = (nx * dx + ny * dy) * len;
		double diffuse = Math.max(0, 0.42 + 1.3 * facing);
		double gloss = Relief.gloss(w);
		double wr = Relief.red(w);
		double wg = Relief.green(w);
		double wb = Relief.blue(w);
		double sky = Math.max(0, 1.05 - 0.8 * ny - 0.4 * nx);
		double mask = Relief.extra(w);
		if (mask > 0) {
			// Facetten der Maske spiegeln ein langsam kreisendes Licht
			double lean = Math.max(0, 0.42 + nx * pre[4] + ny * pre[5]);
			lean *= lean;
			sky = Art.mix(sky, 0.34 + 4.0 * lean, mask);
			diffuse = Art.mix(diffuse, 0.16 + 0.95 * lean, mask);
			gloss *= 1 - 0.8 * mask;
		}
		double edge = Math.max(0, facing);
		edge *= edge * gloss * 2.4;
		double lc = cyan * (diffuse + edge);
		double lp = pink * (diffuse + edge);
		out.set(
			wr * (0.40 * sky + 0.4 * lc + 7.0 * lp) + 0.010 * cyan + 0.11 * pink,
			wg * (0.40 * sky + 5.2 * lc + 0.7 * lp) + 0.075 * cyan + 0.012 * pink,
			wb * (0.46 * sky + 5.6 * lc + 4.2 * lp) + 0.100 * cyan + 0.085 * pink);

		// Leiterbahnen mit laufenden Impulsen
		double phase = Relief.extra(g);
		double trace = Relief.blue(g);
		if (trace > 0.01) {
			double run = Art.fract(phase - t);
			double pulse = run * run;
			pulse *= pulse;
			pulse = pulse * pulse * Art.smooth(1, 0.965, run);
			boolean rosy = Relief.alpha(g) > 0.5;
			out.add(rosy ? 0xff2f9e : 0x18d8ff, trace * (0.16 + 1.10 * pulse));
			out.add(0xffffff, trace * pulse * 0.65);
		}
		// Röhren: dunkler Glasrand, sattes Gas, weißglühender Kern; eine Welle läuft hinauf
		double tube = Relief.gloss(g);
		if (tube > 0.01) {
			double kind = Relief.alpha(g);
			boolean rosy = kind > 0.25;
			double run = Art.fract(phase - t);
			double crest = Math.max(0, 1 - Math.abs(run - 0.5) * 3.6);
			crest *= crest * (3 - 2 * crest);
			double body = Math.min(1, tube * 4);
			double gas = Art.smooth(0.20, 0.62, tube);
			double core = Art.smooth(0.66, 1.0, tube);
			out.mul(1 - body);
			if (kind > 0.75) {
				// Augen und Nase: Leuchtfläche mit feinen Zeilen
				double line = 1 - 0.30 * Art.smooth(0.003, 0.0015, px) * (0.5 + 0.5 * Math.cos(y * Art.TAU / 0.0085)) * (1 - core);
				out.add(0xff1c86, body * (0.70 + 0.35 * gas) * line);
				out.add(0xffe0f0, core * pre[3] * 0.95);
				return;
			}
			double power = (rosy ? pre[2] : pre[1]) * (0.86 + 0.30 * crest);
			out.add(rosy ? 0xc60a72 : 0x0486cf, body * (1 - gas) * 0.8 * power);
			out.add(rosy ? 0xff2a98 : 0x0fd2ff, gas * power);
			out.add(rosy ? 0xffe2f2 : 0xe4fdff, core * power * (0.62 + 0.55 * crest));
		}
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Wand: versetzte Platten mit Fasen, Schrauben, Lüftungsschlitzen und feinem Bürstenstrich. */
	private static void wall(Relief.Brush b, double x, double y, double px) {
		plates(b, x, y, px);
		mask(b, Math.abs(x - CX) / S, (y - CY) / S, px / S);
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.color.mul(0.55 + 0.45 * Art.smooth(0, 0.12, edge));
	}

	private static void wingWall(Relief.Brush b, double x, double y, double px) {
		plates(b, 0.5 + (x - 0.46) * 0.8, 0.70 + (y - 0.95), px);
		mask(b, Math.abs(x - 0.46) * 0.92 / S, (y - 0.98) * 1.15 / S, px / S);
	}

	/** Gefaltete Maske vor der Wand, samt Schatten und den Haltern der Röhre. */
	private static void mask(Relief.Brush b, double x, double y, double px) {
		if (x > 1.3 || y < -1.45 || y > 1.52) {
			return;
		}
		double[] line = CYAN[0];
		double out = outline(x, y);
		if (out > 0.2) {
			return;
		}
		b.color.mul(1 - 0.55 * Art.smooth(0.12, -0.02, outline(x, y - 0.05)));
		double cover = Art.cover(out, px);
		if (cover > 0) {
			double best = FAR;
			int face = 0;
			for (int i = 0; i < FACES.length; i += 3) {
				double d = triangle(FACES[i] * 3, FACES[i + 1] * 3, FACES[i + 2] * 3, x, y);
				if (d < best) {
					best = d;
					face = i;
					if (d < 0) {
						break;
					}
				}
			}
			int p = FACES[face] * 3;
			int q = FACES[face + 1] * 3;
			int r = FACES[face + 2] * 3;
			double ax = POINTS[q] - POINTS[p];
			double ay = POINTS[q + 1] - POINTS[p + 1];
			double az = POINTS[q + 2] - POINTS[p + 2];
			double bx = POINTS[r] - POINTS[p];
			double by = POINTS[r + 1] - POINTS[p + 1];
			double bz = POINTS[r + 2] - POINTS[p + 2];
			double nz = ax * by - ay * bx;
			double nx = (ay * bz - az * by) / nz;
			double ny = (az * bx - ax * bz) / nz;
			double len = Math.sqrt(nx * nx + ny * ny + 1);
			// innerhalb eines Blechs leicht gewölbt, die Falze fangen Licht
			double seam = 0.35 * Art.smooth(0.022, 0.0, -best) + 1.5 * Art.cover(-best - 0.0035, px);
			double grain = Art.noise(x * 9 + face, y * 150 + x * 60, 29) - 0.5;
			b.color.mix(0x2a2058, cover);
			b.color.mul(1 + cover * (0.16 * grain + seam * Art.smooth(0.0, 0.05, -out)));
			b.surface(cover, 0.8, 0, 0, 0);
			b.nx = Art.mix(b.nx, nx / len, cover);
			b.ny = Art.mix(b.ny, ny / len, cover);
			b.extra = cover;
		}
		if (Math.abs(out) > 0.08) {
			return;
		}
		double[] hit = {FAR, 0};
		path(hit, line, x, y);
		for (double at : CLIPS) {
			double along = Math.abs(hit[1] - at);
			double clip = Math.max(along - 0.028, hit[0] - 0.050);
			if (clip < 0.02) {
				double on = Art.cover(clip, px);
				b.color.mul(1 - 0.6 * Art.smooth(0.02, 0, clip) * (1 - on));
				b.color.mix(0x59648a, on);
				b.color.mul(1 - on * 0.75 * Art.cover(Math.abs(hit[0] - 0.036) - 0.004, px));
				b.surface(on, 1, 0, 0, 0.012 * Art.smooth(0, -0.012, clip));
				b.extra *= 1 - on;
			}
		}
	}

	/** Abstand zum Umriss der Maske, innen negativ (x ab der Mitte nach außen). */
	private static double outline(double x, double y) {
		double[] hit = {FAR, 0};
		path(hit, CYAN[0], x, y);
		double[] p = CYAN[0];
		boolean in = false;
		int n = p.length;
		for (int i = 0, j = n - 2; i < n; j = i, i += 2) {
			if (p[i + 1] > y != p[j + 1] > y && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) {
				in = !in;
			}
		}
		return in ? -hit[0] : hit[0];
	}

	/** Abstand zu den Seiten eines Dreiecks, innen negativ. */
	private static double triangle(int a, int b, int c, double x, double y) {
		double turn = (POINTS[b] - POINTS[a]) * (POINTS[c + 1] - POINTS[a + 1]) - (POINTS[b + 1] - POINTS[a + 1]) * (POINTS[c] - POINTS[a]);
		double s = turn > 0 ? 1 : -1;
		return Math.max(side(a, b, x, y) * s, Math.max(side(b, c, x, y) * s, side(c, a, x, y) * s));
	}

	private static double side(int a, int b, double x, double y) {
		double dx = POINTS[b] - POINTS[a];
		double dy = POINTS[b + 1] - POINTS[a + 1];
		return (dy * (x - POINTS[a]) - dx * (y - POINTS[a + 1])) / Math.sqrt(dx * dx + dy * dy);
	}

	private static void plates(Relief.Brush b, double x, double y, double px) {
		double mx = Math.abs(x - 0.5);
		// Sechseckplatten
		double size = 0.150;
		double hx = mx / size;
		double hy = (y - 0.70) / size;
		double ax = hx - Math.rint(hx);
		double row = 1.7320508;
		double ay = hy - Math.rint(hy / row) * row;
		double bx = hx - 0.5 - Math.rint(hx - 0.5);
		double by = hy - row / 2 - Math.rint((hy - row / 2) / row) * row;
		double cx = ax;
		double cy = ay;
		int id = (int) Math.rint(hx) * 2 + 40 * (int) Math.rint(hy / row) * 2;
		if (bx * bx + by * by < ax * ax + ay * ay) {
			cx = bx;
			cy = by;
			id = (int) Math.rint(hx - 0.5) * 2 + 1 + 40 * ((int) Math.rint((hy - row / 2) / row) * 2 + 1);
		}
		double hex = Math.max(Math.abs(cx), Math.abs(cx) * 0.5 + Math.abs(cy) * 0.8660254);
		double in = (0.5 - hex) * size;
		double pick = Art.rnd(id, 3, 17);
		double brush = Art.noise(x * 26 + pick * 40, y * 420, 23) - 0.5;
		b.color.set(0x18203a).mix(0x261a40, Art.smooth(0.5, 1.6, y)).mul(0.80 + 0.45 * pick + 0.22 * brush);
		b.gloss = 0.55 + 0.35 * pick;
		// Fuge und Fase
		b.h = 0.010 * Art.smooth(0.002, 0.011, in) + 0.004 * pick;
		b.color.mul(0.20 + 0.80 * Art.smooth(0.001, 0.0045, in));
		// innere Nut
		double groove = Math.abs(in - 0.019);
		b.h -= 0.0016 * Art.smooth(0.0022, 0.0006, groove);
		b.color.mul(1 - 0.40 * Art.cover(groove - 0.0008, px));
		double lx = cx * size;
		double ly = cy * size;
		if (pick < 0.30) {
			// Lüftung
			double slot = Math.abs(ly / 0.013 - Math.rint(ly / 0.013)) * 0.013 - 0.0034;
			double open = Math.max(slot, Math.max(Math.abs(lx) - 0.032, Math.abs(ly) - 0.030));
			b.h -= 0.006 * Art.smooth(0.0015, -0.0015, open);
			b.color.mul(1 - 0.85 * Art.cover(open, px));
		} else if (pick < 0.62) {
			// Schrauben in drei Ecken
			for (int i = 0; i < 3; i++) {
				double a = Art.TAU * (i / 3.0 + 1 / 12.0) + (pick < 0.45 ? Math.PI : 0);
				double sx = lx - 0.062 * Math.cos(a);
				double sy = ly - 0.062 * Math.sin(a);
				double r = Math.sqrt(sx * sx + sy * sy);
				if (r < 0.010) {
					b.color.mix(0x2c3550, Art.cover(r - 0.0060, px));
					b.h += 0.0035 * Art.smooth(0.0065, 0.0045, r) - 0.003 * Art.smooth(0.0010, 0.0004, Math.abs(sx * 0.8 + sy * 0.6)) * (r < 0.005 ? 1 : 0);
					b.color.mul(1 - 0.6 * Art.smooth(0.0095, 0.0065, r) * (r > 0.0062 ? 1 : 0));
				}
			}
		} else if (pick > 0.86) {
			// kleiner Chip mit Beinchen
			double chip = Math.max(Math.abs(lx), Math.abs(ly)) - 0.022;
			double legs = Math.max(Math.abs(Math.abs(ly) - 0.026) - 0.004, Math.abs(lx / 0.008 - Math.rint(lx / 0.008)) * 0.008 - 0.0018);
			legs = Math.max(legs, Math.abs(lx) - 0.019);
			b.color.mix(0x6a7488, Art.cover(legs, px));
			b.color.mix(0x0a0d18, Art.cover(chip, px));
			b.h += 0.005 * Art.smooth(0.001, -0.002, chip);
		}
	}

	private static void light(Relief.Brush b, double x, double y, double px) {
		glow(b, x, y, px, true);
	}

	/**
	 * Licht als Karte: Rot/Grün = Schein Türkis/Magenta (Wurzel), Blau = Leiterbahn, Glanz = Röhre
	 * (1 = Kernmitte), alpha = Farbe (1 = Magenta), extra = Stelle auf dem Weg der Impulse.
	 */
	private static void glow(Relief.Brush b, double x, double y, double px, boolean traces) {
		double mx = Math.abs(x - CX);
		double ux = mx / S;
		double uy = (y - CY) / S;
		double[] hit = {FAR, 0};
		double cyan = FAR;
		boolean clip = false;
		for (double[] line : CYAN) {
			hit[0] = FAR;
			path(hit, line, ux, uy);
			if (hit[0] < cyan) {
				cyan = hit[0];
				for (double at : CLIPS) {
					clip |= line == CYAN[0] && Math.abs(hit[1] - at) < 0.028;
				}
			}
		}
		double pink = FAR;
		for (double[] line : PINK) {
			hit[0] = FAR;
			path(hit, line, ux, uy);
			pink = Math.min(pink, hit[0]);
		}
		cyan *= S;
		pink *= S;
		double eye = polygon(EYE, ux, uy) * S;
		double nose = polygon(NOSE, ux, uy) * S;
		double fill = Math.min(eye, nose);

		double near = Math.max(0, cyan);
		double nearPink = Math.max(0, Math.min(pink, fill));
		b.color.r = Math.sqrt(0.62 * Math.exp(-near / 0.016) + 0.30 * Math.exp(-near / 0.060) + 0.10 * Math.exp(-near / 0.20));
		b.color.g = Math.sqrt(0.62 * Math.exp(-nearPink / 0.016) + 0.30 * Math.exp(-nearPink / 0.050) + 0.07 * Math.exp(-nearPink / 0.18));

		double tubeC = clip ? 0 : round(cyan, 0.0115, px);
		double tubeP = round(pink, 0.0082, px);
		double flat = Art.cover(fill, px) * Math.min(1, 0.50 + 0.50 * Art.smooth(-0.002, -0.017, fill));
		if (tubeC > 0 || tubeP > 0 || flat > 0) {
			b.gloss = Math.max(tubeC, Math.max(tubeP, flat));
			b.alpha = flat >= b.gloss ? 1 : tubeP >= b.gloss ? 0.5 : 0;
			// die Welle steigt vom Kinn zu den Ohrspitzen
			b.extra = Art.fract(0.55 - 0.40 * uy);
			return;
		}
		b.alpha = 0;
		if (!traces) {
			return;
		}
		for (int i = 0; i < TRACES.length; i++) {
			double[] line = TRACES[i];
			if (Math.abs(mx - (line[0] + line[line.length - 2]) * 0.5) > Math.abs(line[0] - line[line.length - 2]) * 0.5 + 0.03) {
				continue;
			}
			hit[0] = FAR;
			path(hit, line, mx, y);
			double d = hit[0] - 0.0021;
			double lamp = Art.cover(d, px);
			int n = line.length;
			double ex = mx - line[n - 2];
			double ey = y - line[n - 1];
			double r = Math.sqrt(ex * ex + ey * ey);
			if (line[n - 1] > 0 && line[n - 1] < HEIGHT) {
				lamp = Math.max(lamp * (r < 0.009 ? 0 : 1), Art.cover(Math.abs(r - 0.0095) - 0.0024, px));
			}
			lamp = Math.max(lamp, 0.30 * Math.exp(-Math.max(0, d) / 0.0045));
			if (lamp > b.color.b) {
				b.color.b = lamp;
				b.alpha = i % 3 == 1 ? 1 : 0;
				b.extra = Art.fract(hit[1] + i * 0.37);
			}
		}
	}

	/** Querschnitt einer Röhre: 1 in der Mitte, 0 am Rand, Kante weich. */
	private static double round(double d, double radius, double px) {
		double cover = Art.cover(d - radius, px);
		if (cover <= 0) {
			return 0;
		}
		double q = Math.min(1, d / radius);
		return cover * (0.25 + 0.75 * Math.sqrt(1 - q * q));
	}

	/** Abstand zu einem Linienzug und Weglänge bis dahin (0..1 je Einheit), wenn er näher ist als der bisherige. */
	private static void path(double[] hit, double[] line, double x, double y) {
		double run = 0;
		for (int i = 0; i + 3 < line.length; i += 2) {
			double dx = line[i + 2] - line[i];
			double dy = line[i + 3] - line[i + 1];
			double len = Math.sqrt(dx * dx + dy * dy);
			double h = Art.clamp01(((x - line[i]) * dx + (y - line[i + 1]) * dy) / (len * len));
			double ex = x - line[i] - dx * h;
			double ey = y - line[i + 1] - dy * h;
			double d = Math.sqrt(ex * ex + ey * ey);
			if (d < hit[0]) {
				hit[0] = d;
				hit[1] = run + h * len;
			}
			run += len;
		}
	}

	/** Abstand zu einem Vieleck, innen negativ. */
	private static double polygon(double[] p, double x, double y) {
		double best = FAR;
		boolean in = false;
		int n = p.length;
		for (int i = 0, j = n - 2; i < n; j = i, i += 2) {
			best = Math.min(best, Art.segment(x, y, p[i], p[i + 1], p[j], p[j + 1]));
			if (p[i + 1] > y != p[j + 1] > y && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) {
				in = !in;
			}
		}
		return in ? -best : best;
	}

	/** Futter: dunkles Nachtblau mit feinen Sechsecken, durch die langsam ein Schimmer zieht. */
	private static void lining(Rgb out, double x, double y, double px, double t) {
		double hx = x / 0.125;
		double hy = y / 0.125;
		double row = 1.7320508;
		double ax = hx - Math.rint(hx);
		double ay = hy - Math.rint(hy / row) * row;
		double bx = hx - 0.5 - Math.rint(hx - 0.5);
		double by = hy - row / 2 - Math.rint((hy - row / 2) / row) * row;
		if (bx * bx + by * by < ax * ax + ay * ay) {
			ax = bx;
			ay = by;
		}
		double in = (0.5 - Math.max(Math.abs(ax), Math.abs(ax) * 0.5 + Math.abs(ay) * 0.8660254)) * 0.125;
		double wave = Math.max(0, Math.sin(Art.TAU * (y / HEIGHT + 0.25 * x + t)));
		out.set(0x101a34).mix(0x1c1038, y / HEIGHT);
		out.add(0x12c8f0, Art.cover(in - 0.0030, px) * (0.22 + 0.55 * wave * wave));
	}
}
