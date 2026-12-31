package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.model.geom.ModelPart;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Flächen eines Würfels, in kleine Vierecke geteilt, die sich beim Zeichnen verbiegen lassen. */
final class BentFaces {
	/** Werte je Fläche: Bildstelle (u, v) der vier Ecken, Normale, Höhe der Mitte. */
	private static final int FACE = 4 * 2 + 4;
	private static final int NORMAL = 4 * 2;

	/** Wohin Punkte und Normalen kommen; Ergebnis in {@code v}. */
	interface Shape {
		void point(Vector3f v);

		/** {@code height}: Höhe der Mitte der Fläche im geraden Würfel. */
		void normal(float height, Vector3f v);
	}

	private float[] faces = new float[FACE * 32];
	private int count;
	/** Je Fläche, welche vier {@link #points} (x, y, z in Pixeln) ihre Ecken sind. Nachbarn teilen sie: weniger zu rechnen, keine Ritzen. */
	private int[] corners = new int[4 * 32];
	private float[] points = new float[3 * 32];
	/** Die Punkte dort, wo sie gerade gezeichnet werden. */
	private final float[] placed;

	/**
	 * Teilt die Flächen des Würfels: Deckel und Boden bleiben ganz, eine Seite bekommt Streifen von einem Bildpunkt Breite – sonst
	 * knickt das Bild an der Diagonale der Flächen – und Schnitte auf den Höhen {@code rows} (von oben nach unten, samt den Enden).
	 */
	BentFaces(ModelPart.Cube cube, float[] rows) {
		Map<List<Integer>, Integer> known = new HashMap<>();
		for (ModelPart.Polygon polygon : cube.polygons) {
			ModelPart.Vertex[] v = polygon.vertices();
			if (v.length != 4 || Math.abs(polygon.normal().y()) > 0.5f || v[0].y() != v[1].y() || v[2].y() != v[3].y()) {
				add(known, polygon, 0f, 1f, 0f, 1f);
				continue;
			}
			// zwischen der ersten und zweiten Ecke liegt die Breite, von der ersten zur vierten geht es hinauf oder hinunter
			int columns = Math.max(1, Math.round(Math.abs(polygon.normal().x()) > 0.5f ? cube.maxZ - cube.minZ : cube.maxX - cube.minX));
			float from = v[0].y();
			float way = v[3].y() - from;
			for (int i = 0; i + 1 < rows.length; i++) {
				float a = (rows[i] - from) / way;
				float b = (rows[i + 1] - from) / way;
				for (int k = 0; k < columns; k++) {
					add(known, polygon, (float) k / columns, (k + 1f) / columns, Math.min(a, b), Math.max(a, b));
				}
			}
		}
		faces = Arrays.copyOf(faces, count * FACE);
		corners = Arrays.copyOf(corners, count * 4);
		points = Arrays.copyOf(points, known.size() * 3);
		placed = new float[points.length];
	}

	/** Ober- und Unterkante eines Würfels samt Zugabe (zweite Lage, Rüstung), die in {@code minY} und {@code maxY} fehlt. */
	static float[] ends(ModelPart.Cube cube) {
		float top = Float.MAX_VALUE;
		float bottom = -Float.MAX_VALUE;
		for (ModelPart.Polygon polygon : cube.polygons) {
			for (ModelPart.Vertex vertex : polygon.vertices()) {
				top = Math.min(top, vertex.y());
				bottom = Math.max(bottom, vertex.y());
			}
		}
		return new float[] {top, bottom};
	}

	void draw(Shape shape, PoseStack.Pose pose, VertexConsumer buffer, int light, int overlay, int color) {
		Matrix4f matrix = pose.pose();
		Vector3f v = new Vector3f();
		for (int p = 0; p < points.length; p += 3) {
			shape.point(v.set(points[p], points[p + 1], points[p + 2]));
			matrix.transformPosition(v.div(16f));
			placed[p] = v.x;
			placed[p + 1] = v.y;
			placed[p + 2] = v.z;
		}
		int last = -1;
		for (int face = 0; face < count; face++) {
			int o = face * FACE;
			int n = o + NORMAL;
			// die Streifen einer Reihe haben alle dieselbe Normale
			if (last < 0 || !Arrays.equals(faces, n, n + 4, faces, last, last + 4)) {
				shape.normal(faces[n + 3], v.set(faces[n], faces[n + 1], faces[n + 2]));
				pose.transformNormal(v.x, v.y, v.z, v);
				last = n;
			}
			for (int c = 0; c < 4; c++) {
				int p = corners[face * 4 + c];
				buffer.addVertex(placed[p], placed[p + 1], placed[p + 2], color, faces[o + c * 2], faces[o + c * 2 + 1], overlay, light, v.x, v.y, v.z);
			}
		}
	}

	/** Ausschnitt einer Fläche: Anteile {@code s} von der ersten zur zweiten Ecke, {@code t} von der ersten zur vierten. */
	private void add(Map<List<Integer>, Integer> known, ModelPart.Polygon polygon, float s0, float s1, float t0, float t1) {
		if ((count + 1) * FACE > faces.length) {
			faces = Arrays.copyOf(faces, faces.length * 2);
			corners = Arrays.copyOf(corners, corners.length * 2);
		}
		ModelPart.Vertex[] v = polygon.vertices();
		int face = count++;
		corner(known, face, 0, v, s0, t0);
		corner(known, face, 1, v, s1, t0);
		corner(known, face, 2, v, s1, t1);
		corner(known, face, 3, v, s0, t1);
		int n = face * FACE + NORMAL;
		faces[n] = polygon.normal().x();
		faces[n + 1] = polygon.normal().y();
		faces[n + 2] = polygon.normal().z();
		faces[n + 3] = (points[corners[face * 4] + 1] + points[corners[face * 4 + 2] + 1]) / 2f;
	}

	private void corner(Map<List<Integer>, Integer> known, int face, int corner, ModelPart.Vertex[] v, float s, float t) {
		float x = mix(v[0].x(), v[1].x(), v[2].x(), v[3].x(), s, t);
		float y = mix(v[0].y(), v[1].y(), v[2].y(), v[3].y(), s, t);
		float z = mix(v[0].z(), v[1].z(), v[2].z(), v[3].z(), s, t);
		List<Integer> place = List.of(Math.round(x * 1024f), Math.round(y * 1024f), Math.round(z * 1024f));
		Integer point = known.get(place);
		if (point == null) {
			point = known.size() * 3;
			known.put(place, point);
			if (point == points.length) {
				points = Arrays.copyOf(points, points.length * 2);
			}
			points[point] = x;
			points[point + 1] = y;
			points[point + 2] = z;
		}
		corners[face * 4 + corner] = point;
		faces[face * FACE + corner * 2] = mix(v[0].u(), v[1].u(), v[2].u(), v[3].u(), s, t);
		faces[face * FACE + corner * 2 + 1] = mix(v[0].v(), v[1].v(), v[2].v(), v[3].v(), s, t);
	}

	private static float mix(float a, float b, float c, float d, float s, float t) {
		float near = a + (b - a) * s;
		return near + (d + (c - d) * s - near) * t;
	}
}
