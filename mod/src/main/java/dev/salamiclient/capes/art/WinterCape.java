package dev.salamiclient.capes.art;

/**
 * Winter (Belohnung der Weihnachts-Quest): eine große gläserne Prunkkugel pendelt an goldener Satinschleife
 * vor rotem Samt. In ihr schneit es über einem Dorf mit leuchtendem Christbaum, einmal je Schleife
 * zieht der Schlitten am Mond vorbei; Krone und Fassung aus Email und Gold drehen sich langsam,
 * in der Tannengirlande glimmen die Kerzenlichter.
 */
final class WinterCape extends CapeDesign {
	/** Aufhängung, Mitte (in Ruhe) und Radius der Kugel. */
	private static final double PX = 0.5;
	private static final double PY = 0.245;
	private static final double CY = 0.900;
	private static final double R = 0.365;
	/** Fassung: Zacken rundum, Breite und Höhe einer gemalten Zacke. */
	private static final int LEAVES = 10;
	private static final double LEAF = 0.15;
	private static final double LEAF_H = 0.33;

	private static final int[] VELVET = {0xc8182f, 0xa81128, 0x740a1d, 0x3a0410};
	private static final int[] FIR = {0x06201a, 0x0f4030, 0x1f6b4a, 0x4b9a6c, 0xa6d3b4};
	private static final int[] GOLD = {0x6e3d0c, 0xb87a24, 0xe6b04a, 0xffe39a};
	private static final int[] SKY = {0x0a1238, 0x142a6b, 0x2f55a8, 0x7c86cf, 0xf0a9a0, 0xffd9a0};
	private static final int WARM = 0xffc46a;

	private final Relief scene = new Relief(0, 0, 1, HEIGHT, WinterCape::scene);
	private final Relief front = new Relief(0, 0, 1, 0.80, WinterCape::front);
	private final Relief glow = new Relief(0, 0, 1, HEIGHT, (b, x, y, px) -> glow(b, x, y, Lights.OUTER));
	private final Relief far = new Relief(-0.42, -0.40, 0.42, 0.40, (b, x, y, px) -> far(b, x / R, y / R, px / R));
	private final Relief near = new Relief(-0.42, -0.40, 0.42, 0.40, WinterCape::near);
	private final Relief inner = new Relief(-0.40, -0.40, 0.40, 0.40, (b, x, y, px) -> glow(b, x, y, Lights.INNER));
	private final Relief glass = new Relief(-0.38, -0.38, 0.38, 0.38, WinterCape::glass);
	private final Relief leaf = new Relief(-0.02, 0, LEAF + 0.02, LEAF_H, WinterCape::leaf);
	private final Relief fittings = new Relief(-0.09, -0.70, 0.09, 0.66, WinterCape::fittings);
	private final Relief sleigh = new Relief(-0.14, -0.06, 0.14, 0.06, (b, x, y, px) -> {
		b.alpha = 0;
		Sleigh.S.paint(b, x, y, px);
	});
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, WinterCape::wing);
	private final Relief wingGlow = new Relief(-0.2, 0, 1, HEIGHT, (b, x, y, px) -> glow(b, x, y, Lights.WING));
	private final Relief lining = new Relief(0, 0, 1, HEIGHT, (b, x, y, px) -> {
		velvet(b, x, y, px);
		b.color.mul(1.15);
	});

	/** Blitzer: x, y, Größe, Zeitpunkt; die ersten beiden sitzen an der Kugel und pendeln mit. */
	private static final double[] GLINTS = {
		0.000, -0.182, 0.115, 0.30,
		0.000, 0.398, 0.070, 0.80,
		0.295, 0.165, 0.090, 0.05,
		0.748, 0.240, 0.080, 0.55,
		0.040, 1.560, 0.065, 0.68,
		0.960, 1.560, 0.065, 0.18,
	};
	private static final int GLINT = 24;

	WinterCape() {
		super("winter", 48, 83);
	}

	/**
	 * 0–2 Licht, 3–4 Pendelwinkel (cos, sin), 5 Verschiebung der Landschaft, 6 Drehung der Fassung,
	 * 7–9 Helligkeit der drei Lichtergruppen, 10–13 Schlitten (x, y, cos, sin), 14 Länge des Halbvektors, 15 Glanzstreifen,
	 * 16 Nachschwingen der Quaste, ab {@link #GLINT} die Blitzer (x, y, Größe, Stärke).
	 */
	@Override
	protected double[] prepare(double t) {
		double[] p = new double[GLINT + GLINTS.length];
		double a = Art.TAU * t;
		double lx = -0.44 + 0.26 * Math.cos(a);
		double ly = -0.55 + 0.16 * Math.sin(a);
		double len = Math.sqrt(lx * lx + ly * ly + 0.6);
		p[0] = lx / len;
		p[1] = ly / len;
		p[2] = Math.sqrt(0.6) / len;
		p[14] = 1 / (p[0] * p[0] + p[1] * p[1] + (p[2] + 1) * (p[2] + 1));
		double swing = 0.040 * Math.sin(a);
		p[3] = Math.cos(swing);
		p[4] = Math.sin(swing);
		p[5] = 0.012 * Math.sin(a - 0.5);
		p[6] = t;
		p[7] = 0.62 + 0.38 * Math.sin(2 * a);
		p[8] = 0.62 + 0.38 * Math.sin(2 * a + Art.TAU / 3);
		p[9] = 0.62 + 0.38 * Math.sin(2 * a + Art.TAU * 2 / 3);
		// am Ende ist auch der Schweif ganz aus der Kugel
		p[10] = Art.mix(-1.40, 2.20, t) * R;
		p[11] = path(p[10]);
		double slope = (path(p[10] + 0.01) - path(p[10] - 0.01)) / 0.02 + 0.05 * Math.sin(3 * a);
		p[12] = 1 / Math.sqrt(1 + slope * slope);
		p[13] = slope * p[12];
		p[15] = -0.5 + 2.6 * t;
		p[16] = 0.55 * Math.sin(a - 1.1);
		for (int i = 0; i < GLINTS.length; i += 4) {
			double x = GLINTS[i];
			double y = GLINTS[i + 1];
			if (i < 8) {
				double by = y + CY - PY;
				y = PY + by * p[3] - x * p[4];
				x = PX + x * p[3] + by * p[4];
			}
			double d = Math.abs(Art.fract(t - GLINTS[i + 3] + 0.5) - 0.5);
			p[GLINT + i] = x;
			p[GLINT + i + 1] = y;
			p[GLINT + i + 2] = GLINTS[i + 2];
			p[GLINT + i + 3] = Art.smooth(0.11, 0, d);
		}
		return p;
	}

	/** Flugbahn des Schlittens in der Kugel. */
	private static double path(double x) {
		double u = x / R - 0.15;
		return R * (-0.60 + 0.26 * u * u);
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			light(out, lining.at(x, y, px), pre, 0, 0, 9);
			return;
		}
		double along = x * 0.8 + y * 0.6;
		if (face == WING) {
			light(out, wing.at(x, y, px), pre, 0, 0, along);
			snow(out, x, y, t, px, 7, 6, 0.30, 0.055, 31);
			long g = wingGlow.soft(x, y, SOFT);
			out.add(WARM, lamp(Relief.red(g) * pre[7] + Relief.green(g) * pre[8] + Relief.blue(g) * pre[9]));
			return;
		}
		// vorn liegen Girlande und Schleife; was sie ganz verdecken, wird gar nicht erst gemalt
		long v = y < 0.80 ? front.at(x, y, px) : 0;
		boolean lamps = true;
		if ((v & 0xFF00L) == 0xFF00L) {
			light(out, v, pre, 0, 0, along);
		} else {
			// in die Ruhelage der Kugel zurückdrehen
			double qx = x - PX;
			double qy = y - PY;
			double bx = qx * pre[3] - qy * pre[4];
			double by = qx * pre[4] + qy * pre[3] - (CY - PY);
			double r2 = bx * bx + by * by;
			double inside = R - 2 * px;
			if (r2 > inside * inside) {
				light(out, scene.at(x, y, px), pre, 0, 0, along);
				// Schlagschatten auf dem Samt
				double sx = bx - 0.030;
				double sy = by - 0.050;
				double s2 = sx * sx + sy * sy;
				if (s2 < 0.2209) {
					out.mul(1 - 0.62 * Art.smooth(0.47, 0.30, Math.sqrt(s2)));
				}
				snow(out, x, y, t, px, 11, 9, 0.30, 0.050, 11);
			}
			if (r2 < (R + 2 * px) * (R + 2 * px)) {
				ball(out, bx, by, Math.sqrt(r2), t, px, pre, along);
				lamps = r2 > 0.095;
			}
			if (bx > -0.09 && bx < 0.09 && (by > 0.9 * R || by < -0.9 * R)) {
				double low = Math.max(0, by - R);
				over(out, fittings.soft(bx + pre[16] * low * low, by, px), pre, along);
			}
			over(out, v, pre, along);
		}
		if (lamps) {
			long g = glow.soft(x, y, SOFT);
			if (g != 0) {
				out.add(WARM, lamp(Relief.red(g) * pre[7] + Relief.green(g) * pre[8] + Relief.blue(g) * pre[9]));
			}
		}
		snow(out, x, y, t, px, 5, 5, 0.34, 0.052, 23);
		for (int o = GLINT; o < pre.length; o += 4) {
			if (pre[o + 3] > 0) {
				glint(out, Math.abs(x - pre[o]), Math.abs(y - pre[o + 1]), pre[o + 2], pre[o + 3]);
			}
		}
	}

	/** Pixelgröße der Lichthöfe (weich, da reicht ein grobes Bild) und Länge des Funkenschweifs. */
	private static final double SOFT = 0.004;
	private static final double TRAIL = 0.36;

	/** Aus dem weichen Lichthof einen hellen Kern machen. */
	private static double lamp(double v) {
		return v * (0.62 + 1.25 * v);
	}

	/** Vierstrahliger Blitzer. */
	private static void glint(Rgb out, double dx, double dy, double size, double power) {
		if (dx < size && dy < size) {
			double fall = (1 - dx / size) * (1 - dy / size);
			double ray = 0.0022 / (0.0022 + dx * dy * 9 / size * 0.35) * fall * fall * fall;
			out.add(0xfff3d0, ray * power);
		}
	}

	/** Schneefall: Spalten von Zellen, die je Schleife um {@code rows} Zellen weiterrücken. */
	private static void snow(Rgb out, double x, double y, double t, double px, int cells, int rows, double chance, double size, int seed) {
		double gx = x * cells + 40;
		int ix = (int) gx;
		double gy = y * cells - t * rows + 20 + ix * 1.618;
		int iy = (int) gy;
		int id = iy % rows;
		int h = Art.hash(ix, id, seed);
		double pick = (h & 0xFFF) / (4096 * chance);
		if (pick > 1) {
			return;
		}
		double fx = gx - ix - 0.30 - 0.40 * (h >>> 20) / 4096.0 - 0.12 * Math.sin(Art.TAU * (t + pick));
		double fy = gy - iy - 0.5;
		double r = size * (0.55 + 0.75 * pick);
		double d2 = fx * fx + fy * fy;
		if (d2 > r * r * 9) {
			return;
		}
		double d = Math.sqrt(d2);
		out.mix(0xffffff, 0.95 * Art.smooth(r + 0.7 * px * cells, r * 0.45 - 0.7 * px * cells, d));
		out.add(0xbfd6ff, 0.16 * (1 - Art.smooth(0, 3 * r, d)));
	}

	private void ball(Rgb out, double bx, double by, double r, double t, double px, double[] pre, double along) {
		double kr = out.r;
		double kg = out.g;
		double kb = out.b;
		// Landschaft: hinten Himmel und Berge, davor der Schlitten, vorn das Dorf
		double nx = bx - 0.5 * pre[5];
		long n = near.soft(nx, by, px);
		if ((n & 0xFF00L) == 0xFF00L) {
			light(out, n, pre, 0, 0, 9);
		} else {
			long f = far.soft(bx + 0.4 * pre[5], by, px);
			out.set(Relief.red(f), Relief.green(f), Relief.blue(f));
			if (by < -0.05) {
				trail(out, bx, by, t, pre);
				double dx = bx - pre[10];
				double dy = by - pre[11];
				if (dx * dx + dy * dy < 0.02) {
					over(out, sleigh.soft(dx * pre[12] + dy * pre[13], dy * pre[12] - dx * pre[13], px), pre, 9);
				}
			}
			snow(out, bx + 1, by + 1, t, px, 26, 10, 0.34, 0.085, 41);
			over(out, n, pre, 9);
		}
		if (by > -0.26) {
			long g = inner.soft(nx, by, 0.0025);
			if (g != 0) {
				out.add(WARM, lamp(Relief.red(g) * pre[7] + Relief.green(g) * pre[8] + Relief.blue(g) * pre[9]));
			}
		}
		snow(out, bx + 1, by + 1, t, px, 13, 8, 0.36, 0.075, 47);

		long v = glass.soft(bx, by, px);
		double keep = 1 - Relief.alpha(v);
		out.set(out.r * keep + Relief.red(v), out.g * keep + Relief.green(v), out.b * keep + Relief.blue(v));
		if (Math.abs(by) > 0.62 * R) {
			setting(out, bx / R, by / R, px, pre, along);
		}
		double edge = Art.cover(r - R, px);
		if (edge < 1) {
			out.set(Art.mix(kr, out.r, edge), Art.mix(kg, out.g, edge), Art.mix(kb, out.b, edge));
		}
	}

	/** Funkenschweif auf der Flugbahn; jeder Funke zündet, wenn der Schlitten vorbeikommt, und sinkt. */
	private static void trail(Rgb out, double bx, double by, double t, double[] pre) {
		double behind = pre[10] - 0.075 - bx;
		if (behind < 0 || behind > TRAIL) {
			return;
		}
		double fade = 1 - behind / TRAIL;
		double drop = by - path(bx) - 0.012 - 0.09 * behind;
		double wide = 0.008 + 0.055 * behind;
		double q = drop / wide;
		if (q * q > 6) {
			return;
		}
		double band = Math.exp(-q * q) * fade * fade;
		out.add(0xffcf80, 0.55 * band * Art.smooth(0, 0.06, behind));
		double gx = bx * 60 + 60;
		double gy = drop * 60 + 60;
		int ix = (int) gx;
		int iy = (int) gy;
		double pick = Art.rnd(ix, iy, 64);
		if (pick > 0.45) {
			return;
		}
		double fx = gx - ix - 0.3 - 0.4 * Art.rnd(ix, iy, 61);
		double fy = gy - iy - 0.3 - 0.4 * Art.rnd(ix, iy, 62);
		double on = 0.5 + 0.5 * Math.sin(Art.TAU * (5 * t + Art.rnd(ix, iy, 63)));
		out.add(0xfff0c8, 1.8 * on * Math.sqrt(band) * Art.smooth(0.12 + 0.40 * pick, 0.03, Math.sqrt(fx * fx + fy * fy)));
	}

	/** Krone oben und Fassung unten: auf die Kugel gewickelte Zacken, die sich mit der Zeit drehen. */
	private void setting(Rgb out, double u, double v, double px, double[] pre, double along) {
		double ring = Math.sqrt(Math.max(0, 1 - v * v));
		if (ring <= Math.abs(u) + 1e-6) {
			return;
		}
		double down = Math.acos(Math.min(1, Math.abs(v))) * R;
		if (down >= LEAF_H - 0.004) {
			return;
		}
		double w = Math.sqrt(ring * ring - u * u);
		double lon = Math.atan2(u, w) * (LEAVES / Art.TAU) + (v < 0 ? pre[6] : pre[6] + 0.5);
		long l = leaf.soft((lon - Math.floor(lon)) * LEAF, down, px);
		double alpha = Relief.alpha(l);
		if (alpha <= 0) {
			return;
		}
		double side = Relief.nx(l) * w / ring;
		double tilt = Relief.ny(l) * ring * (v < 0 ? 1 : -1);
		double kr = out.r * (1 - alpha);
		double kg = out.g * (1 - alpha);
		double kb = out.b * (1 - alpha);
		light(out, l, pre, u * 0.80 * alpha + side - Relief.nx(l), v * 0.80 * alpha + tilt - Relief.ny(l), along);
		out.set(out.r + kr, out.g + kg, out.b + kb);
	}

	/** Lage mit Deckung (Farben schon mit ihr malgenommen) beleuchtet darüberlegen. */
	private static void over(Rgb out, long v, double[] pre, double along) {
		double alpha = Relief.alpha(v);
		if (alpha <= 0) {
			return;
		}
		double kr = out.r * (1 - alpha);
		double kg = out.g * (1 - alpha);
		double kb = out.b * (1 - alpha);
		light(out, v, pre, 0, 0, along);
		out.set(out.r + kr, out.g + kg, out.b + kb);
	}

	/** Relief beleuchten: wanderndes Hauptlicht oben links, kühles Gegenlicht rechts, Glanzstreifen über alles Gold. */
	private static void light(Rgb out, long v, double[] pre, double tiltX, double tiltY, double along) {
		double nx = Relief.nx(v) + tiltX;
		double ny = Relief.ny(v) + tiltY;
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double diffuse = Math.max(0, nx * pre[0] + ny * pre[1] + nz * pre[2]);
		double back = Math.max(0, nx * 0.7 + ny * 0.35 - 0.3);
		double k = 0.24 + 0.94 * diffuse;
		out.set(Relief.red(v) * (k + 0.28 * back), Relief.green(v) * (k + 0.34 * back), Relief.blue(v) * (k + 0.55 * back));
		double gloss = Relief.gloss(v);
		if (gloss > 0.02) {
			// Halbvektor zwischen Licht und Blick
			double s = Math.max(0, nx * pre[0] + ny * pre[1] + nz * (pre[2] + 1));
			s *= s * pre[14];
			s *= s;
			s *= s;
			s *= s;
			double tight = s * s;
			tight *= tight;
			double band = along - pre[15];
			double sweep = band * band < 0.06 ? Art.smooth(0.24, 0, Math.abs(band)) : 0;
			out.add(0xfff0cf, gloss * gloss * (0.30 * s + 0.75 * tight) + gloss * sweep * 0.22);
		}
	}

	// ------------------------------------------------------------------ einmal gemalt: Samt, Rahmen, Zweige

	private static void scene(Relief.Brush b, double x, double y, double px) {
		velvet(b, x, y, px);
		frame(b, x, y, px);
		if (y > 1.05) {
			Corners.S.paint(b, x, y, px);
			b.alpha = 1;
		}
	}

	/** Roter Samt mit eingewebten goldenen Schneekristallen. */
	private static void velvet(Relief.Brush b, double x, double y, double px) {
		double gx = x - 0.5;
		double gy = (y - 0.80) * 0.72;
		b.color.ramp(VELVET, Math.sqrt(gx * gx + gy * gy) / 0.78);
		// Flor: weiche Falten und feiner Strich
		double fold = Math.sin(x * 21 + 1.6 * Math.sin(y * 2.3) + 0.6);
		b.nx = 0.16 * Math.cos(x * 21 + 1.6 * Math.sin(y * 2.3) + 0.6);
		b.color.mul(0.92 + 0.10 * fold);
		b.color.mul(0.94 + 0.12 * Art.noise(x * 420, y * 90, 3));
		// Kristalle im Versatz
		double cell = 0.25;
		double row = Math.floor(y / 0.20);
		double ox = ((int) row & 1) == 0 ? 0 : cell / 2;
		double cx = (Math.floor((x - ox) / cell) + 0.5) * cell + ox;
		double cy = (row + 0.5) * 0.20;
		boolean big = ((int) row & 1) == 0;
		double d = flake(x - cx, y - cy, big ? 0.072 : 0.046, big ? 0 : 1);
		double on = Art.cover(d - 0.0011, px);
		b.color.mul(1 - 0.30 * Art.smooth(0.010, 0, d));
		b.lay(on * 0.80, 0xc98a35, 0.85, 0, 0, 0);
	}

	/** Abstand zu den Linien eines sechsstrahligen Kristalls um (0, 0). */
	private static double flake(double x, double y, double size, int kind) {
		double r = Math.sqrt(x * x + y * y);
		if (r > size * 1.15) {
			return r - size;
		}
		double an = Math.atan2(x, -y) / (Art.TAU / 6);
		an = Math.abs(an - Math.rint(an)) * (Art.TAU / 6);
		double u = r * Math.cos(an) / size;
		double v = r * Math.sin(an) / size;
		double d = Art.segment(u, v, 0, 0, 1, 0);
		if (kind == 0) {
			d = Math.min(d, Art.segment(u, v, 0.70, 0, 0.90, 0.17));
			d = Math.min(d, Art.segment(u, v, 0.50, 0, 0.76, 0.24));
			d = Math.min(d, Art.segment(u, v, 0.30, 0, 0.48, 0.17));
			d = Math.min(d, Math.abs(u * 0.866 + v * 0.5 - 0.20));
			d = Math.min(d, Math.max(0, Math.sqrt((u - 1.02) * (u - 1.02) + v * v) - 0.035));
		} else {
			d = Math.min(d, Art.segment(u, v, 0.55, 0, 0.85, 0.26));
			d = Math.min(d, Math.max(0, Math.sqrt((u - 0.32) * (u - 0.32) + v * v) - 0.05));
			d = Math.min(d, Math.max(0, Math.sqrt((u - 1.0) * (u - 1.0) + v * v) - 0.06));
		}
		return d * size;
	}

	/** Goldrahmen: kräftige Leiste, Perlstab und eine feine Innenlinie. */
	private static void frame(Relief.Brush b, double x, double y, double px) {
		double ex = Math.min(x, 1 - x);
		double ey = Math.min(y, HEIGHT - y);
		double edge = Math.min(ex, ey);
		b.color.mul(0.55 + 0.45 * Art.smooth(0, 0.15, edge));
		if (edge > 0.10) {
			return;
		}
		boolean side = ex < ey;
		double out = side ? (x < 0.5 ? -1 : 1) : (y < 0.8 ? -1 : 1);
		// Schatten der Leiste
		b.color.mul(1 - 0.55 * Art.smooth(0.022, 0, Math.abs(edge - 0.040)));
		double bar = (edge - 0.036) / 0.0105;
		double on = Art.cover(Math.abs(edge - 0.036) - 0.0105, px);
		double n = -out * Art.clamp01(bar * 0.5 + 0.5) * 1.5 + out * 0.75;
		b.lay(on, 0xc58a30, 1, side ? n * 0.75 : 0, side ? 0 : n * 0.75, 0);
		b.color.mul(1 - on * 0.55 * Art.smooth(0.25, 0.0, Math.abs(Math.abs(bar) - 0.55)));
		// Perlstab
		double step = 0.0125;
		double run = side ? y : x;
		double dr = (Art.fract(run / step) - 0.5) * step;
		double de = edge - 0.036;
		double pearl = Math.sqrt(dr * dr + de * de);
		double pr = 0.0046;
		b.lay(Art.cover(pearl - pr, px), 0xf2c869, 1, (side ? (x < 0.5 ? de : -de) : dr) / pr * 0.8, (side ? dr : (y < 0.8 ? de : -de)) / pr * 0.8, 0);
		b.lay(Art.cover(Math.abs(edge - 0.060) - 0.0014, px), 0xd9a448, 0.95, 0, 0, 0);
	}

	// ------------------------------------------------------------------ Girlande und Schleife

	private static void front(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		Garland.S.paint(b, x, y, px);
		Bow.paint(b, x, y, px);
	}

	/** Lichthöfe: je Lichtergruppe ein Farbkanal. */
	private static void glow(Relief.Brush b, double x, double y, double[] lamps) {
		double[] sum = new double[3];
		for (int i = 0; i < lamps.length; i += 4) {
			double dx = x - lamps[i];
			double dy = y - lamps[i + 1];
			double s = lamps[i + 2];
			double q = (dx * dx + dy * dy) / (s * s);
			if (q < 64) {
				double far = 1 - q / 64;
				sum[(int) lamps[i + 3]] += (0.80 * Math.exp(-q * 1.1) + 0.30 / (1 + q * 0.55)) * far * far;
			}
		}
		b.color.set(sum[0], sum[1], sum[2]);
		b.alpha = 0;
	}

	/** Orte aller Lichter: x, y, Größe, Gruppe. */
	private static final class Lights {
		static final double[] OUTER = outer();
		static final double[] INNER = inner();
		static final double[] WING = {0.02, 0.14, 0.020, 0, 0.17, 0.215, 0.020, 1, 0.335, 0.245, 0.020, 2, 0.50, 0.20, 0.020, 0, 0.635, 0.12, 0.020, 1};

		private static double[] outer() {
			double[] s = {0.085, 0.70, 0.075, 0.53, 0.105, 0.37, 0.085, 0.215, 0.215, 0.105, 0.335, 0.075};
			double[] out = new double[(s.length + 4) * 4];
			int o = 0;
			for (int i = 0; i < s.length; i += 2) {
				for (int m = 0; m < 2; m++) {
					out[o++] = m == 0 ? s[i] : 1 - s[i];
					out[o++] = s[i + 1];
					out[o++] = 0.021;
					out[o++] = (i / 2 + m) % 3;
				}
			}
			double[] low = {0.175, 1.475, 0.075, 1.335};
			for (int i = 0; i < low.length; i += 2) {
				for (int m = 0; m < 2; m++) {
					out[o++] = m == 0 ? low[i] : 1 - low[i];
					out[o++] = low[i + 1];
					out[o++] = 0.021;
					out[o++] = (i / 2 + m + 1) % 3;
				}
			}
			return java.util.Arrays.copyOf(out, o);
		}

		/** Lichterkette am Baum (schräge Bögen), Stern und Fenster. */
		private static double[] inner() {
			double[] out = new double[400];
			int o = 0;
			int k = 0;
			for (int turn = 0; turn < 6; turn++) {
				double f = (turn + 0.75) / 6.2;
				double w = treeWidth(f) * 0.86;
				int n = 3 + turn * 2;
				for (int i = 0; i < n; i++) {
					double s = n == 1 ? 0 : -1 + 2.0 * i / (n - 1);
					out[o++] = w * s;
					out[o++] = treeY(f) + 0.030 * (1 - s * s) * (0.5 + f) + 0.016 * s;
					out[o++] = 0.0056;
					out[o++] = k++ % 3;
				}
			}
			out[o++] = 0;
			out[o++] = Tree.TOP - 0.012;
			out[o++] = 0.017;
			out[o++] = 0;
			for (double[] w : WINDOWS) {
				out[o++] = w[0] * R;
				out[o++] = w[1] * R;
				out[o++] = 0.0095;
				out[o++] = (int) w[4];
			}
			return java.util.Arrays.copyOf(out, o);
		}
	}

	/** Erleuchtete Fenster des Dorfs (in Kugelradien): Mitte, halbe Größe, Lichtergruppe. */
	private static final double[][] WINDOWS = {
		{-0.655, 0.325, 0.030, 0.040, 0}, {-0.500, 0.325, 0.030, 0.040, 1}, {-0.578, 0.165, 0.022, 0.028, 2},
		{0.575, 0.300, 0.022, 0.045, 1}, {0.695, 0.300, 0.022, 0.045, 2}, {0.500, 0.050, 0.018, 0.032, 0},
	};

	/** Striche mit runden Enden (Nadeln, Zweige, Kugeln), der Reihe nach übereinander, über ein Raster schnell gefunden. */
	private static final class Strokes {
		private static final int N = 11;
		private final double x0;
		private final double y0;
		private final double cell;
		private final int w;
		private final int h;
		private float[] data = new float[N * 1024];
		private int[] tint = new int[2048];
		private int count;
		private int[][] grid;

		Strokes(double x0, double y0, double x1, double y1, double cell) {
			this.x0 = x0;
			this.y0 = y0;
			this.cell = cell;
			w = (int) Math.ceil((x1 - x0) / cell);
			h = (int) Math.ceil((y1 - y0) / cell);
		}

		/** Strich a–b mit Radien und Farben an den Enden; {@code round} = Wölbung. */
		void line(double ax, double ay, double bx, double by, double ra, double rb, int ca, int cb, double gloss, double round) {
			add(ax, ay, bx, by, ra, rb, ca, cb, gloss, round, 0, 1);
		}

		void dot(double x, double y, double r, int color, double gloss, double round) {
			add(x, y, x, y, r, r, color, color, gloss, round, 0, 1);
		}

		/** Weicher Schatten oder Schein. */
		void soft(double ax, double ay, double bx, double by, double r, double blur, int color, double alpha) {
			add(ax, ay, bx, by, r, r, color, color, 0, 0, blur, alpha);
		}

		private void add(double ax, double ay, double bx, double by, double ra, double rb, int ca, int cb, double gloss, double round, double blur, double alpha) {
			if ((count + 1) * N > data.length) {
				data = java.util.Arrays.copyOf(data, data.length * 2);
				tint = java.util.Arrays.copyOf(tint, tint.length * 2);
			}
			int o = count * N;
			data[o] = (float) ax;
			data[o + 1] = (float) ay;
			data[o + 2] = (float) (bx - ax);
			data[o + 3] = (float) (by - ay);
			data[o + 4] = (float) (1 / Math.max(1e-12, (bx - ax) * (bx - ax) + (by - ay) * (by - ay)));
			data[o + 5] = (float) ra;
			data[o + 6] = (float) rb;
			data[o + 7] = (float) gloss;
			data[o + 8] = (float) round;
			data[o + 9] = (float) blur;
			data[o + 10] = (float) alpha;
			tint[count * 2] = ca;
			tint[count * 2 + 1] = cb;
			count++;
		}

		/** Raster anlegen; danach darf nichts mehr dazukommen. */
		Strokes done() {
			int[] size = new int[w * h];
			for (int pass = 0; pass < 2; pass++) {
				if (pass == 1) {
					grid = new int[w * h][];
					for (int i = 0; i < size.length; i++) {
						grid[i] = new int[size[i]];
						size[i] = 0;
					}
				}
				for (int i = 0; i < count; i++) {
					int o = i * N;
					double reach = Math.max(data[o + 5], data[o + 6]) + data[o + 9] + 0.004;
					double ax = data[o];
					double ay = data[o + 1];
					double bx = ax + data[o + 2];
					double by = ay + data[o + 3];
					int fx = Math.max(0, (int) Math.floor((Math.min(ax, bx) - reach - x0) / cell));
					int tx = Math.min(w - 1, (int) Math.floor((Math.max(ax, bx) + reach - x0) / cell));
					int fy = Math.max(0, (int) Math.floor((Math.min(ay, by) - reach - y0) / cell));
					int ty = Math.min(h - 1, (int) Math.floor((Math.max(ay, by) + reach - y0) / cell));
					for (int y = fy; y <= ty; y++) {
						for (int x = fx; x <= tx; x++) {
							int g = y * w + x;
							if (pass == 1) {
								grid[g][size[g]] = i;
							}
							size[g]++;
						}
					}
				}
			}
			return this;
		}

		void paint(Relief.Brush b, double x, double y, double px) {
			int cx = (int) Math.floor((x - x0) / cell);
			int cy = (int) Math.floor((y - y0) / cell);
			if (cx < 0 || cy < 0 || cx >= w || cy >= h) {
				return;
			}
			for (int i : grid[cy * w + cx]) {
				int o = i * N;
				double dx = x - data[o];
				double dy = y - data[o + 1];
				double f = Art.clamp01((dx * data[o + 2] + dy * data[o + 3]) * data[o + 4]);
				dx -= data[o + 2] * f;
				dy -= data[o + 3] * f;
				double r = data[o + 5] + (data[o + 6] - data[o + 5]) * f;
				double blur = data[o + 9];
				double reach = r + blur + px;
				double d2 = dx * dx + dy * dy;
				if (d2 > reach * reach) {
					continue;
				}
				double d = Math.sqrt(d2);
				double a = data[o + 10] * (blur > 0 ? Art.smooth(r + blur, r - blur, d) : Art.cover(d - r, px));
				if (a <= 0) {
					continue;
				}
				int ca = tint[i * 2];
				int cb = tint[i * 2 + 1];
				int color = ca == cb ? ca : blend(ca, cb, f);
				if (blur > 0) {
					b.color.mix(color, a);
					b.gloss *= 1 - a;
				} else {
					double n = data[o + 8] / Math.max(r, 1e-6);
					b.lay(a, color, data[o + 7], dx * n, dy * n, 0);
				}
				b.alpha += (1 - b.alpha) * a;
			}
		}
	}

	private static int blend(int a, int b, double f) {
		f = Art.clamp01(f);
		int r = (int) Art.mix(a >> 16 & 255, b >> 16 & 255, f);
		int g = (int) Art.mix(a >> 8 & 255, b >> 8 & 255, f);
		int bl = (int) Art.mix(a & 255, b & 255, f);
		return r << 16 | g << 8 | bl;
	}

	private static int pick(int[] stops, double v) {
		double p = Art.clamp01(v) * (stops.length - 1);
		int i = Math.min((int) p, stops.length - 2);
		return blend(stops[i], stops[i + 1], p - i);
	}

	/** Ein Tannenzweig: gebogener Trieb mit Nadeln zu beiden Seiten, oben Schnee. {@code tone} 0 = tief im Schatten. */
	private static void sprig(Strokes s, double x, double y, double angle, double length, double needle, double bend, double tone, double snow, int seed) {
		int steps = Math.max(5, (int) (length / (needle * 0.17)));
		double cx = x;
		double cy = y;
		double step = length / steps;
		double[] px = new double[steps + 1];
		double[] py = new double[steps + 1];
		for (int i = 0; i <= steps; i++) {
			px[i] = cx;
			py[i] = cy;
			double a = angle + bend * i / steps;
			cx += Math.cos(a) * step;
			cy += Math.sin(a) * step;
		}
		s.soft(x + 0.15 * needle, y + 0.35 * needle, px[steps] + 0.15 * needle, py[steps] + 0.35 * needle, needle * 0.35, needle * 0.8, 0x010806, 0.42);
		for (int i = 0; i < steps; i++) {
			s.line(px[i], py[i], px[i + 1], py[i + 1], needle * 0.055, needle * 0.045, 0x3a2412, 0x4a3018, 0.1, 0.6);
		}
		for (int i = 0; i <= steps; i++) {
			double f = i / (double) steps;
			double a = angle + bend * f;
			for (int side = -1; side <= 1; side += 2) {
				double r = Art.rnd(i, side, seed);
				double open = side * (0.95 - 0.62 * f + 0.25 * (r - 0.5));
				double l = needle * (0.80 + 0.35 * Art.rnd(i, side, seed + 1)) * (1 - 0.30 * f);
				double ax = px[i];
				double ay = py[i];
				double t = tone + 0.20 * (r - 0.5) + 0.10 * f;
				s.line(ax, ay, ax + Math.cos(a + open) * l, ay + Math.sin(a + open) * l, needle * 0.062, needle * 0.022,
					pick(FIR, t - 0.12), pick(FIR, t + 0.26), 0.28, 0.75);
			}
		}
		if (snow > 0) {
			// Schnee liegt auf der Oberseite, in Häufchen
			for (int i = 1; i < steps; i++) {
				double f = i / (double) steps;
				double heap = (Art.noise(i * 0.30, seed * 0.7, seed + 5) - 1 + snow) / snow;
				if (heap <= 0) {
					continue;
				}
				double a = angle + bend * f;
				double high = Math.sqrt(heap) * (1 - 0.40 * f);
				for (int k = 0; k < 3; k++) {
					double q = Art.rnd(i, k, seed + 6) - 0.5;
					double r = needle * (0.05 + 0.13 * high * (0.5 + Art.rnd(i, k, seed + 7)));
					double sx = px[i] - Math.sin(a) * q * needle * 0.55 * high;
					double sy = py[i] + Math.cos(a) * q * needle * 0.55 * high - r * 0.5;
					int white = blend(0xb4cbea, 0xffffff, 0.30 + 0.62 * tone + 0.35 * Art.rnd(i, k, seed + 8));
					double l = needle * 0.22 * Art.rnd(i, k, seed + 9);
					s.line(sx, sy, sx + Math.cos(a + q * 1.6) * l, sy + Math.sin(a + q * 1.6) * l, r, r * 0.6, white, white, 0.12, 0.45);
				}
			}
		}
	}

	/** Eine kleine Christbaumkugel mit Hülse. */
	private static void bauble(Strokes s, double x, double y, double r, int color) {
		s.soft(x + r * 0.18, y + r * 0.35, x + r * 0.18, y + r * 0.35, r * 0.9, r * 0.55, 0x010504, 0.6);
		s.line(x, y - r * 1.02, x, y - r * 1.22, r * 0.24, r * 0.20, 0xe6b04a, 0xb87a24, 1, 0.8);
		s.dot(x, y, r, color, 1, 0.93);
		// heller Streifen und Spitzlicht
		s.soft(x - r * 0.42, y - r * 0.38, x - r * 0.25, y - r * 0.52, r * 0.07, r * 0.13, 0xffffff, 0.75);
		s.soft(x + r * 0.30, y + r * 0.62, x + r * 0.55, y + r * 0.42, r * 0.02, r * 0.16, blend(color, 0xffffff, 0.5), 0.55);
	}

	private static void berries(Strokes s, double x, double y, double r, int seed) {
		for (int i = 0; i < 3; i++) {
			double a = i * Art.TAU / 3 + seed;
			double bx = x + Math.cos(a) * r * 1.02;
			double by = y + Math.sin(a) * r * 0.95;
			s.soft(bx + r * 0.2, by + r * 0.4, bx + r * 0.2, by + r * 0.4, r, r * 0.6, 0x010504, 0.5);
			s.dot(bx, by, r, 0xd0142a, 0.95, 0.9);
			s.soft(bx - r * 0.35, by - r * 0.4, bx - r * 0.35, by - r * 0.4, r * 0.12, r * 0.16, 0xffffff, 0.8);
		}
	}

	/** Lämpchen: Fassung und warmes Glas; der Schein kommt aus {@link Lights}. */
	private static void lamp(Strokes s, double x, double y, double r) {
		s.line(x, y - r * 1.2, x, y - r * 0.7, r * 0.5, r * 0.55, 0x1c3d2c, 0x2c5a40, 0.4, 0.7);
		s.line(x, y - r * 0.2, x, y + r * 0.7, r * 0.72, r * 0.35, 0xffd58a, 0xfff0c4, 0.6, 0.5);
	}

	/** Tannenzapfen, Spitze nach unten. */
	private static void cone(Strokes s, double x, double y, double size, double lean) {
		s.soft(x + size * 0.12, y + size * 0.2, x + size * 0.12 + lean * size, y + size, size * 0.34, size * 0.3, 0x010504, 0.55);
		for (int row = 6; row >= 0; row--) {
			double f = row / 6.0;
			double w = size * 0.42 * Math.sin(Math.PI * (0.20 + 0.72 * f));
			int n = 3 + (row & 1);
			for (int i = 0; i < n; i++) {
				double u = n == 1 ? 0 : -1 + 2.0 * i / (n - 1);
				double sx = x + lean * size * f + u * w * 0.8;
				double sy = y + f * size;
				double r = size * 0.15 * (1 - 0.35 * f);
				s.dot(sx, sy + r * 0.35, r * 1.12, 0x2a1408, 0.1, 0.5);
				s.dot(sx, sy, r, 0x8a5428, 0.3, 0.85);
				s.soft(sx, sy + r * 0.45, sx, sy + r * 0.45, r * 0.25, r * 0.35, 0xd8a468, 0.7);
				if (row < 3) {
					s.dot(sx, sy - r * 0.55, r * 0.55, 0xf4f8ff, 0.2, 0.6);
				}
			}
		}
	}

	/** Girlande: oben quer im Bogen, an beiden Seiten herunterhängend. */
	private static final class Garland {
		static final Strokes S = build();

		private static double[] at(double f) {
			// f 0..1: linker Zipfel → Ecke → Mitte
			if (f < 0.55) {
				double q = f / 0.55;
				return new double[] {0.070 + 0.020 * Math.sin(q * 5), 0.72 - 0.60 * q, -1.45 + 0.2 * q};
			}
			double q = (f - 0.55) / 0.45;
			return new double[] {0.085 + 0.42 * q, 0.115 + 0.055 * Math.sin(Math.PI * q) - 0.030 * q, 0.1};
		}

		private static Strokes build() {
			Strokes s = new Strokes(0, 0, 1, 0.80, 0.02);
			for (int layer = 0; layer < 3; layer++) {
				int n = layer == 2 ? 44 : 50;
				for (int i = 0; i < n; i++) {
					double f = (i + 0.3 + 0.4 * Art.rnd(i, layer, 501)) / n;
					double[] p = at(f);
					double taper = 0.45 + 0.55 * Art.smooth(0, 0.22, f);
					for (int m = 0; m < 2; m++) {
						int id = i * 2 + m + layer * 400;
						double side = (i & 1) == 0 ? 1 : -1;
						// die Zweige zeigen vom Bogen weg und nach unten
						double a = (f < 0.55 ? 1.57 : 1.57 + 0.9 * (1 - (f - 0.55) / 0.45)) + side * (0.95 - 0.28 * layer) + 0.5 * (Art.rnd(id, 1, 502) - 0.5);
						double len = (0.090 - 0.012 * layer) * taper * (0.8 + 0.4 * Art.rnd(id, 2, 502));
						double ox = 0.022 * (Art.rnd(id, 3, 502) - 0.5);
						double x = p[0] + ox;
						double y = p[1] - 0.035 * taper + 0.03 * (Art.rnd(id, 4, 502) - 0.5);
						if (f >= 0.55 && side < 0 && layer < 2) {
							a = -1.2 - 0.8 * Art.rnd(id, 5, 502); // oben hinaus
						}
						double bend = 0.35 * (Art.rnd(id, 6, 502) - 0.5);
						sprig(s, m == 0 ? x : 1 - x, y, m == 0 ? a : Math.PI - a, len, 0.026, m == 0 ? bend : -bend, 0.12 + 0.24 * layer, layer == 0 ? 0 : 0.38 + 0.14 * layer, id + 9000);
					}
				}
			}
			for (int m = 0; m < 2; m++) {
				double[] c = {0.120, 0.455, 0.031, 1, 0.060, 0.610, 0.026, 0, 0.055, 0.290, 0.030, 0, 0.150, 0.180, 0.034, 1};
				for (int i = 0; i < c.length; i += 4) {
					boolean gold = c[i + 3] == 1;
					bauble(s, m == 0 ? c[i] : 1 - c[i], c[i + 1], c[i + 2], gold ? 0xd99a34 : 0xb90f26);
				}
				double[] e = {0.120, 0.300, 0.060, 0.440, 0.105, 0.640, 0.030, 0.150, 0.260, 0.150};
				for (int i = 0; i < e.length; i += 2) {
					berries(s, m == 0 ? e[i] : 1 - e[i], e[i + 1], 0.0095, i + m);
				}
			}
			for (int i = 0; i < 12 * 4; i += 4) {
				lamp(s, Lights.OUTER[i], Lights.OUTER[i + 1], 0.0125);
			}
			return s.done();
		}
	}

	/** Zweige, Zapfen und Kugeln in den unteren Ecken. */
	private static final class Corners {
		static final Strokes S = build();

		private static Strokes build() {
			Strokes s = new Strokes(0, 1.05, 1, HEIGHT, 0.02);
			for (int layer = 0; layer < 3; layer++) {
				for (int i = 0; i < 26; i++) {
					for (int m = 0; m < 2; m++) {
						int id = i * 2 + m + layer * 100;
						double f = (i + 0.5) / 26;
						// fächert aus der Ecke auf
						double a = -1.62 + 1.75 * f + 0.25 * (Art.rnd(id, 1, 602) - 0.5);
						double far = 0.02 + (0.17 - 0.055 * layer) * Art.rnd(id, 2, 602);
						double x = 0.03 + Math.cos(a) * far;
						double y = 1.565 + Math.sin(a) * far;
						double len = (0.135 - 0.018 * layer) * (0.75 + 0.45 * Art.rnd(id, 3, 602));
						double bend = 0.4 * (Art.rnd(id, 4, 602) - 0.4);
						sprig(s, m == 0 ? x : 1 - x, y, m == 0 ? a : Math.PI - a, len, 0.027, m == 0 ? bend : -bend, 0.12 + 0.24 * layer, layer == 0 ? 0 : 0.40 + 0.14 * layer, id + 7000);
					}
				}
			}
			for (int m = 0; m < 2; m++) {
				cone(s, m == 0 ? 0.120 : 0.880, 1.375, 0.090, m == 0 ? 0.25 : -0.25);
				bauble(s, m == 0 ? 0.095 : 0.905, 1.525, 0.040, 0xd99a34);
				bauble(s, m == 0 ? 0.215 : 0.785, 1.545, 0.031, 0xb90f26);
				berries(s, m == 0 ? 0.165 : 0.835, 1.505, 0.0105, m);
				berries(s, m == 0 ? 0.045 : 0.955, 1.420, 0.0105, m + 3);
			}
			for (int i = 12 * 4; i < Lights.OUTER.length; i += 4) {
				lamp(s, Lights.OUTER[i], Lights.OUTER[i + 1], 0.0125);
			}
			return s.done();
		}
	}

	/** Satinschleife als kleines 3D-Modell: Bänder aus Dreiecken, das vorderste gewinnt. */
	private static final class Bow {
		private static final double CX = PX;
		private static final double CY = PY - 0.005;
		private static final double X0 = 0.08;
		private static final double Y0 = 0.02;
		private static final double X1 = 0.92;
		private static final double Y1 = 0.72;
		private static final double CELL = 0.012;
		private static final int W = (int) Math.ceil((X1 - X0) / CELL);
		private static final int H = (int) Math.ceil((Y1 - Y0) / CELL);
		/** Je Ecke: x, y, z, Normale x/y, Stelle längs und quer, Verschattung. */
		private static final int V = 8;
		private static float[] vert = new float[V * 24000];
		private static int verts;
		private static int[] tri = new int[3 * 40000];
		private static int tris;
		private static final int[][] GRID = build();

		private interface Band {
			void point(double u, double v, double[] out);
		}

		private static int[][] build() {
			for (int m = -1; m <= 1; m += 2) {
				double s = m;
				tail(s, 0.185, 0.335, 0.020);
				loop(s, 0.255, 0.112, 0.10, -0.42, 0.00);
				loop(s, 0.330, 0.125, 0.13, -0.02, 0.05);
			}
			// Knoten
			patch(20, 14, (u, v, o) -> {
				double a = (u - 0.5) * Math.PI * 1.1;
				double pinch = 1 - 0.16 * Math.cos(a);
				o[0] = CX + v * 0.044 * pinch;
				o[1] = CY + 0.054 * Math.sin(a) * (1 + 0.05 * v * v);
				o[2] = 0.20 + 0.045 * Math.cos(a) * (1 - 0.25 * v * v) + 0.0030 * Math.cos(v * 9);
				o[3] = 1;
			}, 1);
			int[] size = new int[W * H];
			int[][] grid = new int[W * H][];
			for (int pass = 0; pass < 2; pass++) {
				for (int i = 0; i < tris; i++) {
					double x0 = 9;
					double y0 = 9;
					double x1 = -9;
					double y1 = -9;
					for (int k = 0; k < 3; k++) {
						int o = tri[i * 3 + k] * V;
						x0 = Math.min(x0, vert[o]);
						x1 = Math.max(x1, vert[o]);
						y0 = Math.min(y0, vert[o + 1]);
						y1 = Math.max(y1, vert[o + 1]);
					}
					int fx = Math.max(0, (int) ((x0 - X0) / CELL));
					int tx = Math.min(W - 1, (int) ((x1 - X0) / CELL));
					int fy = Math.max(0, (int) ((y0 - Y0) / CELL));
					int ty = Math.min(H - 1, (int) ((y1 - Y0) / CELL));
					for (int y = fy; y <= ty; y++) {
						for (int x = fx; x <= tx; x++) {
							int g = y * W + x;
							if (pass == 1) {
								grid[g][size[g]] = i;
							}
							size[g]++;
						}
					}
				}
				if (pass == 0) {
					for (int g = 0; g < size.length; g++) {
						grid[g] = new int[size[g]];
						size[g] = 0;
					}
				}
			}
			return grid;
		}

		/** Schlaufe nach links/rechts ({@code s}), um {@code lift} nach oben gedreht. */
		private static void loop(double s, double length, double wide, double deep, double lift, double front) {
			double c = Math.cos(lift);
			double n = Math.sin(lift);
			patch(64, 18, (u, v, o) -> {
				double a = Math.PI * u;
				double open = Math.pow(Math.sin(a), 0.62);
				double w = wide * (0.20 + 0.80 * Math.pow(Math.sin(a), 0.75)) * (1 + 0.06 * Math.sin(a) * v);
				double x = length * open * (1 - 0.05 * v * v * Math.sin(a));
				double z = deep * Math.cos(a) * (0.35 + 0.65 * Math.sin(a));
				// Raffung am Knoten läuft nach außen aus
				double pleat = (1 - open) * 0.6 + 0.16;
				z += 0.017 * pleat * Math.cos(v * 7.5 + 0.7) * (u < 0.5 ? 1 : -1);
				double y = v * w + 0.010 * Math.sin(a * 1.4 + v * 1.5);
				// leicht von oben gesehen: die hintere Lage schaut über die vordere
				double yy = y * 0.93 + z * 0.40;
				double zz = z * 0.93 - y * 0.40;
				o[0] = CX + s * (x * c - yy * n * 0.9);
				o[1] = CY + x * n + yy * c;
				o[2] = 0.10 + front + zz;
				double dark = u > 0.5 ? 0.34 + 0.50 * Art.smooth(0.90, 0.55, u) : 1;
				o[3] = dark * (0.52 + 0.48 * Art.smooth(0.0, 0.42, Math.sin(a)));
			}, s);
		}

		private static void tail(double s, double out, double down, double front) {
			patch(72, 12, (u, v, o) -> {
				double wave = Math.sin(u * 8.2 + 0.4);
				double w = 0.044 * (0.42 + 0.58 * Art.smooth(0, 0.30, u));
				double q = u * (1 - 0.075 * (1 - Math.abs(v)) * Art.smooth(0.7, 1, u));
				o[0] = CX + s * (0.020 + out * Math.pow(q, 0.8) + 0.020 * Math.sin(q * 8.2 + 0.4) * Math.sqrt(q) + v * w * (0.93 - 0.10 * wave));
				o[1] = CY + 0.02 + down * q - v * w * 0.38;
				o[2] = front + 0.030 * wave * Math.sqrt(u) + 0.012 * v * Math.cos(u * 9);
				o[3] = 0.55 + 0.45 * Art.smooth(0.05, 0.35, u);
			}, s);
		}

		private static void patch(int nu, int nv, Band band, double s) {
			int base = verts;
			double[] p = new double[4];
			double[] a = new double[4];
			double[] b = new double[4];
			double[] c = new double[4];
			double[] d = new double[4];
			double e = 0.004;
			for (int i = 0; i <= nu; i++) {
				for (int j = 0; j <= nv; j++) {
					double u = i / (double) nu;
					double v = -1 + 2.0 * j / nv;
					band.point(u, v, p);
					band.point(Math.max(1e-4, u - e), v, a);
					band.point(Math.min(1 - 1e-4, u + e), v, b);
					band.point(u, v - e, c);
					band.point(u, v + e, d);
					double ux = b[0] - a[0];
					double uy = b[1] - a[1];
					double uz = b[2] - a[2];
					double vx = d[0] - c[0];
					double vy = d[1] - c[1];
					double vz = d[2] - c[2];
					double nx = uy * vz - uz * vy;
					double ny = uz * vx - ux * vz;
					double nz = ux * vy - uy * vx;
					double len = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12;
					if (nz < 0) {
						len = -len;
					}
					int o = verts++ * V;
					vert[o] = (float) p[0];
					vert[o + 1] = (float) p[1];
					vert[o + 2] = (float) p[2];
					vert[o + 3] = (float) (nx / len);
					vert[o + 4] = (float) (ny / len);
					vert[o + 5] = (float) u;
					vert[o + 6] = (float) v;
					vert[o + 7] = (float) p[3];
				}
			}
			for (int i = 0; i < nu; i++) {
				for (int j = 0; j < nv; j++) {
					int o = base + i * (nv + 1) + j;
					tri[tris * 3] = o;
					tri[tris * 3 + 1] = o + 1;
					tri[tris * 3 + 2] = o + nv + 1;
					tris++;
					tri[tris * 3] = o + 1;
					tri[tris * 3 + 1] = o + nv + 2;
					tri[tris * 3 + 2] = o + nv + 1;
					tris++;
				}
			}
		}

		static void paint(Relief.Brush b, double x, double y, double px) {
			if (x < X0 || y < Y0 || x >= X1 - 1e-9 || y >= Y1 - 1e-9) {
				return;
			}
			// Schatten: Abdruck der Schleife nach rechts unten versetzt, grob abgetastet
			double shade = 0;
			for (int i = 0; i < 40; i++) {
				double a = i * 2.4;
				double r = 0.022 * Math.sqrt((i + 0.5) / 40);
				if (hit(x - 0.012 + r * Math.cos(a), y - 0.024 + r * Math.sin(a), null) >= 0) {
					shade += 1 / 40.0;
				}
			}
			if (shade > 0) {
				double a = 0.62 * shade;
				b.color.mul(1 - a);
				b.gloss *= 1 - a;
				b.alpha += (1 - b.alpha) * a;
			}
			double[] v = new double[V];
			Rgb c = new Rgb();
			double r = 0;
			double g = 0;
			double bl = 0;
			double gloss = 0;
			double nx = 0;
			double ny = 0;
			int n = px > 0.0012 ? 3 : 2;
			double part = 1.0 / (n * n);
			double on = 0;
			for (int j = 0; j < n; j++) {
				for (int i = 0; i < n; i++) {
					double sx = x + ((i + 0.5) / n - 0.5) * px;
					double sy = y + ((j + 0.5) / n - 0.5) * px;
					if (hit(sx, sy, v) < 0) {
						continue;
					}
					double edge = 1 - Math.abs(v[6]);
					double shine = 0.64 + 0.05 * Math.sin(v[6] * 88);
					c.set(0xe0a63a);
					c.mix(0xffdc86, 0.50 + 0.11 * Math.sin(v[6] * 88));
					// Webkante: rote Samtlinie, außen Goldkordel
					if (v[7] < 2) {
						double line = Art.smooth(0.10, 0.13, edge) * Art.smooth(0.27, 0.24, edge);
						c.mix(0xa50f22, line * 0.95);
						shine = Art.mix(shine, 0.35, line);
						double cord = Art.smooth(0.10, 0.07, edge);
						c.mix(0x8a5516, cord * (0.45 + 0.45 * Math.sin(v[5] * 420 + v[6] * 30)));
					}
					c.mul(v[7]);
					r += c.r * part;
					g += c.g * part;
					bl += c.b * part;
					gloss += shine * Math.min(1, v[7] + 0.1) * part;
					nx += v[3] * 0.92 * part;
					ny += v[4] * 0.92 * part;
					on += part;
				}
			}
			if (on > 0) {
				b.color.set(b.color.r * (1 - on) + r, b.color.g * (1 - on) + g, b.color.b * (1 - on) + bl);
				b.gloss = b.gloss * (1 - on) + gloss;
				b.nx = b.nx * (1 - on) + nx;
				b.ny = b.ny * (1 - on) + ny;
				b.alpha += (1 - b.alpha) * on;
			}
		}

		/** Vorderstes Dreieck am Punkt; seine Werte nach {@code out}. */
		private static int hit(double x, double y, double[] out) {
			int cx = (int) Math.floor((x - X0) / CELL);
			int cy = (int) Math.floor((y - Y0) / CELL);
			if (cx < 0 || cy < 0 || cx >= W || cy >= H) {
				return -1;
			}
			int best = -1;
			double top = -9;
			double ba = 0;
			double bb = 0;
			for (int i : GRID[cy * W + cx]) {
				int a = tri[i * 3] * V;
				int b = tri[i * 3 + 1] * V;
				int c = tri[i * 3 + 2] * V;
				double x0 = vert[c];
				double y0 = vert[c + 1];
				double ax = vert[a] - x0;
				double ay = vert[a + 1] - y0;
				double bx = vert[b] - x0;
				double by = vert[b + 1] - y0;
				double det = ax * by - ay * bx;
				if (Math.abs(det) < 1e-14) {
					continue;
				}
				double p = ((x - x0) * by - (y - y0) * bx) / det;
				double q = ((y - y0) * ax - (x - x0) * ay) / det;
				if (p < 0 || q < 0 || p + q > 1) {
					continue;
				}
				double z = p * vert[a + 2] + q * vert[b + 2] + (1 - p - q) * vert[c + 2];
				if (z > top) {
					top = z;
					best = i;
					ba = p;
					bb = q;
				}
			}
			if (best >= 0 && out != null) {
				int a = tri[best * 3] * V;
				int b = tri[best * 3 + 1] * V;
				int c = tri[best * 3 + 2] * V;
				for (int k = 0; k < V; k++) {
					out[k] = ba * vert[a + k] + bb * vert[b + k] + (1 - ba - bb) * vert[c + k];
				}
			}
			return best;
		}
	}

	// ------------------------------------------------------------------ in der Kugel

	/** Himmel, Mond, Berge und Wald (Kugelradien; zum Rand hin gestaucht wie durch Glas). */
	private static void far(Relief.Brush b, double u, double v, double px) {
		double bulge = 1 + 0.16 * (u * u + v * v);
		u *= bulge;
		v *= bulge;
		Rgb c = b.color;
		c.ramp(SKY, (v + 1.0) / 1.32);
		// Sterne
		double gx = u * 13 + 40;
		double gy = v * 13 + 40;
		int ix = (int) gx;
		int iy = (int) gy;
		if (v < 0.05 && Art.rnd(ix, iy, 701) < 0.5) {
			double dx = gx - ix - 0.2 - 0.6 * Art.rnd(ix, iy, 702);
			double dy = gy - iy - 0.2 - 0.6 * Art.rnd(ix, iy, 703);
			double size = 0.035 + 0.05 * Art.rnd(ix, iy, 704);
			c.add(0xe8efff, Art.smooth(size + 0.05, size * 0.4, Math.sqrt(dx * dx + dy * dy)) * Art.smooth(0.05, -0.3, v));
		}
		// Mond mit Hof und Meeren
		double mx = u - 0.40;
		double my = v + 0.43;
		double m = Math.sqrt(mx * mx + my * my);
		c.add(0xbfd0ff, 0.50 * Math.exp(-Math.max(0, m - 0.17) / 0.11));
		double disc = Art.cover(m - 0.17, px);
		if (disc > 0) {
			double sea = Art.fbm(u * 9 + 3, v * 9, 3, 711);
			c.mix(blend(0xfffaf0, 0xe2dccb, Art.smooth(0.44, 0.66, sea)), disc);
			c.mul(1 - disc * 0.10 * Art.smooth(0.10, 0.17, m));
		}
		mountains(c, u, v, px);
		// drei Reihen Tannen, nach vorn dunkler, dazwischen Nebel
		for (int row = 0; row < 3; row++) {
			double base = 0.20 + 0.075 * row;
			double step = 0.050 + 0.018 * row;
			double line = 9;
			double k = Math.floor(u / step);
			for (int i = -1; i <= 1; i++) {
				int id = (int) k + i + 500;
				double cx = (k + i + 0.5 + 0.5 * (Art.rnd(id, row, 741) - 0.5)) * step;
				double h = step * (2.0 + 1.5 * Art.rnd(id, row, 742));
				double top = base - h + 0.03 * Math.sin(u * 5 + row);
				double f = (v - top) / h;
				if (f > 0) {
					double w = step * 0.62 * f * (0.72 + 0.28 * Art.fract(f * 5));
					line = Math.min(line, Math.abs(u - cx) - w);
				}
			}
			line = Math.min(line, base - v);
			double on = Art.cover(line, px);
			int col = row == 0 ? 0x3d5fa6 : row == 1 ? 0x24478a : 0x143064;
			c.mix(blend(col, 0xdbe6ff, 0.35 * Art.smooth(0.0, 0.10, v - base + 0.02)), on);
		}
		b.alpha = 1;
	}

	/** Berge: Mitte, Gipfelhöhe, Neigung der Flanken; hinten zuerst. */
	private static final double[] PEAKS = {
		-0.95, -0.10, 0.62, -0.30, -0.13, 0.70, 0.28, -0.05, 0.60, 0.98, -0.12, 0.66,
		-0.66, -0.20, 0.78, 0.02, -0.02, 0.62, 0.78, -0.17, 0.72,
		-1.05, 0.02, 0.60, -0.34, 0.03, 0.66, 0.36, 0.06, 0.64, 1.10, 0.02, 0.62,
	};

	/** Verschneite Gipfel, rechts vom Mond beschienen, links im blauen Schatten; Fels schaut in Rinnen durch. */
	private static void mountains(Rgb c, double u, double v, double px) {
		if (v < -0.25) {
			return;
		}
		for (int i = 0; i < PEAKS.length; i += 3) {
			double near = i / (double) PEAKS.length;
			double du = u - PEAKS[i];
			double jag = 0.045 * (Art.fbm(u * 11 + i, 0.5, 3, 721 + i) - 0.5);
			double top = PEAKS[i + 1] + Math.abs(du) * PEAKS[i + 2] + jag;
			double on = Art.cover((top - v) * 0.8, px);
			if (on <= 0) {
				continue;
			}
			double deep = v - PEAKS[i + 1];
			// Grat läuft im Zickzack vom Gipfel herunter, Nebengrate zweigen ab
			double ridge = du - 0.10 * (Art.fbm(3 + i, v * 9, 3, 731) - 0.5) - 0.05 * deep;
			double rib = Art.fbm((du + deep * 0.75) * 13 + i, (du - deep * 0.75) * 5, 3, 741 + i) - 0.5;
			double sun = Art.smooth(-0.012, 0.018, ridge + 0.32 * rib * Art.smooth(0.02, 0.20, deep));
			int col = blend(blend(0x5a74c4, 0x3d58ab, near), blend(0xffe9ea, 0xf2f6ff, near), sun);
			double rock = Art.smooth(0.55, 0.66, Art.fbm(du * 26 + deep * (du < 0 ? 16 : -16), v * 12, 3, 751 + i)) * Art.smooth(0.03, 0.12, deep);
			col = blend(col, blend(0x33478f, 0x6b6fa8, sun), 0.75 * rock);
			// unten im Dunst
			col = blend(col, 0xf4b9b4, Art.clamp01(0.30 - 0.22 * near + 1.0 * Math.max(0, deep - 0.10)));
			c.mix(col, on);
		}
	}

	/** Schneehügel, Häuser, Kirche und der Christbaum davor. */
	private static void near(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		double u = x / R;
		double v = y / R;
		double p = px / R;
		church(b, u, v, p);
		house(b, u, v, p);
		// Hügel
		double line = 0.47 - 0.05 * Math.sin(u * 3.4 + 0.6) + 0.10 * u * u * Math.signum(u) * -0.3 - 0.012 * Art.noise(u * 9, 2, 761);
		double on = Art.cover(line - v, p);
		if (on > 0) {
			double deep = v - line;
			double drift = Art.fbm(u * 3.2 + 0.8 * v, v * 11, 3, 762);
			int col = blend(0xffffff, 0x9dbdf4, Art.clamp01(0.02 + 0.9 * deep + 1.1 * (0.5 - drift)));
			// warmer Schein von Baum und Fenstern
			double du = u;
			double dv = (v - 0.60) * 2.6;
			col = blend(col, 0xffe2b4, 0.62 * Math.exp(-(du * du + dv * dv) / 0.20));
			b.lay(on, col, 0, -0.10, -0.22, 0.004 * drift * on);
			b.alpha += (1 - b.alpha) * on;
			// Glitzern
			int gx = (int) (u * 60 + 100);
			int gy = (int) (v * 60 + 100);
			if (Art.rnd(gx, gy, 763) < 0.10) {
				double dx = u * 60 + 100 - gx - 0.5;
				double dy = v * 60 + 100 - gy - 0.5;
				b.color.mix(0xffffff, on * 0.8 * Art.smooth(0.30, 0.10, Math.sqrt(dx * dx + dy * dy)));
			}
		}
		Tree.S.paint(b, x, y, px);
	}

	/** Dreieck/Trapez-Hilfe: Deckung eines Giebels mit Spitze (cx, top), halber Breite w unten bei {@code low}. */
	private static double gable(double u, double v, double cx, double top, double low, double w) {
		double f = (v - top) / (low - top);
		return Math.max(Math.abs(u - cx) - w * f, Math.max(top - v, v - low));
	}

	private static void put(Relief.Brush b, double a, int color, double nx, double ny) {
		if (a > 0) {
			b.lay(a, color, 0.05, nx, ny, 0);
			b.alpha += (1 - b.alpha) * a;
		}
	}

	private static double rect(double u, double v, double cx, double cy, double w, double h) {
		return Math.max(Math.abs(u - cx) - w, Math.abs(v - cy) - h);
	}

	private static void house(Relief.Brush b, double u, double v, double p) {
		double cx = -0.578;
		if (Math.abs(u - cx) > 0.32 || v < -0.2 || v > 0.6) {
			return;
		}
		// Schornstein mit Schneehaube
		put(b, Art.cover(rect(u, v, -0.44, 0.02, 0.028, 0.10), p), 0x6a3a34, 0, 0);
		put(b, Art.cover(rect(u, v, -0.44, -0.085, 0.036, 0.016), p), 0xf4f8ff, 0, -0.3);
		// Wand aus Balken
		double wall = Math.max(Art.cover(rect(u, v, cx, 0.35, 0.185, 0.17), p), Art.cover(gable(u, v, cx, -0.03, 0.19, 0.20), p));
		double beam = Art.fract(v * 22);
		put(b, wall, blend(0x6b3a20, 0x9a5a30, Art.smooth(0, 0.5, beam) * Art.smooth(1, 0.8, beam)), 0, 0);
		// Tür
		put(b, Art.cover(rect(u, v, cx, 0.40, 0.034, 0.075), p), 0x7a1420, 0, 0);
		windows(b, u, v, p, 0, 3);
		// Dach: dicke Schneedecke über dem Giebel, unten Eiszapfen
		double slant = Math.abs(u - cx) * 0.98;
		double roof = v - (-0.075 + slant);
		double swell = 0.012 * Math.sin(u * 34);
		double thick = 0.075 + swell;
		double snow = Math.max(Math.max(-roof, roof - thick), Math.abs(u - cx) - 0.265);
		put(b, Art.cover(Math.max(Math.max(-(roof - 0.01), roof - thick - 0.022), Math.abs(u - cx) - 0.25), p), 0x3a1c12, 0, 0);
		put(b, Art.cover(snow, p), blend(0xffffff, 0xa9c3ee, Art.smooth(0.2, 1.0, roof / thick)), u < cx ? -0.35 : 0.35, -0.35);
		double tip = Art.fract(u * 32);
		double ice = roof - thick - 0.040 * Art.rnd((int) Math.floor(u * 32) + 90, 1, 771) * (1 - Math.abs(tip * 2 - 1));
		put(b, Art.cover(Math.max(Math.max(ice, thick * 0.8 - roof), Math.abs(u - cx) - 0.255), p) * 0.8, 0xcfe4ff, 0, 0);
	}

	private static void church(Relief.Brush b, double u, double v, double p) {
		if (u < 0.34 || u > 0.92 || v < -0.46 || v > 0.6) {
			return;
		}
		// Schiff
		put(b, Art.cover(rect(u, v, 0.66, 0.36, 0.165, 0.17), p), blend(0xd9b48c, 0xa87c62, Art.smooth(0.2, 0.5, v)), 0, 0);
		double roof = v - 0.035 - 0.30 * Math.max(0, u - 0.66) * 0.4;
		double side = Math.max(Math.abs(u - 0.66) - 0.13 - 0.42 * (v - 0.04), Math.max(0.04 - v, v - 0.20));
		put(b, Art.cover(side, p), blend(0xffffff, 0x9db9ea, Art.smooth(0, 0.16, roof)), 0.1, -0.35);
		put(b, Art.cover(rect(u, v, 0.66, 0.205, 0.198, 0.010), p), 0xe8f1ff, 0, 0);
		// Turm
		put(b, Art.cover(rect(u, v, 0.50, 0.20, 0.072, 0.33), p), blend(0xe6c39a, 0xa27257, Art.smooth(0.46, 0.57, u)), 0, 0);
		int course = (int) Math.floor(v * 34 + 40);
		double stone = Math.min(Math.abs(Art.fract(v * 34 + 40) - 0.5), Math.abs(Art.fract(u * 17 + (course & 1) * 0.5) - 0.5) * 2);
		double wall = Math.max(Art.cover(rect(u, v, 0.50, 0.20, 0.072, 0.33), p), Art.cover(rect(u, v, 0.66, 0.37, 0.165, 0.15), p));
		b.color.mul(1 - wall * (0.20 * Art.smooth(0.40, 0.47, 0.5 - stone) + 0.10 * Art.rnd(course, (int) Math.floor(u * 17 + (course & 1) * 0.5), 772)));
		put(b, Art.cover(rect(u, v, 0.50, -0.02, 0.080, 0.007), p), 0x8a5a45, 0, 0);
		put(b, Art.cover(gable(u, v, 0.50, -0.40, -0.12, 0.092), p), blend(0xffffff, 0x86a5e0, Art.smooth(0.48, 0.55, u)), u < 0.5 ? -0.3 : 0.3, -0.2);
		put(b, Art.cover(rect(u, v, 0.50, -0.122, 0.097, 0.010), p), 0xf6faff, 0, 0);
		put(b, Art.cover(Math.min(rect(u, v, 0.50, -0.425, 0.005, 0.040), rect(u, v, 0.50, -0.435, 0.020, 0.005)), p), 0xffd070, 0, 0);
		windows(b, u, v, p, 3, 6);
	}

	/** Leuchtende Fenster mit Kreuz und Schneebrett. */
	private static void windows(Relief.Brush b, double u, double v, double p, int from, int to) {
		for (int i = from; i < to; i++) {
			double[] w = WINDOWS[i];
			double du = u - w[0];
			double dv = v - w[1];
			double d = Math.max(Math.abs(du) - w[2], Math.abs(dv) - w[3]);
			if (i >= 3) {
				// Kirchenfenster: oben rund
				double top = dv + w[3] - w[2];
				d = top < 0 ? Math.max(d, Math.sqrt(du * du + top * top) - w[2]) : d;
			}
			put(b, Art.cover(d - 0.010, p), 0x4a2414, 0, 0);
			double on = Art.cover(d, p);
			put(b, on, blend(0xffe9a8, 0xff9a3c, Art.smooth(-w[3], w[3], dv)), 0, 0);
			put(b, on * Art.cover(Math.min(Math.abs(du), Math.abs(dv)) - 0.003, p), 0x6a3418, 0, 0);
			put(b, Art.cover(rect(u, v, w[0], w[1] + w[3] + 0.012, w[2] + 0.014, 0.007), p), 0xffffff, 0, 0);
		}
	}

	/** Höhe und halbe Breite des Christbaums an der Stelle f (0 = Spitze). */
	private static double treeY(double f) {
		return Tree.TOP + (Tree.LOW - Tree.TOP) * f;
	}

	private static double treeWidth(double f) {
		return 0.012 + 0.136 * Math.pow(f, 0.92);
	}

	/** Der Christbaum: Lagen von Zweigen rundum, Schnee, Lichterkette, Kugeln, Stern, Geschenke. */
	private static final class Tree {
		static final double TOP = -0.182;
		static final double LOW = 0.172;
		static final Strokes S = build();

		private static Strokes build() {
			Strokes s = new Strokes(-0.30, -0.30, 0.30, 0.34, 0.012);
			// Schatten im Schnee, Stamm
			s.soft(-0.09, LOW + 0.028, 0.12, LOW + 0.030, 0.012, 0.030, 0x27457f, 0.75);
			s.line(0, LOW - 0.02, 0, LOW + 0.030, 0.012, 0.014, 0x4a2c16, 0x2e1a0c, 0.1, 0.8);
			int tiers = 11;
			for (int i = tiers - 1; i >= 0; i--) {
				double f = (i + 0.35) / tiers;
				double w = treeWidth(f + 0.06);
				double drop = 0.030 + 0.030 * f;
				int n = 9 + i * 2;
				s.soft(-w * 0.75, treeY(f) + drop * 1.25, w * 0.75, treeY(f) + drop * 1.25, 0.004, 0.018, 0x02100c, 0.55);
				for (int k = 0; k < n; k++) {
					// von außen nach innen, damit die vorderen Zweige oben liegen
					int m = k % 2 == 0 ? k / 2 : n - 1 - k / 2;
					double side = -1 + 2.0 * m / (n - 1);
					double a = side * 1.35;
					double ex = w * Math.sin(a) / Math.sin(1.35);
					double ey = drop * (0.55 + 0.75 * Math.cos(a));
					double sx = ex * 0.22;
					double len = Math.sqrt((ex - sx) * (ex - sx) + ey * ey) * (0.90 + 0.2 * Art.rnd(m, i, 801));
					double tone = 0.24 + 0.30 * Art.rnd(m, i, 802) - 0.12 * side;
					sprig(s, sx, treeY(f), Math.atan2(ey, ex - sx) + 0.18 * Math.signum(side), len, 0.0130, -0.36 * Math.signum(side), tone, 0.56, 8000 + i * 40 + m);
				}
			}
			int[] colors = {0xc8142c, 0xe6b04a, 0xc8142c, 0x3f7fe0, 0xe6b04a};
			int id = 0;
			for (int row = 0; row < 6; row++) {
				double f = (row + 1.35) / 6.6;
				double w = treeWidth(f) * 0.80;
				int n = 2 + row;
				for (int i = 0; i < n; i++) {
					double u = -1 + 2.0 * (i + 0.5) / n + 0.12 * (Art.rnd(i, row, 811) - 0.5);
					bauble(s, w * u, treeY(f) + 0.026 * (1 - u * u) + 0.012, 0.0062 + 0.0016 * f, colors[id++ % colors.length]);
				}
			}
			double[] l = Lights.INNER;
			for (int i = 0; i + 4 < l.length && l[i + 2] < 0.007; i += 4) {
				if (l[i + 4 + 2] < 0.007 && l[i + 4] > l[i]) {
					// Kabel der Lichterkette
					s.line(l[i], l[i + 1], l[i + 4], l[i + 5], 0.0008, 0.0008, 0x0a2a1e, 0x0a2a1e, 0.1, 0.4);
				}
				s.dot(l[i], l[i + 1], 0.0030, 0xffe9b0, 0.3, 0.4);
			}
			star(s, 0, TOP - 0.012, 0.024);
			gift(s, -0.088, LOW + 0.026, 0.020, 0.015, 0xe0b04c, 0xb3122a);
			gift(s, 0.076, LOW + 0.028, 0.017, 0.018, 0x2c5fb8, 0xf4f4ff);
			gift(s, -0.056, LOW + 0.036, 0.017, 0.013, 0xb3122a, 0xf0c060);
			gift(s, 0.108, LOW + 0.036, 0.020, 0.013, 0xb3122a, 0xf0c060);
			return s.done();
		}

		private static void gift(Strokes s, double x, double y, double w, double h, int color, int band) {
			s.soft(x - w * 0.6, y + h, x + w, y + h, 0.002, 0.008, 0x1c3a72, 0.6);
			for (double q = -1; q <= 1.001; q += 0.1) {
				s.line(x + q * w, y - h, x + q * w, y + h, w * 0.085, w * 0.085, blend(color, 0xffffff, 0.16 - 0.10 * q), blend(color, 0x000010, 0.18 + 0.12 * q), 0.4, 0);
			}
			s.line(x, y - h, x, y + h, w * 0.17, w * 0.17, band, blend(band, 0x402000, 0.3), 0.8, 0.5);
			s.line(x - w, y - h * 0.1, x + w, y - h * 0.1, w * 0.13, w * 0.13, band, blend(band, 0x402000, 0.3), 0.8, 0.5);
			for (int m = -1; m <= 1; m += 2) {
				s.line(x, y - h * 1.12, x + m * w * 0.55, y - h * 1.75, w * 0.09, w * 0.22, band, band, 0.8, 0.8);
			}
		}

		/** Fünfzackiger Goldstern aus hellen und dunklen Facetten. */
		private static void star(Strokes s, double x, double y, double size) {
			for (int i = 0; i < 5; i++) {
				double a = -Math.PI / 2 + i * Art.TAU / 5;
				for (int k = 0; k < 14; k++) {
					double f = k / 14.0;
					double r = size * f;
					double w = size * 0.23 * (1 - f);
					double nx = -Math.sin(a);
					double ny = Math.cos(a);
					double cx = x + Math.cos(a) * r;
					double cy = y + Math.sin(a) * r;
					double t = size * 0.04;
					s.line(cx, cy, cx + nx * w, cy + ny * w, t, t * 0.7, 0xffe08a, 0xc07a1c, 0.6, 0.2);
					s.line(cx, cy, cx - nx * w, cy - ny * w, t, t * 0.7, 0xfff6cf, 0xf3bd4e, 0.6, 0.2);
				}
			}
		}
	}

	/** Goldener Schlitten mit drei Rentieren, nach rechts unterwegs. */
	private static final class Sleigh {
		static final Strokes S = build();

		private static Strokes build() {
			Strokes s = new Strokes(-0.14, -0.06, 0.14, 0.06, 0.01);
			int dark = 0xc98a30;
			int lit = 0xffdf92;
			// Zügel
			s.line(-0.040, -0.004, 0.092, -0.012, 0.0007, 0.0007, lit, lit, 0, 0);
			for (int i = 0; i < 3; i++) {
				deer(s, 0.012 + i * 0.040, -0.002 - i * 0.003, i, i == 2);
			}
			// Kufe
			double[] k = {-0.100, 0.016, -0.050, 0.018, -0.034, 0.014, -0.029, 0.006, -0.034, 0.001};
			for (int i = 0; i + 3 < k.length; i += 2) {
				s.line(k[i], k[i + 1], k[i + 2], k[i + 3], 0.0014, 0.0014, lit, lit, 0.8, 0.5);
			}
			s.line(-0.088, 0.016, -0.084, 0.004, 0.001, 0.001, lit, dark, 0.5, 0.5);
			s.line(-0.056, 0.017, -0.058, 0.004, 0.001, 0.001, lit, dark, 0.5, 0.5);
			// Sack, Weihnachtsmann, Wanne
			s.dot(-0.086, -0.016, 0.0125, 0x9c5f2a, 0.1, 0.8);
			s.dot(-0.080, -0.026, 0.0060, 0xb87838, 0.1, 0.8);
			s.line(-0.062, -0.006, -0.061, -0.017, 0.0080, 0.0062, 0xb3122a, 0xd8233a, 0.2, 0.8);
			s.line(-0.060, -0.014, -0.050, -0.010, 0.0026, 0.0022, 0xd8233a, 0xd8233a, 0.2, 0.8);
			s.dot(-0.060, -0.0260, 0.0046, 0xf2c39c, 0.1, 0.6);
			s.line(-0.058, -0.0225, -0.0575, -0.018, 0.0040, 0.0026, 0xffffff, 0xf2f6ff, 0.1, 0.6);
			s.line(-0.0610, -0.0300, -0.068, -0.0355, 0.0040, 0.0014, 0xd8233a, 0xb3122a, 0.2, 0.8);
			s.line(-0.0650, -0.0290, -0.0565, -0.0298, 0.0014, 0.0014, 0xffffff, 0xffffff, 0.1, 0.5);
			s.dot(-0.0690, -0.0350, 0.0020, 0xffffff, 0.1, 0.5);
			for (int i = 0; i <= 10; i++) {
				double f = i / 10.0;
				double top = -0.012 + 0.012 * Math.sin(f * Math.PI) - 0.004 * f;
				double x = Art.mix(-0.101, -0.043, f);
				s.line(x, top, x * 0.96 - 0.004, 0.0035, 0.0034, 0.0034, blend(0xc81a30, 0xe23a44, f), 0x8a0c1c, 0.6, 0.15);
			}
			s.line(-0.104, -0.0145, -0.086, -0.0045, 0.0014, 0.0014, lit, lit, 0.9, 0.6);
			s.line(-0.086, -0.0045, -0.058, -0.0045, 0.0014, 0.0014, lit, lit, 0.9, 0.6);
			s.line(-0.058, -0.0045, -0.040, -0.0165, 0.0014, 0.0014, lit, lit, 0.9, 0.6);
			s.line(-0.100, 0.0058, -0.046, 0.0058, 0.0012, 0.0012, lit, lit, 0.9, 0.6);
			return s.done();
		}

		private static void deer(Strokes s, double x, double y, int i, boolean lead) {
			int fur = 0xa8692f;
			int lit = 0xe8b065;
			double g = 0.010 * Math.sin(i * 2.1);
			// Beine im Galopp
			s.line(x - 0.009, y + 0.002, x - 0.017 - g * 0.3, y + 0.013, 0.0018, 0.0008, fur, 0x6a3c18, 0.1, 0.7);
			s.line(x - 0.007, y + 0.003, x - 0.010, y + 0.015, 0.0018, 0.0008, fur, 0x6a3c18, 0.1, 0.7);
			s.line(x + 0.009, y + 0.002, x + 0.018, y + 0.008, 0.0017, 0.0008, fur, 0x6a3c18, 0.1, 0.7);
			s.line(x + 0.018, y + 0.008, x + 0.014, y + 0.014, 0.0009, 0.0007, fur, 0x6a3c18, 0.1, 0.7);
			s.line(x + 0.008, y + 0.003, x + 0.015, y + 0.012, 0.0017, 0.0008, fur, 0x6a3c18, 0.1, 0.7);
			s.line(x - 0.010, y - 0.001, x + 0.009, y - 0.001, 0.0050, 0.0046, fur, lit, 0.2, 0.85);
			s.line(x - 0.0145, y - 0.004, x - 0.0165, y - 0.007, 0.0016, 0.0010, 0xffffff, 0xffffff, 0.1, 0.5);
			s.line(x + 0.010, y - 0.003, x + 0.0155, y - 0.012, 0.0036, 0.0024, lit, lit, 0.2, 0.8);
			s.line(x + 0.0155, y - 0.0130, x + 0.0215, y - 0.0105, 0.0028, 0.0015, lit, fur, 0.2, 0.8);
			// Halsband, Geweih
			s.line(x + 0.010, y - 0.0065, x + 0.0155, y - 0.0050, 0.0010, 0.0010, 0xc8142c, 0xc8142c, 0.4, 0.5);
			s.line(x + 0.0145, y - 0.0150, x + 0.0100, y - 0.0230, 0.0008, 0.0006, 0xffe6b0, 0xffe6b0, 0.2, 0.3);
			s.line(x + 0.0120, y - 0.0195, x + 0.0070, y - 0.0200, 0.0006, 0.0005, 0xffe6b0, 0xffe6b0, 0.2, 0.3);
			s.line(x + 0.0155, y - 0.0150, x + 0.0165, y - 0.0230, 0.0008, 0.0006, 0xffe6b0, 0xffe6b0, 0.2, 0.3);
			s.line(x + 0.0160, y - 0.0195, x + 0.0205, y - 0.0215, 0.0006, 0.0005, 0xffe6b0, 0xffe6b0, 0.2, 0.3);
			if (lead) {
				s.soft(x + 0.0225, y - 0.0100, x + 0.0225, y - 0.0100, 0.001, 0.006, 0xff5040, 0.6);
				s.dot(x + 0.0225, y - 0.0100, 0.0017, 0xff3020, 0.6, 0.4);
			}
		}
	}

	// ------------------------------------------------------------------ Glas und Fassung

	/** Glashülle: dunkler Rand, helle Lichtkante, Fensterspiegelung, warmer Bogen vom Samt. */
	private static void glass(Relief.Brush b, double x, double y, double px) {
		double u = x / R;
		double v = y / R;
		double r = Math.sqrt(u * u + v * v);
		b.alpha = 0;
		if (r > 1.03) {
			return;
		}
		double a = 0.80 * Math.pow(Art.clamp01(r), 9);
		b.color.set(0x0b1538).mul(a);
		b.alpha = a;
		// Widerschein des Samts am Rand, oben links kühl
		double rim = Math.pow(Art.clamp01(r), 16);
		b.color.add(0xff4a40, rim * 0.50 * Art.smooth(-0.3, 0.9, u * 0.6 + v * 0.8));
		b.color.add(0x9fc4ff, rim * 0.55 * Art.smooth(-0.1, 0.9, -u * 0.7 - v * 0.7));
		b.color.add(0xdfeaff, 0.75 * Art.glow(r - 0.982, 0.008) * (0.35 + 0.65 * Art.smooth(-0.9, 0.8, -u - v)) * Art.cover((r - 1) * R, px));
		// Fensterspiegelung oben links: auf die Wölbung gebogenes Sprossenfenster
		double w = Math.sqrt(Math.max(0, 1 - Math.min(1, r * r)));
		double su = u / (1 + w);
		double sv = v / (1 + w);
		double p = (su + 0.40) * 0.86 - (sv + 0.26) * 0.42;
		double q = (sv + 0.26) * 0.86 + (su + 0.40) * 0.42;
		double pane = Math.max(Math.abs(p) - 0.105, Math.abs(q) - 0.150);
		double bars = Math.min(Math.abs(p), Math.abs(q)) - 0.009;
		double shine = Art.smooth(0.006, -0.012, pane) * Art.smooth(-0.003, 0.006, bars);
		b.color.add(0xeaf2ff, shine * (0.10 + 0.26 * Art.smooth(0.15, -0.20, q + p)));
		// Sichel unten rechts
		double cu = u - 0.10;
		double cv = v - 0.10;
		double inner = Math.sqrt(cu * cu + cv * cv);
		double sickle = Art.smooth(0.80, 0.86, inner) * Art.smooth(0.965, 0.90, r) * Art.smooth(0.55, 0.95, u * 0.72 + v * 0.69);
		b.color.add(0xffc98a, 0.34 * sickle);
	}

	/**
	 * Eine Zacke der Fassung: grünes Email in Gold, mit Ranke, Rubin und Perle an der Spitze.
	 * x läuft einmal über die Zacke, y vom Pol weg.
	 */
	private static void leaf(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		double p = Art.fract(x / LEAF) - 0.5;
		double lam = y / R;
		double wide = Art.TAU / LEAVES * Math.sin(lam) * R;
		double ex = p * wide;
		double ax = Math.abs(ex);
		// Kontur: geschweifter Spitzbogen
		double q = 1 - Math.abs(p) * 2;
		double tip = 0.170 + 0.092 * Math.pow(q, 1.45) + 0.012 * Math.sin(q * Math.PI);
		double steep = (0.092 * 1.45 * Math.pow(Math.max(q, 0.02), 0.45)) * 2 / Math.max(wide, 0.02);
		double d = (y - tip) / Math.sqrt(1 + steep * steep);
		// Schatten aufs Glas
		double dark = 0.55 * Art.smooth(0.022, -0.004, d - 0.004);
		b.alpha = dark;
		double on = Art.cover(d, px);
		if (on > 0) {
			b.lay(on, blend(0x0c6a48, 0x053524, Art.smooth(-0.02, -0.12, d)), 0.80, 0, 0, 0);
			b.alpha += (1 - b.alpha) * on;
			// Strahlen im Email
			b.color.mul(1 + 0.22 * on * Math.sin(Math.atan2(ex, 0.20 - y) * 70));
			// Ranken: gespiegelte Schnecken
			double wire = 9;
			double sx = ax - 0.030;
			double sy = y - 0.150;
			wire = Math.min(wire, curl(sx, sy, 0.017));
			wire = Math.min(wire, curl(0.016 - ax, y - 0.205, 0.011));
			wire = Math.min(wire, Math.abs(d + 0.017) - 0.0012);
			gold(b, wire - 0.0004, 0.0018, on, px, 0xe8b852);
		}
		// Goldkante mit Perlen
		gold(b, Math.abs(d) - 0.0042, 0.0042, 1, px, 0xe0a640);
		// Reif oberhalb der Zacken
		double band = Math.abs(y - 0.105);
		gold(b, band - 0.0075, 0.0075, 1, px, 0xdba03a);
		double step = wide / 6;
		double pe = (Art.fract(p * 6) - 0.5) * step;
		ball(b, pe, y - 0.105, 0.0052, 0xfff2dc, px);
		if (y < 0.10) {
			// zum Pol hin geschlossenes Gold mit Rippen
			double cap = Art.cover(y - 0.098, px);
			double rib = Math.cos(Art.TAU * p * 3);
			b.lay(cap, blend(0x9a6420, 0xe9b650, 0.5 + 0.5 * rib), 0.95, -0.6 * Math.sin(Art.TAU * p * 3), 0, 0);
			b.alpha += (1 - b.alpha) * cap;
		}
		// Rubin in goldener Fassung, Perle an der Spitze
		gold(b, Math.sqrt(ex * ex + (y - 0.182) * (y - 0.182) * 0.55) - 0.0145, 0.0145, 1, px, 0xe8b852);
		double rx = ex / 0.0105;
		double ry = (y - 0.182) / 0.0142;
		double rr = Math.sqrt(rx * rx + ry * ry);
		double ruby = Art.cover((rr - 1) * 0.0105, px);
		if (ruby > 0) {
			b.lay(ruby, blend(0xff4a5a, 0x9a0618, Art.smooth(0.0, 1, rr)), 1, rx * 0.7, ry * 0.7, 0);
			b.color.mix(0xffd0d0, ruby * 0.8 * Art.smooth(0.4, 0.1, Math.sqrt((rx + 0.35) * (rx + 0.35) + (ry + 0.4) * (ry + 0.4))));
		}
		ball(b, ex, y - 0.278, 0.0095, 0xfff4e4, px);
		ball(b, wide * 0.5 - ax, y - 0.176, 0.0060, 0xffd878, px);
	}

	private static double curl(double x, double y, double size) {
		double r = Math.sqrt(x * x + y * y);
		if (r > size * 1.3) {
			return r - size;
		}
		double a = Math.atan2(y, x) / Art.TAU + 0.5;
		double turn = r / size * 2.0 - a;
		double k = turn - Math.rint(turn);
		return r > size * 1.12 ? r - size * 1.12 : Math.abs(k) * size / 2.0 - 0.0009;
	}

	private static void gold(Relief.Brush b, double d, double high, double on, double px, int color) {
		double a = Art.cover(d, px) * on;
		if (a > 0) {
			b.lay(a, color, 1, 0, 0, 0.7 * Math.sqrt(Math.max(0, high * high - (d + high) * (d + high))));
			b.alpha += (1 - b.alpha) * a;
		}
	}

	private static void ball(Relief.Brush b, double dx, double dy, double r, int color, double px) {
		double d = Math.sqrt(dx * dx + dy * dy);
		double a = Art.cover(d - r, px);
		if (a > 0) {
			b.lay(a, color, 1, dx / r * 0.85, dy / r * 0.85, 0);
			b.alpha += (1 - b.alpha) * a;
		}
	}

	/** Kordel, Kappe mit Öse, unten der Knauf und die Quaste – in den Maßen der Kugel. */
	private static void fittings(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		Tassel.S.paint(b, x, y, px);
		double ax = Math.abs(x);
		// Kordel
		if (y < -R - 0.055) {
			double cord = Math.abs(x) - 0.0065;
			double a = Art.cover(cord, px);
			double twist = Math.sin((y * 1.0 + x * 0.9) * 380);
			b.lay(a, blend(0xa8691c, 0xf6cd70, 0.5 + 0.5 * twist), 0.8, x / 0.0065 * 0.8, 0.25 * twist, 0);
			b.alpha += (1 - b.alpha) * a;
		}
		// Öse
		double ry = y + R + 0.072;
		double ring = Math.abs(Math.sqrt(x * x + ry * ry) - 0.019);
		gold(b, ring - 0.0050, 0.0050, 1, px, 0xe8b04a);
		// Kappe: geriffelte Hülse mit Wulst
		double cy = y + R + 0.022;
		double wide = 0.047 + 0.010 * Art.smooth(-0.02, 0.03, cy);
		double cap = Math.max(ax - wide, Math.abs(cy) - 0.030);
		double on = Art.cover(cap, px);
		if (on > 0) {
			double n = x / wide;
			double a = Math.asin(Math.max(-1, Math.min(1, n)));
			double rib = Math.sin(a * 16);
			b.lay(on, blend(0x9a6420, 0xf0bf5c, 0.55 + 0.45 * rib), 1, n * 0.85 + 0.18 * Math.cos(a * 16), -0.15, 0);
			b.alpha += (1 - b.alpha) * on;
			for (int i = 0; i < 2; i++) {
				double e = cy - (i == 0 ? -0.026 : 0.024);
				double w = Art.cover(Math.max(Math.abs(e) - 0.0065, ax - wide - 0.004), px);
				b.lay(w, 0xf0bd58, 1, n * 0.8, e / 0.0065 * 0.8, 0);
				b.alpha += (1 - b.alpha) * w;
			}
		}
	}

	/** Untere Zierde: Knauf mit Rubin, Kelch und Seidenquaste. */
	private static final class Tassel {
		static final Strokes S = build();

		private static Strokes build() {
			Strokes s = new Strokes(-0.09, R - 0.04, 0.09, 0.66, 0.012);
			for (int layer = 0; layer < 2; layer++) {
				int n = layer == 0 ? 30 : 34;
				for (int i = 0; i < n; i++) {
					int m = i % 2 == 0 ? i / 2 : n - 1 - i / 2;
					double u = -1 + 2.0 * m / (n - 1);
					double end = u * 0.046 + 0.004 * (Art.rnd(m, layer, 901) - 0.5);
					double low = R + 0.222 + 0.014 * Art.rnd(m, layer, 902) - 0.012 * u * u;
					double mid = u * 0.034;
					int c = blend(0x9c0f22, 0xe23a44, (layer == 0 ? 0 : 0.35) + 0.6 * Art.rnd(m, layer, 903));
					s.line(u * 0.017, R + 0.085, mid, R + 0.140, 0.0016, 0.0020, blend(c, 0x300008, 0.45), c, 0.45, 0.85);
					s.line(mid, R + 0.140, end, low, 0.0020, 0.0016, c, blend(c, 0xffb0a0, 0.18), 0.45, 0.85);
				}
			}
			for (int i = 0; i <= 12; i++) {
				double f = i / 12.0;
				double y = R + 0.066 + 0.030 * f;
				double w = 0.012 + 0.012 * Math.sin(f * Math.PI * 0.62);
				s.line(-w, y, w, y, 0.0026, 0.0026, pick(GOLD, 0.75 - 0.4 * f), pick(GOLD, 0.35 - 0.2 * f), 1, 0.6);
			}
			s.line(-0.021, R + 0.098, 0.021, R + 0.098, 0.0042, 0.0042, 0xffdb86, 0xc58a30, 1, 0.85);
			s.dot(0, R + 0.040, 0.0265, 0xd99a34, 1, 0.92);
			s.line(-0.024, R + 0.040, 0.024, R + 0.040, 0.0040, 0.0040, 0xffe39a, 0xd99a34, 1, 0.8);
			s.line(-0.032, R + 0.010, 0.032, R + 0.010, 0.0075, 0.0075, 0xf0bd58, 0xc58a30, 1, 0.85);
			return s.done();
		}
	}

	// ------------------------------------------------------------------ Elytra

	/** Flügel: derselbe Samt, oben ein Tannenbogen mit Lichtern, darunter ein großer Kristall aus Gold und Eis. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		double v = y * 1.25; // der Flügel zeigt y gestaucht
		velvet(b, 0.5 + (x - 0.42) * 0.8, 0.62 + v * 0.42, px);
		double dx = x - 0.50;
		double dy = v - 1.16;
		double d = flake(dx, dy, 0.40, 0);
		double s = flake(dx - 0.014, dy - 0.024, 0.40, 0);
		b.color.mul(1 - 0.60 * Art.smooth(0.045, 0.004, s));
		double r = Math.sqrt(dx * dx + dy * dy);
		b.lay(Art.cover(d - 0.0200, px), 0xdba03a, 1, 0, 0, -0.35 * Math.max(0.0130, d));
		b.lay(Art.cover(d - 0.0130, px), blend(0xffffff, 0x6fa3e6, Art.smooth(0.001, 0.0130, d)), 0.85, 0, 0, -0.0046 - 0.40 * d);
		gold(b, Math.abs(r - 0.052) - 0.010, 0.010, 1, px, 0xe8b04a);
		if (r < 0.05) {
			double on = Art.cover(r - 0.043, px);
			b.lay(on, blend(0xff4a5a, 0x9a0618, r / 0.043), 1, dx / 0.043 * 0.75, dy / 0.043 * 0.75, 0);
			b.color.mix(0xffd8d8, on * 0.8 * Art.smooth(0.012, 0.004, Math.sqrt((dx + 0.015) * (dx + 0.015) + (dy + 0.017) * (dy + 0.017))));
		}
		if (y < 0.5) {
			WingTwigs.S.paint(b, x, v, px);
		}
		b.alpha = 1;
	}

	private static final class WingTwigs {
		static final Strokes S = build();

		private static Strokes build() {
			Strokes s = new Strokes(-0.2, 0, 1, 0.62, 0.02);
			for (int layer = 0; layer < 3; layer++) {
				for (int i = 0; i < 40; i++) {
					int id = i + layer * 60;
					double f = (i + 0.5) / 40;
					double x = -0.20 + 1.0 * f;
					double y = 0.10 + 0.14 * Math.sin(Math.PI * f) - 0.03 * layer;
					double a = 1.57 + ((i & 1) == 0 ? 1 : -1) * (0.8 - 0.2 * layer) + 0.5 * (Art.rnd(id, 1, 951) - 0.5);
					sprig(s, x, y, a, 0.115 * (0.8 + 0.4 * Art.rnd(id, 2, 951)), 0.030, 0.3 * (Art.rnd(id, 3, 951) - 0.5), 0.12 + 0.24 * layer, layer == 0 ? 0 : 0.5, id + 6000);
				}
			}
			for (int i = 0; i < 3; i++) {
				bauble(s, 0.10 + i * 0.16, 0.36 + 0.03 * (i & 1), 0.034, i == 1 ? 0xd99a34 : 0xb90f26);
			}
			for (int i = 0; i < Lights.WING.length; i += 4) {
				lamp(s, Lights.WING[i], Lights.WING[i + 1] * 1.25, 0.014);
			}
			return s.done();
		}
	}
}
