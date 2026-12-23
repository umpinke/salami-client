package dev.salamiclient.capes.art;

/**
 * Gewitter: über nachtblauer See dreht sich ein Wolkenwirbel, aus seinem Auge schlägt ein großer
 * Blitz ins Meer. Er glimmt violett nach, lädt sich auf und entlädt sich einmal je Schleife; am
 * Rand steht ein Leuchtturm, dessen Strahl über das Wasser wandert.
 */
final class StormCape extends CapeDesign {
	/** Wann der Blitz einschlägt. */
	private static final double STRIKE = 0.30;
	/** Auge des Wirbels, Stauchung der Ringe, wie weit innere Ringe tiefer hängen, Arme rundum. */
	private static final double EYE_X = 0.5;
	private static final double EYE_Y = 0.43;
	private static final double FLAT = 0.46;
	private static final double SINK = 0.20;
	private static final int ARMS = 6;
	private static final double ARC = Art.TAU / ARMS;
	/** Halbachse, bei der die Wolkenkachel beginnt, und ihre Länge. */
	private static final double INNER = 0.05;
	private static final double DEPTH = 3.2;
	private static final double OUTER = INNER * Math.exp((DEPTH - 0.11) * ARC);
	private static final double LOG2 = Math.log(2) / ARC;
	private static final double QA = 1 - SINK * SINK / (FLAT * FLAT);
	private static final double LN2 = Math.log(2);
	private static final double START = Math.log(INNER) / ARC;

	private static final double HORIZON = 1.225;
	/** Einschlag im Wasser. */
	private static final double HIT_X = 0.335;
	private static final double HIT_Y = 1.265;
	/** Laterne des Leuchtturms. */
	private static final double LAMP_X = 0.815;
	private static final double LAMP_Y = 0.962;

	private static final int[] CLOUD = {0x0a0c1c, 0x1a1f3d, 0x363e6c, 0x6a76ab, 0xa9b4dc};
	private static final int[] SKY = {0x0b0d20, 0x171a3a, 0x3a2a55, 0x8a4358, 0xe8884a, 0xffc873};
	private static final int[] SEA = {0x04060f, 0x0a1126, 0x1a2a4c, 0x47608f, 0xa8bce4};

	private static final int TILE = 256;
	private static final double[] BOLT = bolt();

	private final float[] tile = tile();
	private final float[] water = table(SEA);
	private final Relief cloud = new Relief(-0.02, 0, 1.02, DEPTH, StormCape::cloud);
	private final Relief scene = new Relief(0, 0.60, 1, HEIGHT, StormCape::scene);
	private final Relief bolt = new Relief(0, 0.40, 1, 1.35, StormCape::boltGlow);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, StormCape::wingBolt);

	StormCape() {
		super("storm", 48, 70);
	}

	/** 0 Blitz, 1 Seitenäste, 2 Wetterleuchten, 3 Ladung im Auge, 4 Spitze des Vorblitzes, 5–6 Leuchtturmstrahl (Seite, zum Betrachter), 7 Drehung, 8 Schwanken der See. */
	@Override
	protected double[] prepare(double t) {
		double since = Art.fract(t - STRIKE);
		double again = (since - 0.13) / 0.035;
		double burst = Math.exp(-since * 7) + 0.30 * Math.exp(-again * again);
		double charge = Art.smooth(0.45, 1, since);
		double[] p = new double[9];
		p[0] = 0.20 + 0.05 * Math.sin(Art.TAU * 2 * t) + 0.85 * burst;
		p[1] = burst * Art.smooth(0.40, 0.10, since);
		p[2] = Math.exp(-since * 6) + 0.22 * Math.exp(-again * again);
		p[3] = 0.30 + 0.45 * charge + 0.7 * p[2];
		// Vorblitz: kurz vor dem Einschlag läuft Helligkeit den Kanal hinunter
		p[4] = since > 0.90 ? (since - 0.90) / 0.10 : -1;
		p[5] = Math.cos(Art.TAU * (t + 0.12));
		p[6] = Math.sin(Art.TAU * (t + 0.12));
		p[7] = t;
		p[8] = 0.35 * Math.sin(Art.TAU * t);
		return p;
	}

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		if (face == INSIDE) {
			lining(out, x, y, px);
			return;
		}
		if (face == WING) {
			// derselbe Wirbel, weiter weg und ruhiger
			out.set(0x0a0c1c);
			vortex(out, EYE_X + (x - 0.42) * 0.36, EYE_Y + (y - 0.42) * 0.25, px, pre, 0.45);
			strike(out, wing.at(x, y, px), pre, 0.6, 9);
			return;
		}
		double land = 0;
		long s = 0;
		if (y > 0.60) {
			s = scene.at(x, y, px);
			land = Relief.alpha(s);
			out.set(Relief.red(s), Relief.green(s), Relief.blue(s));
			if (land < 1) {
				// Himmel unter der Wolke, blitzt mit auf
				double dx = x - 0.40;
				out.add(0x5a62c8, pre[2] * 0.42 / (1 + 6 * dx * dx) + 0.05 * pre[3]);
			}
		} else {
			out.set(0, 0, 0);
		}
		if (y < 0.95) {
			vortex(out, x, y, px, pre, 1);
		}
		if (y > HORIZON - 0.01 && land < 1) {
			sea(out, x, y, px, pre);
		}
		if (y > 0.42 && y < 1.35) {
			strike(out, bolt.at(x, y, px), pre, 1, (y - 0.42) / (HIT_Y - 0.42));
		}
		if (land > 0) {
			land(out, s, land, x, y, pre);
		}
		lamp(out, x, y, pre);
		if (y > 0.45) {
			rain(out, x, y, t, px, pre);
		}

		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		if (edge < 0.16) {
			out.mul(0.62 + 0.38 * Art.smooth(0, 0.16, edge));
			if (edge < 0.06) {
				double line = Math.max(Art.cover(Math.abs(edge - 0.040) - 0.0042, px), 0.6 * Art.cover(Math.abs(edge - 0.056) - 0.0013, px));
				double shine = 0.55 + 0.45 * Math.sin((x + y) * 5 + 1);
				out.mix(0x7682bd, line * (0.42 + 0.25 * shine));
				out.add(0xc8d2ff, line * (0.18 * shine + 0.30 * pre[2]));
			}
		}
	}

	/** Wolkenwirbel von schräg unten: Ringe um das Auge, die Kachel dreht sich in Polarkoordinaten. */
	private void vortex(Rgb out, double x, double y, double px, double[] pre, double flashing) {
		double dx = x - EYE_X;
		double dy = y - EYE_Y;
		// Halbachse a des Rings durch den Punkt: dx² + ((dy + SINK·a) / FLAT)² = a²
		double f2 = 1 / (FLAT * FLAT);
		double qb = dy * SINK * f2;
		double a = (qb + Math.sqrt(qb * qb + QA * (dy * dy * f2 + dx * dx))) * (1 / QA);
		if (a > OUTER) {
			return;
		}
		double depth = log2(Math.max(a, 1e-4)) * LOG2 - START;
		double ey = (dy + SINK * a) * (1 / FLAT);
		double around = angle(ey, dx) * (1 / ARC) + pre[7];
		around -= Math.floor(around);
		long v = cloud.soft(around, Math.max(0.01, depth), px * 2);
		double alpha = Relief.alpha(v);
		if (alpha <= 0) {
			return;
		}
		// im Auge laufen die Arme zusammen: dort nur noch Licht
		double in = Relief.ny(v);
		double turn = Relief.nx(v);
		double middle = 0;
		if (a < 0.14) {
			middle = Art.smooth(0.14, 0.06, a);
			in *= 1 - middle;
			turn *= 1 - middle;
		}
		double nz = Math.sqrt(Math.max(0.04, 1 - in * in - turn * turn));
		// Licht aus dem Auge trifft die nach innen geneigten Flächen
		double close = 1 / (1 + 9 * a * a);
		double eye = Math.max(0, -in * 0.85 + nz * 0.35) * close * pre[3] * 2.1;
		double flash = Math.max(0, -in * 0.55 + nz * 0.55) * pre[2] * flashing * (0.42 + 0.35 * close);
		double cool = 0.30 + 0.34 * Math.max(0, turn * 0.5 + in * 0.4 + nz * 0.5);
		// Abendlicht vom Horizont streift den hinteren, unteren Rand
		double warm = 0;
		if (a > 0.35 && ey > 0.15 * a) {
			warm = Art.smooth(0.15, 0.95, ey / a) * Art.smooth(0.35, 0.95, a) * Math.max(0, in * 0.8 + nz * 0.25);
		}
		double r = Relief.red(v);
		double g = Relief.green(v);
		double b = Relief.blue(v);
		if (middle > 0) {
			r += (0.24 - r) * middle;
			g += (0.24 - g) * middle;
			b += (0.50 - b) * middle;
		}
		double cr = r * (cool + 1.10 * eye + 1.9 * flash + 1.9 * warm);
		double cg = g * (cool + 1.05 * eye + 2.0 * flash + 0.95 * warm);
		double cb = b * (cool + 1.55 * eye + 2.2 * flash + 0.55 * warm);
		out.set(Art.mix(out.r, soft(cr), alpha), Art.mix(out.g, soft(cg), alpha), Art.mix(out.b, soft(cb), alpha));
		if (a < 0.22) {
			out.add(0xc4c0ff, Math.exp(-a * a / 0.0060) * (0.25 + 0.75 * pre[3]));
		}
	}

	/** Zweierlogarithmus, auf etwa ein Tausendstel genau, stetig. */
	private static double log2(double v) {
		long bits = Double.doubleToRawLongBits(v);
		double m = Double.longBitsToDouble(bits & 0x000FFFFFFFFFFFFFL | 0x3FF0000000000000L) - 1;
		return (bits >> 52) - 1023 + m * (1.4248 + m * (-0.6700 + m * (0.3273 - 0.0821 * m)));
	}

	/** Wie {@code Math.atan2}, auf etwa ein Zehntausendstel genau. */
	private static double angle(double y, double x) {
		double ax = Math.abs(x);
		double ay = Math.abs(y);
		double q = Math.min(ax, ay) / (Math.max(ax, ay) + 1e-12);
		double q2 = q * q;
		double v = q * (0.99997726 + q2 * (-0.33262347 + q2 * (0.19354346 + q2 * (-0.11643287 + q2 * (0.05265332 - 0.01172120 * q2)))));
		v = ay > ax ? Math.PI / 2 - v : v;
		v = x < 0 ? Math.PI - v : v;
		return y < 0 ? -v : v;
	}

	/** Helles sanft begrenzen, damit im Auge noch Zeichnung bleibt. */
	private static double soft(double v) {
		return v < 0.55 ? v : 1 - 0.45 * 0.45 / (v - 0.10);
	}

	/** Blitz aus dem Relief: Rot Kern, Glanz Äste, Grün enger und Blau weiter Schein; {@code along} = Stelle am Kanal 0..1. */
	private static void strike(Rgb out, long v, double[] pre, double strength, double along) {
		double wide = Relief.blue(v);
		if (wide <= 0) {
			return;
		}
		double tight = Relief.green(v);
		double core = Relief.red(v);
		double twig = Relief.gloss(v);
		double power = pre[0];
		if (pre[4] >= 0) {
			double tip = along - pre[4] * 1.2;
			power += 0.60 * Art.smooth(0.05, -0.05, tip) * Math.exp(Math.min(0, tip) * 4);
		}
		power *= strength;
		out.add(0x5a4dff, wide * (0.10 + 0.75 * power) * 0.8);
		out.add(0x9c93ff, tight * power * 1.0);
		double side = twig * pre[1] * strength;
		if (side > 0) {
			out.add(0xb9b8ff, side);
		}
		if (core <= 0) {
			return;
		}
		// in Ruhe nur ein feiner heller Faden in violetter Glut, beim Einschlag ist der ganze Kanal weiß
		double hot = Art.clamp01(power * 1.35 - 0.35);
		double thread = Art.smooth(0.88 - 0.85 * hot, 1.0 - 0.5 * hot, core);
		out.add(0x6a45e8, Art.smooth(0, 0.5, core) * Art.clamp01(0.25 + 1.6 * power) * (1 - hot) * 0.8);
		out.mix(0xe6e0ff, thread * Art.clamp01(0.45 + 1.8 * power));
		out.mix(0xffffff, thread * hot);
	}

	private void sea(Rgb out, double x, double y, double px, double[] pre) {
		double cover = Art.cover(HORIZON - y, px);
		if (cover <= 0) {
			return;
		}
		double r = out.r;
		double g = out.g;
		double b = out.b;
		double down = Math.max(0, y - HORIZON);
		double near = down + 0.045;
		double wx = (x - 0.5) / near + pre[8];
		double z = log2(near) * LN2;
		double t = pre[7];
		// vier Wellenzüge rollen verschieden schnell nach vorn, je Schleife ganze Kachelbreiten
		double n1 = noise(wx * 0.10 + 0.2, z * 1.3 - t);
		double n2 = noise(wx * 0.20 + 0.08 * n1, z * 2.2 - t + 0.4);
		double n3 = noise(wx * 0.42 + 0.10 * n2, z * 4.2 + 0.10 * n1 - 2 * t);
		double n4 = noise(wx * 0.95 + 0.3, z * 8 + 0.35 * n2 - 3 * t);
		double wave = 0.34 * n1 + 0.30 * n2 + 0.22 * n3 + 0.14 * n4;
		double crest = Art.smooth(0.50, 0.66, wave);
		// feine Schaumlinien auf den Kämmen
		double lace = Art.smooth(0.07, 0.0, Math.abs(n4 - 0.52)) * Art.smooth(0.50, 0.62, 0.5 * n2 + 0.5 * n3) * Art.smooth(0.02, 0.12, down);
		double far = 1 / (1 + 5.5 * down);
		far *= far;
		int tone = (int) (Art.clamp01(0.06 + 0.62 * wave * (0.7 + 0.3 * far) + 0.26 * crest) * 255) * 3;
		out.set(water[tone], water[tone + 1], water[tone + 2]);
		if (lace > 0) {
			out.add(0x8fa6e0, lace * (0.32 + 0.6 * pre[2]));
		}
		out.add(0xff9a55, far * (0.10 + 0.65 * crest) / (1 + 8 * (x - 0.30) * (x - 0.30)));
		// Spiegelung des Blitzes: zerrissene Säule unter dem Einschlag
		double sx = x - HIT_X - 0.05 * (n2 - 0.5);
		double wide = 0.035 + 0.30 * down;
		if (sx * sx < 5 * wide * wide) {
			double glint = Math.exp(-sx * sx / (wide * wide));
			double broken = Art.smooth(0.42, 0.62, 0.40 * n2 + 0.38 * n3 + 0.22 * n4);
			out.add(0x9a94ff, glint * (0.12 + 0.88 * broken) * (0.20 + 0.95 * Math.min(1.1, pre[0])) * (1 - 0.5 * down));
		}
		// Schatten des Felsens auf dem Wasser
		if (x > 0.46) {
			out.mul(1 - 0.55 * Art.smooth(0.50, 0.66, x + 0.04 * (n3 - 0.5)) * Art.smooth(0.18, 0.0, y - 1.41));
		}
		out.add(0x7f8ce0, pre[2] * (0.10 + 0.55 * crest) * 0.6);
		out.set(Art.mix(r, out.r, cover), Art.mix(g, out.g, cover), Art.mix(b, out.b, cover));
	}

	/** Fels und Leuchtturm: vom Blitz links beleuchtet. */
	private static void land(Rgb out, long v, double alpha, double x, double y, double[] pre) {
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		double nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny));
		double left = Math.max(0, -nx * 0.85 - ny * 0.25 + nz * 0.35);
		double lit = left * (0.35 * pre[0] + 1.15 * pre[2]);
		double warm = Math.max(0, -nx * 0.6 + ny * 0.1 + nz * 0.12) * 0.75;
		double k = 0.26 + 0.18 * nz;
		double glow = Relief.extra(v) * (0.75 + 0.45 * Math.max(0, pre[6]));
		double r = Relief.red(v) * (k + warm + 1.25 * lit) + glow;
		double g = Relief.green(v) * (k + 0.55 * warm + 1.3 * lit) + glow * 0.72;
		double b = Relief.blue(v) * (k * 1.25 + 0.35 * warm + 1.6 * lit) + glow * 0.32;
		out.set(Art.mix(out.r, r, alpha), Art.mix(out.g, g, alpha), Art.mix(out.b, b, alpha));
	}

	/** Lichtstrahl des Leuchtturms: dreht sich, zeigt also mal nach links, mal her, mal nach rechts. */
	private static void lamp(Rgb out, double x, double y, double[] pre) {
		double dx = x - LAMP_X;
		double dy = y - LAMP_Y;
		if (dy > 0.36 || dy < -0.36) {
			return;
		}
		double q = dx * dx + dy * dy;
		out.add(0xffd890, (0.55 + 0.6 * Math.max(0, pre[6])) * 0.0011 / (q + 0.0011));
		double side = dx * pre[5];
		if (side <= 0) {
			return;
		}
		double reach = Math.abs(dx);
		double width = 0.007 + 0.085 * reach;
		double off = (dy - 0.05 * reach) / width;
		if (off * off > 4) {
			return;
		}
		double beam = Math.exp(-off * off * 1.4) * Math.abs(pre[5]) * Math.exp(-reach * 2.2) * Art.smooth(0, 0.02, reach);
		out.add(0xffe2a8, beam * 0.42);
	}

	/** Regen: feine schräge Striche in zwei Tiefen. */
	private static void rain(Rgb out, double x, double y, double t, double px, double[] pre) {
		for (int layer = 0; layer < 2; layer++) {
			double columns = layer == 0 ? 74 : 41;
			double rx = (x + y * 0.13) * columns;
			int column = (int) Math.floor(rx);
			double pick = Art.rnd(column, layer, 17);
			if (pick > 0.55) {
				continue;
			}
			double along = Art.fract(y * (layer == 0 ? 1.7 : 1.15) - t * (layer == 0 ? 2 : 3) + pick * 37);
			if (along > 0.16) {
				continue;
			}
			double across = Math.abs(rx - column - 0.5) / columns - (layer == 0 ? 0.0005 : 0.0009);
			double streak = Art.cover(across, px) * along / 0.16 * Art.smooth(0.16, 0.155, along);
			out.add(0xaebcf0, streak * (layer == 0 ? 0.14 : 0.24) * (0.8 + 1.2 * pre[2]) * Art.smooth(0.45, 0.8, y));
		}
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

	/** Farbverlauf in 256 Stufen. */
	private static float[] table(int[] stops) {
		float[] out = new float[256 * 3];
		Rgb c = new Rgb();
		for (int i = 0; i < 256; i++) {
			c.ramp(stops, i / 255.0);
			out[i * 3] = (float) c.r;
			out[i * 3 + 1] = (float) c.g;
			out[i * 3 + 2] = (float) c.b;
		}
		return out;
	}

	private static float[] tile() {
		float[] out = new float[TILE * TILE];
		for (int y = 0; y < TILE; y++) {
			for (int x = 0; x < TILE; x++) {
				double sum = 0;
				double amp = 0.55;
				int cells = 6;
				for (int i = 0; i < 4; i++) {
					sum += amp * Art.noise(x * cells / (double) TILE, y * cells / (double) TILE, cells, cells, 190 + i);
					amp *= 0.5;
					cells *= 2;
				}
				out[y * TILE + x] = (float) Art.clamp01((sum / 1.03 - 0.5) * 1.5 + 0.5);
			}
		}
		return out;
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Wolkenkachel: x rundum (wiederholt sich nach 1), y nach außen; gerollte Bänke, die sich nach innen winden. */
	private static void cloud(Relief.Brush b, double x, double y, double px) {
		double warp = Art.fbmWrapX(x * 3, y * 3, 3, 4, 31);
		double wide = Art.fbmWrapX(x * 2, y * 1.3 + 7, 2, 3, 37);
		double phase = y * 2.1 + x + 0.9 * (wide - 0.5) + 0.20 * (warp - 0.5);
		double f = phase - Math.floor(phase);
		double puff = billow(x + 0.05 * warp, y + 0.12 * warp);
		// Bank: steigt nach außen an, bricht dann ab – dort liegt die nächste tiefer
		double roll = Math.sqrt(Math.max(0, 1 - Math.pow(1 - f, 3))) * Art.smooth(1, 0.80, f);
		double gap = Art.smooth(-0.06, 0.42, f) * Art.smooth(1.03, 0.90, f);
		b.color.ramp(CLOUD, 0.16 + 0.40 * roll + 0.28 * puff + 0.36 * (warp - 0.5));
		b.color.mul(0.42 + 0.58 * gap);
		b.h = 0.052 * roll + 0.046 * puff;
		// ausgefranster Außenrand
		double rim = DEPTH - 0.30 - y + 0.42 * (puff - 0.5) + 0.35 * (wide - 0.5);
		b.alpha = Art.smooth(0, 0.035, rim);
	}

	/** Blumenkohl-Rauschen: runde Buckel mit scharfen Tälern. */
	private static double billow(double x, double y) {
		double sum = 0;
		double amp = 0.5;
		double total = 0;
		int cells = 4;
		for (int i = 0; i < 5; i++) {
			double v = 2 * Art.noise(x * cells + 0.37 * i, y * cells, cells, 0, 41 + i) - 1;
			// Täler leicht gerundet, sonst wirkt die Wolke wie Marmor
			sum += amp * (Math.sqrt(v * v + 0.03) - 0.15);
			total += amp;
			amp *= 0.36;
			cells *= 2;
		}
		return Art.clamp01(sum / total * 1.7);
	}

	/** Himmel bis zum Horizont, davor Fels und Leuchtturm (Deckung 1). */
	private static void scene(Relief.Brush b, double x, double y, double px) {
		double up = (y - 0.60) / (HORIZON - 0.60);
		double glow = Math.exp(-(x - 0.30) * (x - 0.30) * 3.2);
		b.color.ramp(SKY, Art.clamp01(0.10 + 0.95 * Math.pow(Art.clamp01(up), 3.2) * (0.35 + 0.65 * glow)));
		// Regenschleier und Wolkenfetzen
		double veil = Art.fbm(x * 9 + y * 1.2, y * 0.9, 4, 51);
		b.color.mul(0.70 + 0.60 * veil);
		double streaks = Art.fbm(x * 3 + 5, y * 26, 3, 52);
		b.color.mix(0x2a1f42, 0.60 * Art.smooth(0.52, 0.66, streaks) * Art.smooth(0.55, 0.85, up) * Art.smooth(1.0, 0.94, up));
		b.alpha = 0;

		double top = rock(x);
		double water = 1.418 + 0.007 * Math.sin(x * 23) + 0.012 * (Art.noise(x * 14, 3, 57) - 0.5);
		double fine = Art.fbm(x * 34, y * 34, 3, 54);
		double ground = Math.max(top - y + 0.014 * (Art.fbm(x * 26, y * 26, 3, 53) - 0.5), y - water);
		double on = Art.cover(ground, px);
		if (on > 0 && x > 0.5) {
			// Fels: kantige Blöcke, jeder mit eigener Neigung, dunkle Klüfte
			block(b, on, x, y, fine);
			b.color.mix(0x55714e, on * 0.70 * Art.smooth(0.026, 0.006, y - top - 0.022 * fine));
			b.color.mul(1 - on * 0.6 * Art.smooth(0.05, 0, water - y));
			b.alpha = on;
			// Gischt an der Wasserlinie
			double foam = Art.smooth(0.026, 0.0, Math.abs(water - y - 0.006) - 0.014 * Art.fbm(x * 40, y * 40, 3, 58));
			b.color.mix(0xb9c6ea, on * foam * 0.75);
		}
		tower(b, x, y, px);
	}

	private static void block(Relief.Brush b, double on, double x, double y, double fine) {
		double gx = (x + 0.25 * y) * 30 + 0.9 * fine;
		double gy = (y - 0.12 * x) * 23 + 0.9 * fine;
		int ix = (int) Math.floor(gx);
		int iy = (int) Math.floor(gy);
		double d1 = 9;
		double d2 = 9;
		int cx = 0;
		int cy = 0;
		for (int oy = -1; oy <= 1; oy++) {
			for (int ox = -1; ox <= 1; ox++) {
				double fx = ix + ox + 0.15 + 0.7 * Art.rnd(ix + ox, iy + oy, 61) - gx;
				double fy = iy + oy + 0.15 + 0.7 * Art.rnd(ix + ox, iy + oy, 62) - gy;
				double d = fx * fx + fy * fy;
				if (d < d1) {
					d2 = d1;
					d1 = d;
					cx = ix + ox;
					cy = iy + oy;
				} else if (d < d2) {
					d2 = d;
				}
			}
		}
		double crack = Math.sqrt(d2) - Math.sqrt(d1);
		b.color.mix(0x474a66, on);
		b.color.mul(1 - on * (0.38 * Art.rnd(cx, cy, 63) + 0.60 * Art.smooth(0.10, 0.0, crack)));
		b.surface(on, 0, 1.1 * (Art.rnd(cx, cy, 64) - 0.5), 1.1 * (Art.rnd(cx, cy, 65) - 0.62), 0.007 * fine + 0.003 * Art.smooth(0, 0.12, crack));
	}

	private static double rock(double x) {
		return 1.47 - 0.255 * Art.smooth(0.56, 0.74, x) + 0.03 * Art.smooth(0.90, 1.0, x) - 0.02 * Math.sin(x * 31) * Art.smooth(0.74, 0.6, x);
	}

	private static void tower(Relief.Brush b, double x, double y, double px) {
		double dx = x - LAMP_X;
		if (Math.abs(dx) > 0.12 || y < 0.88) {
			return;
		}
		double f = (y - 1.0) / 0.235;
		double half = 0.0235 + 0.014 * f * f + 0.004 * f;
		if (f >= 0 && f <= 1.02) {
			double on = Art.cover(Math.abs(dx) - half, px);
			double w = Math.max(-1, Math.min(1, dx / half));
			// breite rote Binden, dazwischen gekalkter Stein
			double band = Art.fract(f * 2.5 + 0.02 * w * w);
			double red = Art.cover((Math.abs(band - 0.5) - 0.25) * 0.094, px);
			double joint = Art.fract(f * 22);
			paint(b, on, 0xe9e6e2, 0);
			b.color.mix(0xb3262e, on * red);
			b.color.mul(1 - on * 0.16 * Art.smooth(0.18, 0.0, joint));
			b.surface(on, 0, w * 0.92, 0, 0);
			// Fenster und Tür
			window(b, dx + 0.004, y - 1.075, 0.0042, 0.0090, px);
			window(b, dx - 0.005, y - 1.150, 0.0045, 0.0095, px);
			window(b, dx, y - 1.222, 0.0075, 0.0150, px);
		}
		// Galerie, Geländer, Laterne, Kuppel
		double deck = Math.max(Math.abs(dx) - 0.037, Math.abs(y - 0.996) - 0.0045);
		paint(b, Art.cover(deck, px), 0x4a4c66, 0);
		double corbel = Math.max(Math.abs(dx) - 0.037 + (y - 1.0) * 0.9, Math.abs(y - 1.007) - 0.007);
		paint(b, Art.cover(corbel, px), 0x34364e, 0);
		if (y > 0.972 && y < 0.993 && Math.abs(dx) < 0.036) {
			double post = Math.abs(Art.fract(dx * 110 + 0.5) - 0.5) / 110 - 0.0007;
			double rail = Math.abs(y - 0.974) - 0.0011;
			paint(b, Art.cover(Math.min(post, rail), px) * 0.9, 0x23253a, 0);
		}
		double glass = Math.max(Math.abs(dx) - 0.0175, Math.abs(y - 0.968) - 0.0235);
		double on = Art.cover(glass, px);
		if (on > 0) {
			double bar = Math.min(Math.abs(Math.abs(dx) - 0.0065), Math.abs(y - 0.968)) - 0.0008;
			paint(b, on, 0xffd98a, 0);
			b.extra = on * (0.65 + 0.35 * Art.smooth(0.020, 0.0, Math.hypot(dx, y - LAMP_Y)));
			double frame = on * Art.cover(bar, px);
			b.color.mix(0x23253a, frame);
			b.extra *= 1 - 0.85 * frame;
		}
		double cap = (y - 0.944) / 0.030;
		if (cap <= 0.02 && cap >= -1.05) {
			double dome = Math.abs(dx) - 0.0245 * Math.sqrt(Math.max(0, 1 - cap * cap));
			double roof = Art.cover(Math.max(dome, y - 0.945), px);
			paint(b, roof, 0xa3222c, 0);
			b.surface(roof, 0.6, Math.max(-0.9, Math.min(0.9, dx / 0.027)), 0.6 * cap, 0);
		}
		paint(b, Art.cover(Math.max(Math.abs(dx) - 0.0014, Math.abs(y - 0.903) - 0.013), px), 0x8d90ad, 0);
	}

	private static void window(Relief.Brush b, double dx, double dy, double w, double h, double px) {
		double arch = dy < -h + w ? Math.hypot(dx, dy + h - w) - w : Math.max(Math.abs(dx) - w, dy - h);
		paint(b, Art.cover(arch - 0.0018, px), 0x3a3c55, 0);
		paint(b, Art.cover(arch, px), 0xffc060, 0.55);
	}

	private static void paint(Relief.Brush b, double a, int hex, double glow) {
		if (a <= 0) {
			return;
		}
		b.color.mix(hex, a);
		b.surface(a, 0, 0, 0, 0);
		b.extra = Art.mix(b.extra, glow, a);
		b.alpha += (1 - b.alpha) * a;
	}

	private static void boltGlow(Relief.Brush b, double x, double y, double px) {
		bolt(b, x, y, px, 1);
	}

	private static void wingBolt(Relief.Brush b, double x, double y, double px) {
		bolt(b, 0.498 + (x - 0.42) * 0.80, 0.43 + (y - 0.42) * 0.76, px * 0.8, 0.8);
	}

	private static void bolt(Relief.Brush b, double x, double y, double px, double size) {
		double core = 0;
		double twig = 0;
		double tight = 0;
		double wide = 0;
		for (int o = 0; o < BOLT.length; o += 7) {
			double ax = BOLT[o];
			double ay = BOLT[o + 1];
			double dx = BOLT[o + 2] - ax;
			double dy = BOLT[o + 3] - ay;
			double h = Art.clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
			double ex = x - ax - dx * h;
			double ey = y - ay - dy * h;
			double d = Math.sqrt(ex * ex + ey * ey);
			double r = Art.mix(BOLT[o + 4], BOLT[o + 5], h) * size;
			double c = Art.cover(d - r, px);
			if (BOLT[o + 6] > 0) {
				core = Math.max(core, c * (0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - d * d / (r * r)))));
				tight = Math.max(tight, Math.exp(-Math.max(0, d - r) / 0.013));
				wide = Math.max(wide, Math.exp(-d / 0.085));
			} else {
				twig = Math.max(twig, Math.max(c, 0.40 * Math.exp(-Math.max(0, d - r) / 0.010)));
			}
		}
		double fade = Art.smooth(0.425, 0.500, y);
		b.color.set(core * fade, tight * fade * 0.85, Math.max(0, wide - 0.03) * fade);
		b.gloss = twig * fade;
	}

	/** Blitz als Strecken: x, y, x, y, Dicke am Anfang und Ende, 1 = Hauptkanal, 0 = Seitenast. */
	private static double[] bolt() {
		double[] main = {
			0.498, 0.425, 0.474, 0.468, 0.545, 0.530, 0.480, 0.640, 0.565, 0.715, 0.455, 0.835,
			0.500, 0.905, 0.385, 1.010, 0.430, 1.075, 0.345, 1.170, HIT_X, HIT_Y};
		double[] out = new double[7 * 400];
		int n = jag(out, 0, main, 0.0145, 0.0075, true, 3);
		n = jag(out, n, new double[] {0.545, 0.530, 0.640, 0.590, 0.665, 0.680, 0.760, 0.735, 0.790, 0.810}, 0.0060, 0.0012, false, 11);
		n = jag(out, n, new double[] {0.665, 0.680, 0.650, 0.760, 0.700, 0.820}, 0.0036, 0.0008, false, 12);
		n = jag(out, n, new double[] {0.480, 0.640, 0.370, 0.690, 0.330, 0.775, 0.230, 0.815, 0.185, 0.920}, 0.0062, 0.0012, false, 13);
		n = jag(out, n, new double[] {0.330, 0.775, 0.310, 0.850, 0.250, 0.900}, 0.0036, 0.0008, false, 14);
		n = jag(out, n, new double[] {0.500, 0.905, 0.590, 0.960, 0.600, 1.040, 0.665, 1.090}, 0.0052, 0.0010, false, 15);
		n = jag(out, n, new double[] {0.385, 1.010, 0.290, 1.050, 0.255, 1.120, 0.190, 1.150}, 0.0046, 0.0010, false, 16);
		return java.util.Arrays.copyOf(out, n);
	}

	/** Strecken zwischen den Knicken noch einmal unregelmäßig brechen. */
	private static int jag(double[] out, int n, double[] p, double from, double to, boolean main, int seed) {
		int parts = 4;
		int total = (p.length / 2 - 1) * parts;
		double px = p[0];
		double py = p[1];
		for (int i = 1; i <= total; i++) {
			int k = (i - 1) / parts;
			double f = (i - k * parts) / (double) parts;
			double dx = p[k * 2 + 2] - p[k * 2];
			double dy = p[k * 2 + 3] - p[k * 2 + 1];
			double off = i % parts == 0 ? 0 : (Art.rnd(i, 0, seed) - 0.5) * 0.24;
			double x = p[k * 2] + dx * f - dy * off;
			double y = p[k * 2 + 1] + dy * f + dx * off;
			double a = (i - 1) / (double) total;
			double b = i / (double) total;
			out[n] = px;
			out[n + 1] = py;
			out[n + 2] = x;
			out[n + 3] = y;
			out[n + 4] = Art.mix(from, to, a);
			out[n + 5] = Art.mix(from, to, b);
			out[n + 6] = main ? 1 : 0;
			n += 7;
			px = x;
			py = y;
		}
		return n;
	}

	private static void lining(Rgb out, double x, double y, double px) {
		// Futter: Zickzackbahnen wie ferne Blitze
		out.set(0x3a4384).mix(0x10132c, y / HEIGHT);
		double zig = Math.abs(Art.fract(x * 5) - 0.5) * 0.17;
		double v = (y + zig) / 0.16;
		double d = Math.abs(v - Math.floor(v) - 0.5) * 0.16 * 0.76;
		out.mul(0.88 + 0.24 * (v - Math.floor(v)));
		out.mix(0x9aa6f0, Art.cover(d - 0.0024, px) * 0.8);
		out.mix(0x6a74c4, Art.cover(Math.abs(d - 0.012) - 0.0009, px) * 0.6);
	}
}
