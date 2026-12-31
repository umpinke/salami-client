package dev.salamiclient.emotes;

import org.joml.Matrix4f;
import org.joml.Vector3f;

/**
 * Gelenke der Figur: Ellbogen, Knie und Taille. Rechnet genau wie die Vorlage {@code scripts/emotes/gelenk.mjs} (geprüft gegen
 * {@code gelenk-pruefwerte.json}) und kennt nichts von Minecraft. Maße in Pixeln des Spielermodells: y+ unten, z− vorn;
 * eine Lage ist eine Matrix aus Drehung und Verschiebung.
 *
 * <p>Jedes biegbare Teil hat zwei Hälften. Seine Lage gilt für die Haupthälfte – Unterarm, Unterschenkel, Brust –, damit alles, was
 * am Teil hängt, von selbst mitgeht. Die Nebenhälfte – Oberarm, Oberschenkel, Hüfte – liegt mit {@link Bend#other} relativ dazu.
 */
public final class Joints {
	/** Weiter biegt sich kein Ellbogen und kein Knie. */
	private static final float LIMIT = (float) Math.toRadians(130);
	/** Auf so viele Ringe der Brust verteilt sich die Drehung um die Hochachse. */
	public static final int SLICES = 4;
	/** Ab hier gilt die y-Drehung als senkrecht (einfache Genauigkeit). */
	private static final float UPRIGHT = 0.999999f;
	private static final float STRAIGHT = 1e-6f;
	/** Außenseite eines Umhangs am oberen Rand (z), mit etwas Luft zum Körper darunter. */
	private static final float CAPE = 2.75f;

	/** Biegbare Teile: Ansatz am Körper, Mitte in x, Höhe des Knicks, natürliche Biegerichtung (z) und zur Körpermitte (x). */
	public enum Part {
		BODY(0f, 0f, 0f, 8f, 0f, 0f),
		RIGHT_ARM(-5f, 2f, -1f, 4f, -1f, 1f),
		LEFT_ARM(5f, 2f, 1f, 4f, -1f, -1f),
		RIGHT_LEG(-1.9f, 12f, 0f, 6f, 1f, 1f),
		LEFT_LEG(1.9f, 12f, 0f, 6f, 1f, -1f);

		public final float x;
		public final float y;
		private final float center;
		private final float joint;
		private final float natural;
		private final float inward;

		Part(float x, float y, float center, float joint, float natural, float inward) {
			this.x = x;
			this.y = y;
			this.center = center;
			this.joint = joint;
			this.natural = natural;
			this.inward = inward;
		}
	}

	private Joints() {}

	/**
	 * {@code bend} eines Schlüsselbilds → Drehachse mal Winkel in x und z ({@code out[at]}, {@code out[at + 1]}, Einheit wie
	 * {@code angle}). Zwischen Schlüsselbildern werden diese beiden Zahlen gemischt. {@code direction} in Grad: 0 wie der Körper
	 * es kann, 90 zur Körpermitte, −90 nach außen.
	 */
	public static void vector(Part part, float angle, float direction, float[] out, int at) {
		double turn = Math.toRadians(direction);
		out[at] = (float) (angle * Math.cos(turn) * part.natural);
		out[at + 1] = (float) (-angle * Math.sin(turn) * part.inward);
	}

	/** Drehung einer Lage als Winkel um x, y, z (Radiant), wie sie ein Modellteil von Minecraft hat. */
	public static void angles(Matrix4f pose, float[] out) {
		float sine = Math.max(-1f, Math.min(1f, -pose.m02()));
		out[1] = (float) Math.asin(sine);
		if (Math.abs(sine) > UPRIGHT) {
			out[0] = 0f;
			out[2] = (float) Math.atan2(-pose.m10(), pose.m11());
		} else {
			out[0] = (float) Math.atan2(pose.m12(), pose.m22());
			out[2] = (float) Math.atan2(pose.m01(), pose.m00());
		}
	}

	/** Je Teil ein gestrecktes Gelenk, geordnet wie {@link Part}. */
	public static Bend[] straight(boolean slim) {
		Bend[] bends = new Bend[Part.values().length];
		for (Part part : Part.values()) {
			bends[part.ordinal()] = new Bend(part, slim);
		}
		return bends;
	}

	/** Stellung eines Gelenks und die Form, die ein Würfel darum annimmt. */
	public static final class Bend {
		private final Part part;
		private final float centerX;
		private boolean active;
		/**
		 * Arme und Beine: Lage der Haupthälfte gegenüber dem gestreckten Teil (dahinter zu rechnen). Rumpf: Lage der Brust gegenüber
		 * der Hüfte.
		 */
		public final Matrix4f main = new Matrix4f();
		/** Lage der Nebenhälfte im Raum der Haupthälfte. */
		public final Matrix4f other = new Matrix4f();
		/** Rumpf: was die Taille mit allem macht, das an der Brust hängt, aber nicht am Rumpf-Teil selbst (Kopf, Arme, Elytra). */
		public final Matrix4f chest = new Matrix4f();
		/** Der Knick liegt schräg: so viel tiefer je Pixel in x und z. */
		private float slopeX;
		private float slopeZ;
		/** Rumpf: Sinus und Kosinus der Drehung um die Hochachse je Ring, dazwischen je Fläche. */
		private final float[] ringSin = new float[2 * SLICES + 1];
		private final float[] ringCos = new float[2 * SLICES + 1];

		Bend(Part part, boolean slim) {
			this.part = part;
			// schmale Arme sind innen einen Pixel kürzer: ihre Mitte liegt näher am Körper
			this.centerX = slim ? part.center * 0.5f : part.center;
		}

		/** Ist das Gelenk gebogen? Sonst bleibt alles, wie Minecraft es zeichnet. */
		public boolean active() {
			return active;
		}

		/** Höhe des Knicks im Teil. */
		public float joint() {
			return part.joint;
		}

		/** Rumpf mit Ringen statt Arm oder Bein. */
		public boolean torso() {
			return part == Part.BODY;
		}

		public void straighten() {
			if (active) {
				active = false;
				main.identity();
				other.identity();
				chest.identity();
			}
		}

		/** Arm oder Bein: Drehachse mal Winkel (Radiant) in x und z, siehe {@link Joints#vector}. */
		public void limb(float a, float c) {
			float angle = (float) Math.sqrt(a * a + c * c);
			if (angle < STRAIGHT) {
				straighten();
				return;
			}
			active = true;
			about(new Matrix4f().rotation(Math.min(LIMIT, angle), a / angle, 0f, c / angle));
			slope(other);
		}

		/** Taille: Brust, Kopf und Arme gegen die Hüfte, Winkel (Radiant) um x, y, z. */
		public void waist(float x, float y, float z) {
			if (Math.abs(x) + Math.abs(y) + Math.abs(z) < STRAIGHT) {
				straighten();
				return;
			}
			active = true;
			Matrix4f turn = new Matrix4f().rotationZYX(z, y, x);
			about(turn);
			chest.set(main);
			// zerlegt in Kippen · Drehen um die Hochachse: das Drehen verteilt sich auf die Ringe, der Knick kommt nur vom Kippen
			float upright = 2f * (float) Math.atan2(turn.m20() - turn.m02(), 1f + turn.m00() + turn.m11() + turn.m22());
			slope(turn.rotateY(-upright).invertAffine());
			for (int i = 0; i < ringSin.length; i++) {
				float angle = -upright * i / (ringSin.length - 1);
				ringSin[i] = (float) Math.sin(angle);
				ringCos[i] = (float) Math.cos(angle);
			}
		}

		/** Liegt diese Höhe eines Würfels an der Nebenhälfte? */
		public boolean onOther(float y) {
			return y > part.joint == torso();
		}

		/**
		 * Rumpf: so weit (Radiant) muss ein Umhang vom Rücken abstehen, damit weder die verdrehten Seiten der Brust noch Hüfte, Gürtel
		 * und Oberschenkel hindurchstechen. Er hängt an der Brust, gerade herunter von ihrer Oberkante. 0: er stört nirgends.
		 */
		public float capeLean() {
			if (!active) {
				return 0f;
			}
			float lean = 0f;
			Vector3f at = new Vector3f();
			for (int side = -1; side <= 1; side += 2) {
				for (int y = 2; y <= 12; y += 2) {
					// samt Jacke, ab der Hüfte samt Gürtel
					point(0f, 12f, side * (y < 10 ? 4.3f : 4.8f), y, y < 10 ? 2.3f : 2.9f, at);
					lean = Math.max(lean, behind(at));
				}
				lean = Math.max(lean, behind(other.transformPosition(side * 4f, 16f, 2f, at)));
			}
			return lean;
		}

		private static float behind(Vector3f at) {
			return at.y < 1f ? 0f : (float) Math.atan2(at.z - CAPE, at.y);
		}

		/** Dreht die Haupthälfte um den Knickpunkt. */
		private void about(Matrix4f turn) {
			main.translation(centerX, part.joint, 0f).mul(turn).translate(-centerX, -part.joint, 0f);
			main.invertAffine(other);
		}

		/** Der Schnitt liegt auf der Winkelhalbierenden zwischen beiden Hälften. */
		private void slope(Matrix4f back) {
			float up = 1f + back.m11();
			slopeX = -back.m10() / up;
			slopeZ = -back.m12() / up;
		}

		private float jointAt(float x, float z) {
			return part.joint + slopeX * (x - centerX) + slopeZ * z;
		}

		/**
		 * Wohin ein Punkt eines Würfels kommt, der von {@code top} bis {@code bottom} reicht (auch zweite Lage und Rüstung): die Enden
		 * liegen starr an ihrer Hälfte, dazwischen läuft jede Kante gerade bis zum Knick. Dort steht das Bild fest.
		 */
		public Vector3f point(float top, float bottom, float x, float y, float z, Vector3f out) {
			if (!active) {
				return out.set(x, y, z);
			}
			float joint = part.joint;
			if (top >= joint || bottom <= joint) {
				// reicht nicht über den Knick: bleibt ganz an seiner Hälfte
				return top >= joint == torso() ? other.transformPosition(x, y, z, out) : out.set(x, y, z);
			}
			boolean below = y > joint;
			if (torso()) {
				if (below) {
					other.transformPosition(x, bottom, z, out);
					return ring(2 * SLICES, top, 1f, x, z, (y - joint) / (bottom - joint), out);
				}
				float at = (y - top) / (joint - top) * SLICES;
				int slice = Math.max(0, Math.min(SLICES - 1, (int) Math.floor(at)));
				ring(2 * (slice + 1), top, (slice + 1f) / SLICES, x, z, 0f, out);
				return ring(2 * slice, top, (float) slice / SLICES, x, z, at - slice, out);
			}
			float knee = jointAt(x, z);
			if (below) {
				return out.set(x, knee + (bottom - knee) * (y - joint) / (bottom - joint), z);
			}
			float share = (y - top) / (joint - top);
			other.transformPosition(x, top, z, out);
			return out.set(out.x + (x - out.x) * share, out.y + (knee - out.y) * share, out.z + (z - out.z) * share);
		}

		/** Mischt den Punkt auf einem Ring ({@code down}: Anteil des Wegs zur Taille) mit {@code out}, Anteil {@code share} von {@code out}. */
		private Vector3f ring(int turn, float top, float down, float x, float z, float share, Vector3f out) {
			float rx = ringCos[turn] * x + ringSin[turn] * z;
			float ry = top + (jointAt(x, z) - top) * down;
			float rz = ringCos[turn] * z - ringSin[turn] * x;
			return out.set(rx + (out.x - rx) * share, ry + (out.y - ry) * share, rz + (out.z - rz) * share);
		}

		/** Dreht die Normale einer Fläche mit, deren Mitte im Würfel auf der Höhe {@code y} liegt. */
		public Vector3f normal(float top, float y, float x, float ny, float z, Vector3f out) {
			if (!active) {
				return out.set(x, ny, z);
			}
			boolean below = y > part.joint;
			if (below == torso()) {
				return other.transformDirection(x, ny, z, out);
			}
			if (!torso()) {
				return out.set(x, ny, z);
			}
			// Mitte der Scheibe: die ungeraden Einträge
			int turn = 2 * Math.max(0, Math.min(SLICES - 1, (int) Math.floor((y - top) / (part.joint - top) * SLICES))) + 1;
			return out.set(ringCos[turn] * x + ringSin[turn] * z, ny, ringCos[turn] * z - ringSin[turn] * x);
		}
	}
}
