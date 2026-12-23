package dev.salamiclient.capes.art;

/**
 * Prisma: ein großer geschliffener Kristall schwebt über einer Druse und dreht sich um eine Fläche
 * weiter. Ein weißer Lichtstrahl trifft ihn und tritt als Fächer aus Spektralfarben wieder aus;
 * dahinter schimmert eine holografische Folie mit Guillochen.
 *
 * <p>Der Kristall ist echt gerechnet: Ebenen im Raum, je Farbkanal ein eigener Brechungsweg.
 */
final class PrismCape extends CapeDesign {
	/** Umlaufende Regenbogenfarben der Folie. */
	private static final int[] HOLO = {0x3fe6ff, 0x4c86ff, 0x9a5cff, 0xff5cd0, 0xff9f7a, 0xf6e27a, 0x66f2b4, 0x3fe6ff};
	/** Spektrum des Fächers von Rot nach Violett. */
	private static final int[] SPECTRUM = {0xff2a3c, 0xff7a1e, 0xffd83a, 0x4dea6a, 0x26d9f0, 0x3d6cff, 0x9440ff};

	/** Schliff: je Lage Neigung (Grad, positiv = oben), Versatz (Anteil einer Fläche), Abstand zur Mitte. */
	private static final int FOLD = 6;
	private static final double[] CUT = {
		15, 0.0, 0.2540,
		33, 0.5, 0.2850,
		-13, 0.0, 0.2540,
		-25, 0.5, 0.2620,
	};
	private static final int PLANES = CUT.length / 3 * FOLD;
	/** Werte je Ebene: Normale, Abstand, Tiefe als z = a·x + b·y + c, drei Brechungsrichtungen, Spiegelung (u, v, Stärke). */
	private static final int STRIDE = 19;
	private static final double[] IOR = {1.52, 1.60, 1.69};
	private static final double CX = 0.5;
	private static final double CY = 0.665;
	/** So weit reicht der Kristall höchstens von seiner Mitte. */
	private static final double REACH_X = 0.34;
	private static final double REACH_Y = 0.66;

	/** Aufbau von {@link #prepare}. */
	private static final int HULL = PLANES * STRIDE;
	private static final int MAX_HULL = 24;
	private static final int INFO = HULL + MAX_HULL * 3;
	private static final int GLINTS = INFO + 8;
	private static final int GLINT_COUNT = 7;
	private static final int RAYS = GLINTS + GLINT_COUNT * 3;
	private static final int RAY_STEPS = 2048;

	private static final int DUST = RAYS + RAY_STEPS * 3;
	private static final int DUST_COUNT = 16;
	/** Raster über die Außenseite: welche Sterne und Stäubchen (Bits) eine Zelle berühren. */
	private static final int BINS = DUST + DUST_COUNT * 3;
	private static final int BIN_W = 12;
	private static final int BIN_H = 20;
	/**
	 * Raster über den Kristall, vier Werte je Zelle: vorderste Fläche ({@code + 0,5} = Kante in der Nähe)
	 * und je Farbkanal der Lichtweg, sofern sie in der ganzen Zelle dieselben sind, sonst −1. Ist nur die
	 * erste Wand überall dieselbe, steht beim Farbkanal {@code −2 − Wand}.
	 * Bereiche mit gleichem Weg sind konvex, vier gleiche Ecken genügen also als Beweis.
	 */
	private static final int CELLS = BINS + BIN_W * BIN_H;
	private static final double GRID = 160;
	private static final int GRID_W = (int) (2 * REACH_X * GRID) + 1;
	private static final int GRID_H = (int) (2 * REACH_Y * GRID) + 1;
	/** Ein Lichtweg: Stelle im Raum (u, v) und Helligkeit, jeweils linear in x und y. */
	private static final int PATHS = CELLS + GRID_W * GRID_H * 4;
	private static final int PATH = 9;

	private static final int ENV = 96;
	private static final double[] ROOM = room();
	private static final double[] RAINBOW = rainbow();

	/** Ecken des Kristalls in Ruhelage. */
	private final double[] corners = corners();
	private final Relief foil = new Relief(0, 0, 1, HEIGHT, PrismCape::foil);
	private final Relief wing = new Relief(-0.2, 0, 1, HEIGHT, PrismCape::wing);
	private final Relief druse = new Relief(0, 0.95, 1, HEIGHT, PrismCape::druse);

	PrismCape() {
		super("prism", 48, 83);
	}

	// ------------------------------------------------------------------ je Bild

	/** Das zuletzt gerechnete Bild; die Vorschau fragt für jede Zeile erneut. */
	private volatile Frame last;

	private record Frame(double t, double[] pre) {}

	@Override
	protected double[] prepare(double t) {
		Frame f = last;
		if (f == null || f.t != t) {
			f = new Frame(t, compute(t));
			last = f;
		}
		return f.pre;
	}

	private double[] compute(double t) {
		double[] p = new double[PATHS];
		double s = Math.sin(Art.TAU * t);
		double c = Math.cos(Art.TAU * t);
		double turn = Art.TAU * t / FOLD;
		double tip = 0.20 + 0.03 * c;
		double lean = 0.15 + 0.025 * s;
		double cy = CY + 0.012 * s;
		double[] m = matrix(turn, tip, lean);
		int o = 0;
		for (int layer = 0; layer < CUT.length; layer += 3) {
			for (int i = 0; i < FOLD; i++) {
				plane(m, layer, i, p, o);
				double nx = p[o];
				double ny = p[o + 1];
				double nz = p[o + 2];
				// abgewandte Flächen liegen weit weg, damit sie nie die vorderste sind
				boolean seen = nz > 1e-6;
				p[o + 4] = seen ? -nx / nz : 0;
				p[o + 5] = seen ? -ny / nz : 0;
				p[o + 6] = seen ? p[o + 3] / nz : 99;
				for (int k = 0; k < 3; k++) {
					// Blick gerade von vorn, gebrochen an dieser Fläche
					double eta = 1 / IOR[k];
					double q = eta * nz - Math.sqrt(Math.max(0, 1 - eta * eta * (1 - nz * nz)));
					p[o + 7 + k * 3] = q * nx;
					p[o + 8 + k * 3] = q * ny;
					p[o + 9 + k * 3] = q * nz - eta;
				}
				p[o + 16] = 2 * nz * nx;
				p[o + 17] = 2 * nz * ny;
				p[o + 18] = 0.05 + 0.95 * Math.pow(1 - Math.max(0, nz), 4);
				o += STRIDE;
			}
		}
		int n = corners.length / 3;
		double[] flat = new double[n * 2];
		for (int i = 0; i < n; i++) {
			double x = corners[i * 3];
			double y = corners[i * 3 + 1];
			double z = corners[i * 3 + 2];
			flat[i * 2] = m[0] * x + m[1] * y + m[2] * z;
			flat[i * 2 + 1] = m[3] * x + m[4] * y + m[5] * z;
		}
		p[INFO] = hull(flat, p);
		p[INFO + 1] = cy;
		p[INFO + 2] = t;
		// Glanzstreifen über Folie und Druse, Anfang und Ende liegen außerhalb
		p[INFO + 3] = -0.5 + 3.0 * t;
		p[INFO + 4] = Art.smooth(0, 0.12, t) * Art.smooth(1, 0.88, t);
		glints(p, flat, cy, t);
		rays(p, t);
		// Staub treibt vom Kristall weg durch die Fächer
		for (int i = 0; i < DUST_COUNT; i++) {
			double way01 = Art.fract(Art.rnd(i, 1, 9) + t * (1 + (i & 1)));
			double an = (i % 4 == 0 ? 2.42 : 1.02) + 0.55 * (Art.rnd(i, 2, 9) - 0.5);
			double far = 0.22 + 0.85 * way01;
			p[DUST + i * 3] = CX + far * Math.cos(an);
			p[DUST + i * 3 + 1] = CY + far * Math.sin(an);
			p[DUST + i * 3 + 2] = Math.sin(Math.PI * way01) * (0.55 + 0.45 * Math.sin(Art.TAU * (2 * t + Art.rnd(i, 3, 9))));
		}
		for (int i = 0; i < GLINT_COUNT + DUST_COUNT; i++) {
			int q = GLINTS + i * 3;
			double reach = 0.12;
			if (i >= GLINT_COUNT) {
				q = DUST + (i - GLINT_COUNT) * 3;
				reach = 0.02;
			}
			for (int by = Math.max(0, (int) ((p[q + 1] - reach) * BIN_W)); by <= Math.min(BIN_H - 1, (int) ((p[q + 1] + reach) * BIN_W)); by++) {
				for (int bx = Math.max(0, (int) ((p[q] - reach) * BIN_W)); bx <= Math.min(BIN_W - 1, (int) ((p[q] + reach) * BIN_W)); bx++) {
					p[BINS + by * BIN_W + bx] += 1 << i;
				}
			}
		}
		return paths(p);
	}

	/** Füllt das Raster über dem Kristall und hängt die gefundenen Lichtwege an. */
	private static double[] paths(double[] p) {
		int row = (GRID_W + 1) * 7;
		int[] id = new int[row * (GRID_H + 1)];
		for (int j = 0; j <= GRID_H; j++) {
			for (int i = 0; i <= GRID_W; i++) {
				corner(p, i / GRID - REACH_X, j / GRID - REACH_Y, id, j * row + i * 7);
			}
		}
		java.util.HashMap<Integer, Integer> known = new java.util.HashMap<>();
		double[] out = java.util.Arrays.copyOf(p, PATHS + 1000 * PATH);
		int used = PATHS;
		for (int j = 0; j < GRID_H; j++) {
			for (int i = 0; i < GRID_W; i++) {
				int cell = CELLS + (j * GRID_W + i) * 4;
				for (int k = 0; k < 4; k++) {
					int o = j * row + i * 7 + k;
					int a = id[o];
					out[cell + k] = -1;
					if (k == 0) {
						// unterstes Bit: Kante in der Nähe
						if (a >= 0 && same(a, id[o + 7]) && same(a, id[o + row]) && same(a, id[o + row + 7])) {
							out[cell] = (a >> 1) + 0.5 * ((a | id[o + 7] | id[o + row] | id[o + row + 7]) & 1);
						}
					} else if (all(id, o, row)) {
						Integer at = known.get(a);
						if (at == null) {
							if (used + PATH > out.length) {
								out = java.util.Arrays.copyOf(out, out.length * 2);
							}
							at = used;
							known.put(a, at);
							linear(p, a, i / GRID - REACH_X, j / GRID - REACH_Y, out, at);
							used += PATH;
						}
						out[cell + k] = at;
					} else if (all(id, o + 3, row)) {
						out[cell + k] = -2 - (id[o + 3] & 0xFFFF);
					}
				}
			}
		}
		return out;
	}

	private static boolean all(int[] id, int o, int row) {
		int a = id[o];
		return a >= 0 && a == id[o + 7] && a == id[o + row] && a == id[o + row + 7];
	}

	private static boolean same(int a, int b) {
		return b >= 0 && a >> 1 == b >> 1;
	}

	/** Rasterpunkt: vorderste Fläche und Kennung der drei Lichtwege (Kanal, Eintritt, zwei Wände), dann der drei ersten Wände; −1 nahe am Umriss oder einer Wandkante. */
	private static void corner(double[] p, double x, double y, int[] id, int at) {
		double margin = 0.0034;
		java.util.Arrays.fill(id, at, at + 7, -1);
		for (int o = HULL, e = HULL + (int) p[INFO] * 3; o < e; o += 3) {
			if (x * p[o] + y * p[o + 1] > p[o + 2] - 0.0102) {
				return;
			}
		}
		int f = front(p, x, y);
		int front = f & 0xFFFF;
		id[at] = front << 1 | (edge(p, front, f >>> 16, x, y) < 0.0165 ? 1 : 0);
		double z = p[front + 4] * x + p[front + 5] * y + p[front + 6];
		for (int k = 0; k < 3; k++) {
			double dx = p[front + 7 + k * 3];
			double dy = p[front + 8 + k * 3];
			double dz = p[front + 9 + k * 3];
			int hit = nearest(p, x, y, z, dx, dy, dz);
			int wall = hit & 0xFFFF;
			double t = reach(p, wall, x, y, z, dx, dy, dz);
			if (reach(p, hit >>> 16, x, y, z, dx, dy, dz) - t < margin) {
				continue;
			}
			id[at + 4 + k] = front << 16 | wall;
			double ax = x + dx * t;
			double ay = y + dy * t;
			double az = z + dz * t;
			double dn = 2 * (p[wall] * dx + p[wall + 1] * dy + p[wall + 2] * dz);
			dx -= dn * p[wall];
			dy -= dn * p[wall + 1];
			dz -= dn * p[wall + 2];
			hit = nearest(p, ax, ay, az, dx, dy, dz);
			int exit = hit & 0xFFFF;
			if (reach(p, hit >>> 16, ax, ay, az, dx, dy, dz) - reach(p, exit, ax, ay, az, dx, dy, dz) >= margin) {
				id[at + 1 + k] = ((k << 5 | front / STRIDE) << 5 | wall / STRIDE) << 5 | exit / STRIDE;
			}
		}
	}

	/** Ein Lichtweg als lineare Funktion von x und y, aus drei Punkten bestimmt. */
	private static void linear(double[] p, int id, double x, double y, double[] out, int o) {
		double step = 0.01;
		for (int i = 0; i < 3; i++) {
			follow(p, id >> 15, (id >> 10 & 31) * STRIDE, (id >> 5 & 31) * STRIDE, (id & 31) * STRIDE,
				x + (i == 1 ? step : 0), y + (i == 2 ? step : 0), out, o + i, 3);
		}
		for (int v = o; v < o + PATH; v += 3) {
			out[v + 1] = (out[v + 1] - out[v]) / step;
			out[v + 2] = (out[v + 2] - out[v]) / step;
			out[v] -= out[v + 1] * x + out[v + 2] * y;
		}
	}

	/** Verfolgt einen Kanal über bekannte Wände: Stelle im Raum (u, v) und Helligkeit nach {@code out}. */
	private static void follow(double[] p, int k, int front, int wall, int exit, double x, double y, double[] out, int o, int step) {
		double z = p[front + 4] * x + p[front + 5] * y + p[front + 6];
		double dx = p[front + 7 + k * 3];
		double dy = p[front + 8 + k * 3];
		double dz = p[front + 9 + k * 3];
		double t = reach(p, wall, x, y, z, dx, dy, dz);
		x += dx * t;
		y += dy * t;
		z += dz * t;
		double dn = 2 * (p[wall] * dx + p[wall + 1] * dy + p[wall + 2] * dz);
		dx -= dn * p[wall];
		dy -= dn * p[wall + 1];
		dz -= dn * p[wall + 2];
		double far = t + reach(p, exit, x, y, z, dx, dy, dz);
		double nx = p[exit];
		double ny = p[exit + 1];
		dn = nx * dx + ny * dy + p[exit + 2] * dz;
		double eta = IOR[k];
		double q = 1 - eta * eta * (1 - dn * dn);
		double power = 1 - 0.35 * far;
		if (q > 0) {
			q = Math.sqrt(q) - eta * dn;
			dx = eta * dx + q * nx;
			dy = eta * dy + q * ny;
			power *= 1.25;
		} else {
			// kommt hier nicht hinaus: weiter in der gespiegelten Richtung
			dx -= 2 * dn * nx;
			dy -= 2 * dn * ny;
			power *= 0.8;
		}
		out[o] = dx + 0.55 * x;
		out[o + step] = dy + 0.45 * y;
		out[o + 2 * step] = power;
	}

	/** Strecke bis zur Ebene {@code o}. */
	private static double reach(double[] p, int o, double x, double y, double z, double dx, double dy, double dz) {
		return (p[o + 3] - p[o] * x - p[o + 1] * y - p[o + 2] * z) / (p[o] * dx + p[o + 1] * dy + p[o + 2] * dz);
	}

	/** Die beiden Ebenen, auf die der Weg zuerst trifft (nächste in den unteren 16 Bit). */
	private static int nearest(double[] p, double x, double y, double z, double dx, double dy, double dz) {
		int hit = 0;
		int near = 0;
		double t1 = 9;
		double t2 = 9;
		for (int o = 0; o < HULL; o += STRIDE) {
			// entfernt sich der Weg von der Ebene, ist die Bedingung von selbst falsch
			double q = p[o] * dx + p[o + 1] * dy + p[o + 2] * dz;
			double s = p[o + 3] - p[o] * x - p[o + 1] * y - p[o + 2] * z;
			if (s < t2 * q) {
				q = s / q;
				if (q < t1) {
					t2 = t1;
					near = hit;
					t1 = q;
					hit = o;
				} else {
					t2 = q;
					near = o;
				}
			}
		}
		return near << 16 | hit;
	}

	/** Die vorderste Fläche am Punkt und die nächste dahinter (obere 16 Bit). */
	private static int front(double[] p, double x, double y) {
		int front = 0;
		int second = 0;
		double z = 98;
		double z2 = 98;
		for (int o = 0; o < HULL; o += STRIDE) {
			double q = p[o + 4] * x + p[o + 5] * y + p[o + 6];
			if (q < z2) {
				if (q < z) {
					z2 = z;
					second = front;
					z = q;
					front = o;
				} else {
					z2 = q;
					second = o;
				}
			}
		}
		return second << 16 | front;
	}

	/** Abstand im Bild zur Kante zwischen zwei Flächen. */
	private static double edge(double[] p, int a, int b, double x, double y) {
		double ga = p[b + 4] - p[a + 4];
		double gb = p[b + 5] - p[a + 5];
		return (ga * x + gb * y + p[b + 6] - p[a + 6]) / Math.sqrt(ga * ga + gb * gb + 1e-9);
	}

	private static double[] matrix(double turn, double tip, double lean) {
		double ct = Math.cos(turn);
		double st = Math.sin(turn);
		double ca = Math.cos(tip);
		double sa = Math.sin(tip);
		double cl = Math.cos(lean);
		double sl = Math.sin(lean);
		// erst um die eigene Achse, dann nach vorn, dann zur Seite
		double[] a = {ct, 0, st, sa * st, ca, -sa * ct, -ca * st, sa, ca * ct};
		double[] m = new double[9];
		for (int i = 0; i < 3; i++) {
			m[i] = cl * a[i] - sl * a[3 + i];
			m[3 + i] = sl * a[i] + cl * a[3 + i];
			m[6 + i] = a[6 + i];
		}
		return m;
	}

	private static void plane(double[] m, int layer, int i, double[] out, int o) {
		double el = Math.toRadians(CUT[layer]);
		double az = (i + CUT[layer + 1]) * Art.TAU / FOLD;
		double x = Math.cos(el) * Math.sin(az);
		double y = -Math.sin(el);
		double z = Math.cos(el) * Math.cos(az);
		out[o] = m[0] * x + m[1] * y + m[2] * z;
		out[o + 1] = m[3] * x + m[4] * y + m[5] * z;
		out[o + 2] = m[6] * x + m[7] * y + m[8] * z;
		out[o + 3] = CUT[layer + 2];
	}

	/** Ecken = Schnittpunkte dreier Ebenen, die innerhalb aller anderen liegen. */
	private static double[] corners() {
		double[] unit = {1, 0, 0, 0, 1, 0, 0, 0, 1};
		double[] e = new double[PLANES * 4];
		for (int k = 0; k < PLANES; k++) {
			plane(unit, k / FOLD * 3, k % FOLD, e, k * 4);
		}
		double[] found = new double[600];
		int n = 0;
		for (int a = 0; a < PLANES; a++) {
			for (int b = a + 1; b < PLANES; b++) {
				for (int c = b + 1; c < PLANES; c++) {
					int i = a * 4;
					int j = b * 4;
					int k = c * 4;
					double ux = e[j + 1] * e[k + 2] - e[j + 2] * e[k + 1];
					double uy = e[j + 2] * e[k] - e[j] * e[k + 2];
					double uz = e[j] * e[k + 1] - e[j + 1] * e[k];
					double det = e[i] * ux + e[i + 1] * uy + e[i + 2] * uz;
					if (Math.abs(det) < 1e-6) {
						continue;
					}
					double x = (e[i + 3] * ux + e[j + 3] * (e[k + 1] * e[i + 2] - e[k + 2] * e[i + 1]) + e[k + 3] * (e[i + 1] * e[j + 2] - e[i + 2] * e[j + 1])) / det;
					double y = (e[i + 3] * uy + e[j + 3] * (e[k + 2] * e[i] - e[k] * e[i + 2]) + e[k + 3] * (e[i + 2] * e[j] - e[i] * e[j + 2])) / det;
					double z = (e[i + 3] * uz + e[j + 3] * (e[k] * e[i + 1] - e[k + 1] * e[i]) + e[k + 3] * (e[i] * e[j + 1] - e[i + 1] * e[j])) / det;
					boolean in = true;
					for (int q = 0; q < e.length && in; q += 4) {
						in = e[q] * x + e[q + 1] * y + e[q + 2] * z < e[q + 3] + 1e-7;
					}
					for (int q = 0; q < n && in; q += 3) {
						in = Math.abs(found[q] - x) + Math.abs(found[q + 1] - y) + Math.abs(found[q + 2] - z) > 1e-5;
					}
					if (in) {
						found[n++] = x;
						found[n++] = y;
						found[n++] = z;
					}
				}
			}
		}
		return java.util.Arrays.copyOf(found, n);
	}

	/** Umriss: konvexe Hülle der Ecken als Kanten (Normale nach außen, Abstand); liefert ihre Zahl. */
	private static int hull(double[] v, double[] p) {
		int n = v.length / 2;
		int start = 0;
		for (int i = 1; i < n; i++) {
			if (v[i * 2] < v[start * 2]) {
				start = i;
			}
		}
		int count = 0;
		int at = start;
		do {
			int next = at == 0 ? 1 : 0;
			for (int i = 0; i < n; i++) {
				double side = (v[next * 2] - v[at * 2]) * (v[i * 2 + 1] - v[at * 2 + 1]) - (v[next * 2 + 1] - v[at * 2 + 1]) * (v[i * 2] - v[at * 2]);
				if (i != at && side < 0) {
					next = i;
				}
			}
			double ex = v[next * 2] - v[at * 2];
			double ey = v[next * 2 + 1] - v[at * 2 + 1];
			double len = Math.sqrt(ex * ex + ey * ey);
			int o = HULL + count * 3;
			p[o] = ey / len;
			p[o + 1] = -ex / len;
			p[o + 2] = (ey * v[at * 2] - ex * v[at * 2 + 1]) / len;
			count++;
			at = next;
		} while (at != start && count < MAX_HULL);
		return count;
	}

	/** Funkelsterne auf festen Ecken des Kristalls, jeder blitzt zu seiner Zeit. */
	private static void glints(double[] p, double[] flat, double cy, double t) {
		int n = flat.length / 2;
		for (int i = 0; i < GLINT_COUNT; i++) {
			int pick = (i * 7 + 2) % n;
			double beat = 0.5 + 0.5 * Math.cos(Art.TAU * (t - (i * 0.37 + 0.1)));
			beat *= beat;
			beat *= beat;
			// die Ecke springt am Ende der Schleife um eine Fläche zurück: dann ist sie dunkel
			double fade = Art.smooth(0, 0.12, t) * Art.smooth(1, 0.88, t);
			p[GLINTS + i * 3] = CX + flat[pick * 2];
			p[GLINTS + i * 3 + 1] = cy + flat[pick * 2 + 1];
			p[GLINTS + i * 3 + 2] = beat * beat * fade;
		}
	}

	/** Licht rund um den Kristall je Richtung: Spektralfächer aus feinen Strahlen. */
	private static void rays(double[] p, double t) {
		double sway = 0.05 * Math.sin(Art.TAU * t);
		Rgb c = new Rgb();
		for (int i = 0; i < RAY_STEPS; i++) {
			double an = angle((i + 0.5) / RAY_STEPS * 4);
			c.set(0, 0, 0);
			fan(c, an, 1.02 + sway, 0.34, 1.0, t, 1);
			fan(c, an, 2.42 - sway * 1.4, -0.20, 0.42, t, 2);
			fan(c, an, -0.42 + sway * 1.2, -0.17, 0.36, t, 3);
			p[RAYS + i * 3] = c.r;
			p[RAYS + i * 3 + 1] = c.g;
			p[RAYS + i * 3 + 2] = c.b;
		}
	}

	private static void fan(Rgb c, double an, double mid, double half, double power, double t, int seed) {
		double d = an - mid;
		d -= Art.TAU * Math.rint(d / Art.TAU);
		double u = 0.5 - d / half * 0.5;
		if (u < -0.15 || u > 1.15) {
			return;
		}
		double streak = 0.62 + 0.38 * Art.noise3(u * 26, seed * 5.3, t * 3, 3, 40 + seed) + 0.30 * (Art.noise3(u * 90, seed * 3.1, t * 4, 4, 50 + seed) - 0.5);
		double edge = Art.smooth(-0.14, 0.10, u) * Art.smooth(1.14, 0.90, u);
		c.addRamp(SPECTRUM, u, power * edge * streak);
	}

	/** Winkelmaß 0..4 ohne Winkelfunktion, wächst wie der Winkel. */
	private static double diamond(double x, double y) {
		double s = Math.abs(x) + Math.abs(y) + 1e-12;
		return y >= 0 ? (x >= 0 ? y / s : 1 - x / s) : (x < 0 ? 2 - y / s : 3 + x / s);
	}

	private static double angle(double d) {
		double q = d - Math.floor(d);
		return Math.floor(d) * Math.PI / 2 + Math.atan2(q, 1 - q);
	}

	// ------------------------------------------------------------------ je Pixel

	@Override
	protected void shade(Rgb out, int face, double x, double y, double t, double px, double[] pre) {
		long v = face == WING ? wing.at(x, y, px) : foil.at(x, y, px);
		double band = x * 0.8 + y * 0.6 - pre[INFO + 3];
		double sweep = 1 / (1 + band * band * 26);
		sweep *= sweep * pre[INFO + 4];
		out.set(Relief.red(v), Relief.green(v), Relief.blue(v));
		holo(out, Relief.extra(v) + t, Relief.gloss(v) * (0.30 + 0.75 * sweep));
		if (face != OUTSIDE) {
			if (face == INSIDE) {
				out.mul(1.6);
			}
			return;
		}
		double dx = x - CX;
		double dy = y - pre[INFO + 1];
		light(out, dx, dy, pre);

		int bits = (int) pre[BINS + Math.min(BIN_H - 1, (int) (y * BIN_W)) * BIN_W + Math.min(BIN_W - 1, (int) (x * BIN_W))];
		for (int left = bits >>> GLINT_COUNT; left != 0; left &= left - 1) {
			int o = DUST + Integer.numberOfTrailingZeros(left) * 3;
			double ex = x - pre[o];
			double ey = y - pre[o + 1];
			double q = ex * ex + ey * ey;
			if (q < 0.0004) {
				out.add(0xffffff, pre[o + 2] * (0.9 * Art.cover(Math.sqrt(q) - 0.0022, px) + 0.45 * Math.exp(-q * 14000)));
			}
		}

		if (Math.abs(dx) < REACH_X && Math.abs(dy) < REACH_Y) {
			int cell = CELLS + ((int) ((dy + REACH_Y) * GRID) * GRID_W + (int) ((dx + REACH_X) * GRID)) * 4;
			// ein Pixel darf nicht weit über die Zelle hinausreichen
			if (px < 0.0024 && pre[cell] >= 0) {
				facet(out, dx, dy, px, pre, cell);
			} else {
				cut(out, dx, dy, px, pre);
			}
		}
		if (y > 1.0) {
			front(out, x, y, px, pre);
		}
		for (int left = bits & (1 << GLINT_COUNT) - 1; left != 0; left &= left - 1) {
			int o = GLINTS + Integer.numberOfTrailingZeros(left) * 3;
			if (pre[o + 2] > 0.02) {
				star(out, Math.abs(x - pre[o]), Math.abs(y - pre[o + 1]), pre[o + 2]);
			}
		}
	}

	private static void star(Rgb out, double gx, double gy, double power) {
		double a = Math.max(0, 1 - gx / 0.12) / (1 + gy * gy * 4e5) + Math.max(0, 1 - gy / 0.12) / (1 + gx * gx * 4e5);
		out.add(0xeaf6ff, power * (0.9 * a + 0.7 / (1 + (gx * gx + gy * gy) * 9000)));
	}

	/** Farbe aus dem umlaufenden Regenbogen dazugeben. */
	private static void holo(Rgb out, double hue, double a) {
		int i = (int) ((hue - Math.floor(hue)) * 512) * 3;
		out.r += RAINBOW[i] * a;
		out.g += RAINBOW[i + 1] * a;
		out.b += RAINBOW[i + 2] * a;
	}

	/** Weißer Strahl von links oben und der Fächer, der den Kristall verlässt. */
	private static void light(Rgb out, double dx, double dy, double[] pre) {
		int i = RAYS + (int) (diamond(dx, dy) * (RAY_STEPS / 4.0 - 1e-6)) * 3;
		double r2 = dx * dx + dy * dy;
		double fall = 1.25 / (0.62 + 1.5 * r2) ;
		out.r += pre[i] * fall;
		out.g += pre[i + 1] * fall;
		out.b += pre[i + 2] * fall;
		// Strahl: Richtung (0,64 | 0,77)
		double along = dx * 0.64 + dy * 0.77;
		double across = dx * 0.77 - dy * 0.64;
		if (along < 0 && across > -0.2 && across < 0.2) {
			double q = across * across;
			double pulse = 0.5 + 0.5 * Math.cos(Art.TAU * (along * 2.2 - 2 * pre[INFO + 2]));
			out.add(0xf2f7ff, 1.0 / (1 + q * 50000) + (0.12 + 0.34 * pulse * pulse) / (1 + q * 1800));
		}
	}

	/** Kristall, wo Kanten im Spiel sind: Umriss und jeder Weg einzeln verfolgt. */
	private static void cut(Rgb out, double dx, double dy, double px, double[] pre) {
		double d = -9;
		for (int o = HULL, e = HULL + (int) pre[INFO] * 3; o < e && d < px; o += 3) {
			d = Math.max(d, dx * pre[o] + dy * pre[o + 1] - pre[o + 2]);
		}
		double cover = Art.cover(d, px);
		if (cover > 0) {
			double r = out.r;
			double g = out.g;
			double b = out.b;
			out.set(0, 0, 0);
			// klein gezeichnet: mehrere Punkte je Pixel, sonst flimmern die Facetten
			int m = px > 0.0045 ? 3 : px > 0.0022 ? 2 : 1;
			double part = 1.0 / (m * m);
			for (int j = 0; j < m; j++) {
				for (int i = 0; i < m; i++) {
					crystal(out, dx + ((i + 0.5) / m - 0.5) * px, dy + ((j + 0.5) / m - 0.5) * px, px / m, pre, part, r, g, b);
				}
			}
			double rim = Art.smooth(-0.010, 0, d);
			out.add(0xbfe4ff, 0.30 * rim);
			out.set(Art.mix(r, out.r, cover), Art.mix(g, out.g, cover), Art.mix(b, out.b, cover));
		}
	}

	/** Kristall mitten in einer Fläche: wo der Weg eines Kanals bekannt ist, bleibt nur ein Blick in den Raum. */
	private static void facet(Rgb out, double x, double y, double px, double[] pre, int cell) {
		int front = (int) pre[cell];
		double r = known(0, front, (int) pre[cell + 1], x, y, px, pre);
		double g = known(1, front, (int) pre[cell + 2], x, y, px, pre);
		double b = known(2, front, (int) pre[cell + 3], x, y, px, pre);
		mirror(out, r, g, b, front, x, y, pre);
		if (pre[cell] > front) {
			ground(out, edge(pre, front, front(pre, x, y) >>> 16, x, y), px);
		}
	}

	private static double known(int k, int front, int o, double x, double y, double px, double[] pre) {
		if (o == -1) {
			return inner(k, front, x, y, px, pre);
		}
		if (o < 0) {
			int wall = -2 - o;
			double z = pre[front + 4] * x + pre[front + 5] * y + pre[front + 6];
			double dx = pre[front + 7 + k * 3];
			double dy = pre[front + 8 + k * 3];
			double dz = pre[front + 9 + k * 3];
			double t = reach(pre, wall, x, y, z, dx, dy, dz);
			return bounce(k, wall, x + dx * t, y + dy * t, z + dz * t, dx, dy, dz, px, pre, t);
		}
		return room(k, pre[o] + pre[o + 1] * x + pre[o + 2] * y, pre[o + 3] + pre[o + 4] * x + pre[o + 5] * y) * (pre[o + 6] + pre[o + 7] * x + pre[o + 8] * y);
	}

	/** Geschliffene Kante: helle Linie mit weichem Saum. */
	private static void ground(Rgb out, double edge, double px) {
		if (edge < 0.012) {
			double line = Art.cover(edge - 0.0016, px) * 0.62 + 0.10 * Art.smooth(0.012, 0, edge);
			out.r += (0.80 - out.r * 0.4) * line;
			out.g += (0.93 - out.g * 0.4) * line;
			out.b += (1.05 - out.b * 0.4) * line;
		}
	}

	/** Spiegelung auf der Oberfläche, dazu scheint etwas vom Licht dahinter durch. */
	private static void mirror(Rgb out, double r, double g, double b, int front, double x, double y, double[] pre) {
		double u = pre[front + 16] + 0.55 * x;
		double v = pre[front + 17] + 0.45 * y;
		double f = pre[front + 18] + 0.10;
		out.r = out.r * 0.16 + r + room(0, u, v) * f;
		out.g = out.g * 0.16 + g + room(1, u, v) * f;
		out.b = out.b * 0.16 + b + room(2, u, v) * f;
	}

	/** Ein Punkt des Kristalls: Brechung hinein, zwei Spiegelungen innen, dazu die Spiegelung außen. */
	private static void crystal(Rgb out, double x, double y, double px, double[] pre, double part, double br, double bg, double bb) {
		int f = front(pre, x, y);
		int front = f & 0xFFFF;
		double r = out.r;
		double g = out.g;
		double b = out.b;
		out.set(br, bg, bb);
		mirror(out, inner(0, front, x, y, px, pre), inner(1, front, x, y, px, pre), inner(2, front, x, y, px, pre), front, x, y, pre);
		ground(out, edge(pre, front, f >>> 16, x, y), px);
		out.set(r + out.r * part, g + out.g * part, b + out.b * part);
	}

	/** Weg eines Farbkanals durchs Innere; an den Kanten der Wände weich gemischt. */
	private static double inner(int k, int front, double x, double y, double px, double[] pre) {
		double z = pre[front + 4] * x + pre[front + 5] * y + pre[front + 6];
		double dx = pre[front + 7 + k * 3];
		double dy = pre[front + 8 + k * 3];
		double dz = pre[front + 9 + k * 3];
		int hit = nearest(pre, x, y, z, dx, dy, dz);
		double t = reach(pre, hit & 0xFFFF, x, y, z, dx, dy, dz);
		double w = Art.clamp01(0.5 + 0.35 * (reach(pre, hit >>> 16, x, y, z, dx, dy, dz) - t) / px);
		x += dx * t;
		y += dy * t;
		z += dz * t;
		double a = bounce(k, hit & 0xFFFF, x, y, z, dx, dy, dz, px, pre, t);
		return w >= 1 ? a : Art.mix(bounce(k, hit >>> 16, x, y, z, dx, dy, dz, px, pre, t), a, w);
	}

	private static double bounce(int k, int wall, double x, double y, double z, double dx, double dy, double dz, double px, double[] pre, double far) {
		double dn = 2 * (pre[wall] * dx + pre[wall + 1] * dy + pre[wall + 2] * dz);
		dx -= dn * pre[wall];
		dy -= dn * pre[wall + 1];
		dz -= dn * pre[wall + 2];
		int hit = nearest(pre, x, y, z, dx, dy, dz);
		double t = reach(pre, hit & 0xFFFF, x, y, z, dx, dy, dz);
		double w = Art.clamp01(0.5 + 0.35 * (reach(pre, hit >>> 16, x, y, z, dx, dy, dz) - t) / px);
		double a = leave(k, hit & 0xFFFF, x, y, dx, dy, dz, pre);
		if (w < 1) {
			a = Art.mix(leave(k, hit >>> 16, x, y, dx, dy, dz, pre), a, w);
		}
		return a * (1 - 0.35 * (far + t));
	}

	/** Austritt an einer Fläche; geht es dort nicht hinaus, zählt die gespiegelte Richtung. */
	private static double leave(int k, int wall, double x, double y, double dx, double dy, double dz, double[] pre) {
		double nx = pre[wall];
		double ny = pre[wall + 1];
		double dn = nx * dx + ny * dy + pre[wall + 2] * dz;
		double eta = IOR[k];
		double q = 1 - eta * eta * (1 - dn * dn);
		if (q > 0) {
			q = Math.sqrt(q) - eta * dn;
			return room(k, eta * dx + q * nx + 0.55 * x, eta * dy + q * ny + 0.45 * y) * 1.25;
		}
		return room(k, dx - 2 * dn * nx + 0.55 * x, dy - 2 * dn * ny + 0.45 * y) * 0.8;
	}

	/** Druse im Vordergrund. */
	private void front(Rgb out, double x, double y, double px, double[] pre) {
		long v = druse.at(x, y, px);
		double a = Relief.alpha(v);
		if (a <= 0) {
			return;
		}
		double r = out.r;
		double g = out.g;
		double b = out.b;
		double nx = Relief.nx(v);
		double ny = Relief.ny(v);
		// Licht kommt vom Kristall herunter, rechts farbig vom Fächer
		double lx = CX - x;
		double ly = pre[INFO + 1] + 0.3 - y;
		double len = Math.sqrt(lx * lx + ly * ly + 0.10);
		double diffuse = Math.max(0, (nx * lx + ny * ly + 0.15) / len);
		double k = 0.30 + 1.15 * diffuse;
		out.set(Relief.red(v) * k + r * 0.12, Relief.green(v) * k + g * 0.12, Relief.blue(v) * k + b * 0.12);
		double band = x * 0.8 + y * 0.6 + 0.35 * nx - pre[INFO + 3];
		double gloss = Relief.gloss(v);
		holo(out, Relief.extra(v) + pre[INFO + 2] + 0.35 * nx, (0.12 + 0.5 * pre[INFO + 4] / (1 + band * band * 40) + 0.35 * diffuse) * gloss);
		out.set(Art.mix(r, out.r, a), Art.mix(g, out.g, a), Art.mix(b, out.b, a));
	}

	// ------------------------------------------------------------------ einmal gerechnet

	private static double[] rainbow() {
		double[] t = new double[513 * 3];
		Rgb c = new Rgb();
		for (int i = 0; i <= 512; i++) {
			c.ramp(HOLO, i / 512.0);
			t[i * 3] = c.r;
			t[i * 3 + 1] = c.g;
			t[i * 3 + 2] = c.b;
		}
		return t;
	}

	/** Der Raum, der sich im Kristall spiegelt: dunkel, mit Lichtwannen und farbigen Wänden; je Kanal eine Ebene. */
	private static double[] room() {
		double[] t = new double[ENV * ENV * 3];
		Rgb c = new Rgb();
		for (int j = 0; j < ENV; j++) {
			for (int i = 0; i < ENV; i++) {
				double u = (i / (ENV - 1.0) - 0.5) * 3;
				double v = (j / (ENV - 1.0) - 0.5) * 3;
				c.set(0x0c0a30);
				lamp(c, u, v, -0.75, -0.55, 0.55, 0.45, 0x2f7bff, 0.95);
				lamp(c, u, v, 0.85, 0.10, 0.45, 0.60, 0xc23bff, 0.90);
				lamp(c, u, v, 0.10, 0.95, 0.70, 0.40, 0x18c9e8, 0.95);
				lamp(c, u, v, 0.55, -0.95, 0.40, 0.35, 0xff5fa8, 0.85);
				panel(c, u, v, -0.42, -0.30, 0.16, 0.34, 0.5, 1.5);
				panel(c, u, v, 0.38, 0.35, 0.07, 0.42, -0.6, 1.25);
				panel(c, u, v, 0.18, -0.62, 0.30, 0.07, 0.2, 1.1);
				panel(c, u, v, -0.35, 0.68, 0.24, 0.08, -0.3, 0.9);
				t[j * ENV + i] = c.r;
				t[ENV * ENV + j * ENV + i] = c.g;
				t[2 * ENV * ENV + j * ENV + i] = c.b;
			}
		}
		return t;
	}

	private static void lamp(Rgb c, double u, double v, double x, double y, double w, double h, int hex, double power) {
		double a = (u - x) / w;
		double b = (v - y) / h;
		c.add(hex, power * Math.exp(-a * a - b * b));
	}

	private static void panel(Rgb c, double u, double v, double x, double y, double w, double h, double turn, double power) {
		double a = Math.abs((u - x) * Math.cos(turn) + (v - y) * Math.sin(turn)) - w;
		double b = Math.abs((v - y) * Math.cos(turn) - (u - x) * Math.sin(turn)) - h;
		c.add(0xf0f6ff, power * Art.smooth(0.06, -0.04, Math.max(a, b)));
	}

	private static double room(int k, double u, double v) {
		double a = Math.max(0, Math.min(ENV - 1.001, (u / 3 + 0.5) * (ENV - 1)));
		double b = Math.max(0, Math.min(ENV - 1.001, (v / 3 + 0.5) * (ENV - 1)));
		int i = (int) a;
		int j = (int) b;
		a -= i;
		b -= j;
		int o = (k * ENV + j) * ENV + i;
		double top = ROOM[o] + (ROOM[o + 1] - ROOM[o]) * a;
		double low = ROOM[o + ENV] + (ROOM[o + ENV + 1] - ROOM[o + ENV]) * a;
		return top + (low - top) * b;
	}

	// ------------------------------------------------------------------ einmal gemalt

	/** Folie: Nachtblau mit Lichthof, darin Guillochen; Glanz = Liniendeckung, frei = Farbton. */
	private static void foil(Relief.Brush b, double x, double y, double px) {
		double dx = x - CX;
		double dy = y - CY;
		double r = Math.sqrt(dx * dx + dy * dy);
		double an = Math.atan2(dy, dx);
		b.color.set(0x070517).mix(0x1a1046, 0.9 * Art.smooth(1.05, 0.1, r)).mix(0x2c2a86, 0.55 * Art.smooth(0.62, 0.0, r));
		b.color.mix(0x0b1a3c, 0.4 * Art.smooth(0.5, 1.6, y));
		// Rosette: Scharen gewellter Ringe, die sich überkreuzen
		double line = 0;
		for (int i = 0; i < 2; i++) {
			double wave = 0.045 * Math.sin(an * 12 + (i == 0 ? 0 : Math.PI)) * Art.smooth(0.25, 0.9, r);
			double q = (r + wave) / 0.034;
			double d = Math.abs(q - Math.rint(q)) * 0.034;
			line = Math.max(line, Art.cover(d - 0.0009, px));
		}
		double edge = Math.min(Math.min(x, 1 - x), Math.min(y, HEIGHT - y));
		b.gloss = 0.55 * line * Art.smooth(0.12, 0.5, r) + 0.05;
		b.extra = Art.fract(r * 1.3 + an / Art.TAU);
		b.color.mul(0.55 + 0.45 * Art.smooth(0, 0.2, edge));
	}

	/** Flügel: dieselbe Folie, ein stehender Fächer von der Schulter und die Druse, etwas größer. */
	private static void wing(Relief.Brush b, double x, double y, double px) {
		foil(b, 0.5 + (x - 0.4) * 0.8, y * 0.9 + 0.1, px);
		double dx = x + 0.12;
		double dy = y + 0.10;
		double far = Math.sqrt(dx * dx + dy * dy);
		fan(b.color, Math.atan2(dy, dx), 1.0, 0.30, 0.75 / (0.7 + 0.9 * far), 0, 1);
		double r = b.color.r;
		double g = b.color.g;
		double bl = b.color.b;
		druse(b, 0.5 + (x - 0.66) * 0.72, HEIGHT - (HEIGHT - y) * 0.62, px * 0.7);
		// das Licht fällt von oben links ein
		double k = 1.05 - 0.55 * b.nx - 0.35 * b.ny;
		b.color.set(Art.mix(r, b.color.r * k, b.alpha), Art.mix(g, b.color.g * k, b.alpha), Art.mix(bl, b.color.b * k, b.alpha));
		b.gloss *= 1 - 0.55 * b.alpha;
	}

	/** Spitzen von hinten nach vorn: Fuß x, Länge, halbe Breite, Neigung zur Seite, Neigung nach vorn, Drehung. */
	private static final double[] SPIKES = {
		0.25, 0.31, 0.048, 0.06, -0.10, 0.3,
		0.74, 0.33, 0.050, -0.05, -0.10, 0.8,
		0.36, 0.17, 0.040, -0.05, -0.05, 0.1,
		0.64, 0.19, 0.040, 0.08, -0.05, 0.5,
		0.115, 0.46, 0.064, -0.12, 0.05, 0.7,
		0.885, 0.51, 0.068, 0.13, 0.05, 0.2,
		0.50, 0.13, 0.042, 0.02, 0.10, 0.6,
		0.13, 0.27, 0.052, 0.26, 0.15, 0.25,
		0.87, 0.28, 0.054, -0.24, 0.15, 0.9,
		0.28, 0.15, 0.044, 0.30, 0.20, 0.55,
		0.73, 0.16, 0.046, -0.32, 0.20, 0.15,
		0.02, 0.21, 0.056, 0.50, 0.25, 0.4,
		0.99, 0.22, 0.058, -0.45, 0.25, 0.75,
		0.42, 0.075, 0.040, -0.45, 0.25, 0.2,
		0.60, 0.08, 0.040, 0.42, 0.25, 0.65,
		0.18, 0.09, 0.046, -0.50, 0.30, 0.1,
		0.83, 0.10, 0.046, 0.52, 0.30, 0.35,
	};
	private static final double[] SPIKE_PLANES = spikes();

	/** Je Spitze sechs Säulen- und sechs Kappenflächen: Normale, Abstand zum Fuß. */
	private static double[] spikes() {
		int n = SPIKES.length / 6;
		double[] p = new double[n * 48];
		for (int s = 0; s < n; s++) {
			int o = s * 6;
			double[] m = matrix(SPIKES[o + 5], SPIKES[o + 4], SPIKES[o + 3]);
			for (int i = 0; i < 12; i++) {
				double el = i < 6 ? 0 : 0.40 + 0.16 * Art.rnd(s, i, 5);
				double an = i * Art.TAU / 6;
				double x = Math.cos(el) * Math.sin(an);
				double y = -Math.sin(el);
				double z = Math.cos(el) * Math.cos(an);
				int q = s * 48 + i * 4;
				p[q] = m[0] * x + m[1] * y + m[2] * z;
				p[q + 1] = m[3] * x + m[4] * y + m[5] * z;
				p[q + 2] = m[6] * x + m[7] * y + m[8] * z;
				p[q + 3] = i < 6 ? SPIKES[o + 2] * (0.86 + 0.28 * Art.rnd(s, i, 6)) : (SPIKES[o + 1] + 0.05) * Math.sin(el);
			}
		}
		return p;
	}

	/** Druse aus Kristallspitzen am unteren Rand. */
	private static void druse(Relief.Brush b, double x, double y, double px) {
		b.alpha = 0;
		for (int s = 0; s < SPIKES.length / 6; s++) {
			double dx = x - SPIKES[s * 6];
			double dy = y - HEIGHT - 0.05;
			if (Math.abs(dx) > 0.30) {
				continue;
			}
			double z = 9;
			double z2 = 9;
			double back = -9;
			int face = 0;
			int second = 0;
			int from = s * 48;
			for (int q = from; q < from + 48; q += 4) {
				double nz = SPIKE_PLANES[q + 2];
				double e = (SPIKE_PLANES[q + 3] - SPIKE_PLANES[q] * dx - SPIKE_PLANES[q + 1] * dy) / nz;
				if (nz < 0) {
					back = Math.max(back, e);
				} else if (e < z) {
					z2 = z;
					second = face;
					z = e;
					face = q;
				} else if (e < z2) {
					z2 = e;
					second = q;
				}
			}
			double thick = z - back;
			// Umriss: dort wird die Dicke null
			double d = -thick * 0.30;
			double on = Art.cover(d, px);
			b.color.mul(1 - 0.55 * Art.smooth(0.012, 0, d) * (1 - on));
			if (on <= 0) {
				continue;
			}
			double nx = SPIKE_PLANES[face];
			double ny = SPIKE_PLANES[face + 1];
			double nz = SPIKE_PLANES[face + 2];
			double ga = nx / nz - SPIKE_PLANES[second] / SPIKE_PLANES[second + 2];
			double gb = ny / nz - SPIKE_PLANES[second + 1] / SPIKE_PLANES[second + 2];
			double edge = (z2 - z) / Math.sqrt(ga * ga + gb * gb + 1e-9);
			double up = Art.clamp01(-dy / (SPIKES[s * 6 + 1] + 0.05));
			boolean cap = face - from >= 24;
			// Schlieren im Inneren, zur Spitze hin klarer
			double veil = Art.fbm(dx * 9 + s * 3.7, dy * 26 + dx * 20, 3, 73);
			double r = b.color.r;
			double g = b.color.g;
			double bl = b.color.b;
			double u = 2 * nz * nx + 1.2 * dx + 0.3 * (veil - 0.5);
			double v = 2 * nz * ny + 0.7 * dy + 0.2;
			b.color.set(0x0a0828).mix(0x3b2f9a, 0.85 * Art.smooth(0.15, 0.95, up)).mix(0x8fb4ff, 0.40 * Art.smooth(0.72, 1.0, up));
			b.color.r += 0.42 * room(0, u - 0.06, v) * (0.25 + 0.75 * up);
			b.color.g += 0.42 * room(1, u, v) * (0.25 + 0.75 * up);
			b.color.b += 0.42 * room(2, u + 0.06, v) * (0.25 + 0.75 * up);
			b.color.mul(0.72 + 0.56 * veil);
			b.color.mul(cap ? 1.12 : 0.92);
			double line = Math.max(Art.cover(edge - 0.0009, px) * 0.75, Art.cover(-d - 0.0012, px) * 0.45);
			b.color.mix(0xcfe2ff, line * (0.25 + 0.75 * up));
			b.color.add(0x7fa6ff, 0.16 * Art.smooth(0.007, 0, edge) * up);
			b.color.set(Art.mix(r, b.color.r, on), Art.mix(g, b.color.g, on), Art.mix(bl, b.color.b, on));
			b.alpha = Math.max(b.alpha, on);
			b.surface(on, (0.45 + 0.55 * line) * (0.2 + 0.8 * up), nx, ny, 0);
			b.extra = Art.fract(s * 0.23 + 0.55 * up + 0.3 * nx);
		}
	}
}
