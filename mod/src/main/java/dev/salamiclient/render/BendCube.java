package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.salamiclient.emotes.Joints;
import dev.salamiclient.mixin.CubeAccessor;
import dev.salamiclient.mixin.ModelPartAccessor;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.core.Direction;
import org.jetbrains.annotations.Nullable;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;

/**
 * Hülle um einen Würfel des Spielermodells, der sich am Gelenk biegen kann. Gestreckt zeichnet der Würfel von Minecraft (oder
 * Sodium) selbst; gebogen zeichnet die Hülle ihn geteilt am Knick und beim Rumpf an seinen Ringen.
 */
public final class BendCube extends ModelPart.Cube implements BentFaces.Shape {
	private final ModelPart.Cube straight;
	private final Joints.Bend bend;
	private final float top;
	private final float bottom;
	private final BentFaces faces;

	private BendCube(ModelPart.Cube straight, Joints.Bend bend) {
		super(0, 0, straight.minX, straight.minY, straight.minZ, straight.maxX - straight.minX, straight.maxY - straight.minY,
			straight.maxZ - straight.minZ, 0f, 0f, 0f, false, 64f, 64f, EnumSet.noneOf(Direction.class));
		((CubeAccessor) (Object) this).salami$setPolygons(straight.polygons);
		this.straight = straight;
		this.bend = bend;
		float[] ends = BentFaces.ends(straight);
		top = ends[0];
		bottom = ends[1];
		faces = new BentFaces(straight, rows());
	}

	/** Legt die Hülle um alle Würfel des Teils. */
	public static void wrap(ModelPart part, Joints.Bend bend) {
		ModelPartAccessor access = (ModelPartAccessor) (Object) part;
		List<ModelPart.Cube> cubes = new ArrayList<>(access.salami$cubes().size());
		for (ModelPart.Cube cube : access.salami$cubes()) {
			cubes.add(new BendCube(cube instanceof BendCube bent ? bent.straight : cube, bend));
		}
		access.salami$setCubes(List.copyOf(cubes));
	}

	/** Die Hülle eines gerade gebogenen Teils, sonst {@code null}. */
	static @Nullable BendCube bentIn(ModelPart part) {
		List<ModelPart.Cube> cubes = ((ModelPartAccessor) (Object) part).salami$cubes();
		return !cubes.isEmpty() && cubes.get(0) instanceof BendCube cube && cube.bend.active() ? cube : null;
	}

	/**
	 * Steckt etwas (ein Pfeil) im Würfel an der Stelle {@code (x, y, z)} (Blöcke, im geraden Teil), steckt es danach an derselben Stelle
	 * des gebogenen und dreht sich mit dessen Hälfte.
	 */
	public void stick(PoseStack poseStack, float x, float y, float z) {
		Vector3f at = new Vector3f(x, y, z).mul(16f);
		boolean other = bend.active() && bend.onOther(at.y);
		point(at);
		poseStack.translate(at.x / 16f, at.y / 16f, at.z / 16f);
		if (other) {
			poseStack.mulPose(bend.other.getNormalizedRotation(new Quaternionf()));
		}
	}

	@Override
	public void compile(PoseStack.Pose pose, VertexConsumer buffer, int light, int overlay, int color) {
		if (bend.active()) {
			faces.draw(this, pose, buffer, light, overlay, color);
		} else {
			straight.compile(pose, buffer, light, overlay, color);
		}
	}

	@Override
	public void point(Vector3f v) {
		bend.point(top, bottom, v.x, v.y, v.z, v);
	}

	@Override
	public void normal(float height, Vector3f v) {
		bend.normal(top, height, v.x, v.y, v.z, v);
	}

	/** Höhen, an denen die Seiten geteilt werden. */
	private float[] rows() {
		float joint = bend.joint();
		if (joint <= top || joint >= bottom) {
			return new float[] {top, bottom};
		}
		int slices = bend.torso() ? Joints.SLICES : 1;
		float[] rows = new float[slices + 2];
		for (int i = 0; i < slices; i++) {
			rows[i] = top + (joint - top) * i / slices;
		}
		rows[slices] = joint;
		rows[slices + 1] = bottom;
		return rows;
	}
}
