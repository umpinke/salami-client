package dev.salamiclient.gametest;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.emotes.Joints;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

/**
 * Vergleicht {@link Joints} mit den Prüfwerten der Vorlage ({@code scripts/emotes/gelenk-pruefwerte.json}), an denen auch Launcher
 * und Handy-App gemessen werden. Braucht kein Minecraft.
 */
final class JointValues {
	private static final float TOLERANCE = 2e-3f;

	private int compared;
	private float worst;

	private JointValues() {}

	/** Wie viele Zahlen verglichen wurden und die größte Abweichung; wirft, wenn eine zu groß ist. */
	static String check(Path file) throws IOException {
		JsonObject values = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
		JointValues test = new JointValues();
		for (JsonElement limb : values.getAsJsonArray("limbs")) {
			test.limb(limb.getAsJsonObject());
		}
		for (JsonElement waist : values.getAsJsonArray("waist")) {
			test.waist(waist.getAsJsonObject());
		}
		return test.compared + " values, worst " + test.worst;
	}

	private void limb(JsonObject json) {
		Joints.Part part = Joints.Part.valueOf(json.get("part").getAsString().toUpperCase(Locale.ROOT));
		float[] rot = floats(json.getAsJsonArray("rot"));
		JsonElement raw = json.get("bend");
		float angle = raw.isJsonArray() ? raw.getAsJsonArray().get(0).getAsFloat() : raw.getAsFloat();
		float direction = raw.isJsonArray() ? raw.getAsJsonArray().get(1).getAsFloat() : 0f;
		float[] vector = new float[2];
		Joints.vector(part, angle, direction, vector, 0);
		String where = json.get("part").getAsString() + " " + json.get("rot") + " bend " + raw;
		same(where + " vector", floats(json.getAsJsonArray("vector")), vector);
		Joints.Bend bend = Joints.straight(false)[part.ordinal()];
		bend.limb((float) Math.toRadians(vector[0]), (float) Math.toRadians(vector[1]));
		Matrix4f pose = new Matrix4f().translation(part.x, part.y, 0f)
			.rotateZYX((float) Math.toRadians(rot[2]), (float) Math.toRadians(rot[1]), (float) Math.toRadians(rot[0])).mul(bend.main);
		pose(where, json, pose, bend);
		boolean arm = part == Joints.Part.RIGHT_ARM || part == Joints.Part.LEFT_ARM;
		float left = part == Joints.Part.RIGHT_ARM ? -3f : arm ? -1f : -2f;
		mesh(where, json, bend, left, arm ? -2f : 0f, left + 4f);
	}

	private void waist(JsonObject json) {
		float[] rot = floats(json.getAsJsonArray("rot"));
		Joints.Bend bend = Joints.straight(false)[Joints.Part.BODY.ordinal()];
		bend.waist((float) Math.toRadians(rot[0]), (float) Math.toRadians(rot[1]), (float) Math.toRadians(rot[2]));
		String where = "waist " + json.get("rot");
		pose(where, json, new Matrix4f(bend.main), bend);
		mesh(where, json, bend, -4f, 0f, 4f);
	}

	private void pose(String where, JsonObject json, Matrix4f pose, Joints.Bend bend) {
		same(where + " pose", floats(json.getAsJsonArray("pose")), flat(pose));
		same(where + " other", floats(json.getAsJsonArray("other")), flat(bend.other));
		// als Winkel in ein Modellteil und zurück
		float[] angles = new float[3];
		Joints.angles(pose, angles);
		same(where + " angles", flat(pose), flat(new Matrix4f().translation(pose.m30(), pose.m31(), pose.m32()).rotateZYX(angles[2], angles[1], angles[0])));
	}

	private void mesh(String where, JsonObject json, Joints.Bend bend, float left, float top, float right) {
		for (JsonElement element : json.getAsJsonArray("mesh")) {
			JsonObject face = element.getAsJsonObject();
			String side = face.get("side").getAsString();
			float[][] edge = switch (side) {
				case "front" -> new float[][] {{left, -2f}, {right, -2f}};
				case "right" -> new float[][] {{left, 2f}, {left, -2f}};
				case "back" -> new float[][] {{right, 2f}, {left, 2f}};
				default -> new float[][] {{right, -2f}, {right, 2f}};
			};
			float[] v = floats(face.getAsJsonArray("v"));
			for (int i = 0; i < 4; i++) {
				float[] at = edge[i == 0 || i == 3 ? 0 : 1];
				Vector3f got = bend.point(top, top + 12f, at[0], top + v[i < 2 ? 0 : 1], at[1], new Vector3f());
				same(where + " " + side + " " + face.get("half") + " corner " + i, floats(face.getAsJsonArray("corners").get(i).getAsJsonArray()),
					new float[] {got.x, got.y, got.z});
			}
		}
	}

	private void same(String what, float[] expected, float[] got) {
		for (int i = 0; i < expected.length; i++) {
			float off = Math.abs(expected[i] - got[i]);
			compared++;
			worst = Math.max(worst, off);
			if (!(off <= TOLERANCE)) {
				throw new AssertionError("Joints: " + what + " [" + i + "] is " + got[i] + " instead of " + expected[i]);
			}
		}
	}

	/** Zeilenweise Drehung, dann Verschiebung. */
	private static float[] flat(Matrix4f m) {
		return new float[] {m.m00(), m.m10(), m.m20(), m.m01(), m.m11(), m.m21(), m.m02(), m.m12(), m.m22(), m.m30(), m.m31(), m.m32()};
	}

	private static float[] floats(JsonArray array) {
		float[] values = new float[array.size()];
		for (int i = 0; i < values.length; i++) {
			values[i] = array.get(i).getAsFloat();
		}
		return values;
	}
}
