package dev.salamiclient.capes.art;

/**
 * Winterlandschaft (Weihnachts-Quest 2026): verschneite Berge und Tannen unter dem Vollmond,
 * eine Hütte mit warmem Licht, ein geschmückter Baum mit blinkenden Kugeln – und es schneit.
 */
final class WinterCape extends CapeDesign {
	private static final int[] SKY = {0x060b22, 0x0f1d44, 0x22406e, 0x5577a8};
	private static final int[] SNOW = {0xf4f8ff, 0xd8e4f6, 0xa9bddb};
	private static final int PINE = 0x0f3324;
	private static final int PINE_FAR = 0x24465a;
	/** Tannen: x, Fuß (y), Höhe, 1 = vorn (dunkel, mit Schnee), 0 = hinten. */
	private static final double[] PINES = {
		0.06, 1.24, 0.20, 0,
		0.17, 1.22, 0.15, 0,
		0.70, 1.20, 0.17, 0,
		0.80, 1.22, 0.22, 0,
		0.93, 1.24, 0.16, 0,
		0.02, 1.47, 0.34, 1,
		0.92, 1.45, 0.30, 1,
	};
	/** Geschmückter Baum: x, Fuß, Höhe. */
	private static final double[] XMAS = {0.36, 1.46, 0.36};
	private static final int[] BAUBLES = {0xff3b3b, 0xffd23b, 0x3bb2ff, 0xff7ad9};

	private final Drift far = new Drift(70, 1225, 0.006, 0.012, 0.03, false);
	private final Drift near = new Drift(26, 2412, 0.015, 0.026, 0.06, false);

	WinterCape() {
		super("winter", 48, 83);
	}

	@Override
	protected double[] prepare(double t) {
		double[] a = far.at(t);
		double[] b = near.at(t);
		double[] all = new double[a.length + b.length];
		System.arraycopy(a, 0, all, 0, a.length);
		System.arraycopy(b, 0, all, a.length, b.length);
		return all;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		out.ramp(SKY, y / 1.2);
		if (y < 0.95) {
			out.add(0xe6eeff, Art.star(x, y, 14, t, 0.45, 77) * 0.8);
		}
		// Vollmond mit Hof
		double mx = x - 0.72;
		double my = y - 0.26;
		double moon = Math.sqrt(mx * mx + my * my) - 0.095;
		out.add(0xbcd2ff, Math.exp(-Math.max(0, moon) / 0.12) * 0.35);
		out.mix(0xf6f3e6, Art.cover(moon, px) * (0.9 - 0.12 * Art.fbm(x * 14, y * 14, 3, 5)));

		// ferne Berge mit Schneekappen
		double peaks = Math.abs(Art.fract(x * 2.6 + 0.35) - 0.5) * 0.34;
		double ridge = 0.66 + peaks + 0.10 * Art.fbm(x * 4.2 + 1.3, 0.7, 4, 31);
		double mountain = Art.cover(ridge - y, px);
		if (mountain > 0) {
			double cap = Art.smooth(0.10, 0.03, y - ridge - 0.05 * Art.noise(x * 12, 1, 32));
			double side = Art.fract(x * 2.6 + 0.35) < 0.5 ? 1.0 : 0.78;
			out.mix(0x1b2d52, mountain);
			out.mix(0xd2e0f5, mountain * cap * 0.9 * side);
			out.mul(1 - 0.12 * mountain * (1 - side));
		}

		// Schneehügel hinten mit Tannen
		double hill = 1.20 - 0.06 * Math.sin(x * 5.0 + 0.8) - 0.03 * Art.fbm(x * 5, 2, 3, 33);
		for (int i = 0; i < PINES.length; i += 4) {
			if (PINES[i + 3] == 0) {
				pine(out, x, y, px, PINES[i], PINES[i + 1], PINES[i + 2], PINE_FAR, 0.55);
			}
		}
		out.mixRamp(SNOW, 0.35 + (y - hill) * 2.5, Art.cover(hill - y, px));

		// Hütte mit Licht im Fenster
		cabin(out, x, y, px, t);

		// vorderer Schnee
		double front = 1.42 - 0.04 * Math.sin(x * 3.7 + 2.1) - 0.02 * Art.fbm(x * 7, 4, 3, 34);
		for (int i = 0; i < PINES.length; i += 4) {
			if (PINES[i + 3] == 1) {
				pine(out, x, y, px, PINES[i], PINES[i + 1], PINES[i + 2], PINE, 0.9);
			}
		}
		xmasTree(out, x, y, px, t);
		double snowFront = Art.cover(front - y, px);
		out.mixRamp(SNOW, (y - front) * 1.8 + 0.05 * Art.fbm(x * 20, y * 20, 2, 35), snowFront);
		// Glitzern im Schnee
		if (snowFront > 0.5) {
			out.add(0xffffff, Art.star(x, y, 40, t, 0.12, 36) * 0.6);
		}

		// Schneefall
		for (int i = 0; i < far.count + near.count; i++) {
			int o = i * Drift.STRIDE;
			double dx = x - pre[o];
			double dy = y - pre[o + 1];
			double size = pre[o + 2];
			if (Math.abs(dx) > size * 1.6 || Math.abs(dy) > size * 1.6) {
				continue;
			}
			double d = Math.sqrt(dx * dx + dy * dy) - size * 0.55;
			double strength = i < far.count ? 0.75 : 0.95;
			out.add(0xcfe0ff, Art.glow(Math.max(0, d), size * 0.5) * 0.15 * strength);
			out.mix(0xffffff, Art.cover(d, px) * strength);
		}
		trim(out, face, x, y, px, 0xe8f2ff, 0.6);
	}

	/** Tanne in Stufen; {@code snow} = wie viel Schnee auf den Ästen liegt. */
	private static void pine(Rgb out, double x, double y, double px, double cx, double foot, double height, int color, double snow) {
		double top = foot - height;
		double v = (y - top) / height;
		if (v < 0 || v > 1.12 || Math.abs(x - cx) > height * 0.5) {
			return;
		}
		if (v > 0.9) {
			out.mix(0x2b1a12, Art.cover(Math.abs(x - cx) - height * 0.05, px));
			return;
		}
		double tier = Art.fract(v * 3.2);
		double half = height * 0.36 * (0.25 + 0.75 * v / 0.9) * (0.45 + 0.55 * tier);
		double d = Math.abs(x - cx) - half;
		double cover = Art.cover(d, px);
		out.mix(color, cover);
		out.mix(0xeef4ff, cover * snow * Art.smooth(0.3, 0.0, tier) * Art.smooth(-half, -half * 0.2, -Math.abs(x - cx)));
	}

	/** Der geschmückte Baum vorn: Kugeln blinken nacheinander, oben ein Stern. */
	private static void xmasTree(Rgb out, double x, double y, double px, double t) {
		double cx = XMAS[0];
		double foot = XMAS[1];
		double height = XMAS[2];
		pine(out, x, y, px, cx, foot, height, 0x14402a, 0.7);
		double top = foot - height;
		for (int i = 0; i < 14; i++) {
			double v = 0.2 + 0.68 * Art.rnd(i, 1, 91);
			double half = height * 0.36 * (0.25 + 0.75 * v / 0.9) * 0.8;
			double bx = cx + (Art.rnd(i, 2, 91) * 2 - 1) * half;
			double by = top + v * height;
			double d = Math.hypot(x - bx, y - by) - 0.012;
			if (d > 0.05) {
				continue;
			}
			int color = BAUBLES[i % BAUBLES.length];
			double blink = 0.55 + 0.45 * Math.sin(Art.TAU * (t * 2 + i * 0.27));
			out.add(color, Art.glow(Math.max(0, d), 0.012) * 0.35 * blink);
			out.mix(color, Art.cover(d, px));
			out.add(0xffffff, Art.cover(d + 0.006, px) * 0.4 * blink);
		}
		// Stern auf der Spitze
		double sx = x - cx;
		double sy = y - (top - 0.015);
		double r = Math.hypot(sx, sy);
		double arms = 0.6 + 0.4 * Math.cos(5 * Math.atan2(sx, -sy));
		double shine = 0.75 + 0.25 * Math.sin(Art.TAU * t * 2);
		out.add(0xffe27a, Art.glow(r, 0.03) * 0.5 * shine);
		out.mix(0xffd84a, Art.cover(r - 0.03 * arms, px));
	}

	/** Holzhütte mit verschneitem Dach und warm leuchtendem Fenster. */
	private static void cabin(Rgb out, double x, double y, double px, double t) {
		double cx = 0.62;
		double base = 1.25;
		double w = 0.11;
		double h = 0.08;
		double wall = Math.max(Math.abs(x - cx) - w, Math.max(y - base, base - h - y));
		// Licht fällt auf den Schnee vor der Hütte
		double flicker = 0.9 + 0.1 * Math.sin(Art.TAU * t * 3) * Math.sin(Art.TAU * t * 5 + 1);
		out.add(0xffb24a, Math.exp(-Math.hypot(x - cx - 0.03, (y - base - 0.02) * 2.2) / 0.07) * 0.25 * flicker);
		out.mix(0x5a3220, Art.cover(wall, px));
		if (wall < 0) {
			double plank = Art.fract((y - base) / 0.022);
			out.mul(0.85 + 0.15 * Art.smooth(0.0, 0.2, plank));
		}
		// Fenster
		double win = Math.max(Math.abs(x - cx - 0.035) - 0.025, Math.abs(y - base + 0.045) - 0.02);
		out.add(0xffc860, Art.glow(Math.max(0, win), 0.02) * 0.4 * flicker);
		out.mix(0xffcf6a, Art.cover(win, px) * flicker);
		out.mix(0x3a2014, Art.cover(Math.min(Math.abs(x - cx - 0.035), Math.abs(y - base + 0.045)) - 0.003, px) * Art.cover(win, px));
		// Tür
		double door = Math.max(Math.abs(x - cx + 0.05) - 0.018, Math.max(y - base, base - 0.055 - y));
		out.mix(0x2e190f, Art.cover(door, px));
		// Dach mit Schnee
		double roofTop = base - h - 0.07;
		double roof = Math.max(y - (base - h + 0.01), (Math.abs(x - cx) - (w + 0.025)) + (base - h + 0.01 - y) * ((w + 0.025) / 0.08));
		roof = Math.max(roof, roofTop - y);
		out.mix(0x3a2014, Art.cover(roof, px));
		out.mix(0xf2f6ff, Art.cover(roof + 0.008, px) * Art.smooth(base - h + 0.005, base - h - 0.02, y));
		// Schornstein mit Rauch
		double chimney = Math.max(Math.abs(x - cx - 0.06) - 0.012, Math.max(y - (base - h - 0.02), base - h - 0.085 - y));
		out.mix(0x4a2a1c, Art.cover(chimney, px));
		for (int i = 0; i < 3; i++) {
			double phase = Art.fract(t + i / 3.0);
			double rx = cx + 0.06 + 0.03 * phase + 0.01 * Math.sin(Art.TAU * (phase * 2 + i));
			double ry = base - h - 0.1 - phase * 0.22;
			double d = Math.hypot(x - rx, y - ry) - (0.012 + 0.025 * phase);
			out.mix(0xb8c4d8, Art.cover(d, px * 4) * 0.35 * (1 - phase));
		}
	}
}
