package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
//? if <26.2
import net.minecraft.client.renderer.MultiBufferSource;
//? if >=1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Durchsichtige Flächen in der Welt (Füllung des Block-Umrisses): Minecrafts „debug quads“
 * (Position + Farbe, mit Tiefentest, ohne Rückseiten-Auslese). Bis 26.1 direkt in den Puffer, ab 26.2
 * eingereicht – wie {@link WorldLines}.
 */
public final class WorldQuads {
	//? if >=1.21.11 {
	private static final RenderType TYPE = RenderTypes.debugQuads();
	//?} else
	/*private static final RenderType TYPE = RenderType.debugQuads();*/

	private WorldQuads() {}

	/** Füllt alle sechs Seiten einer Box (Weltkoordinaten). */
	public static void box(WorldContext context, AABB box, int argb) {
		draw(context, box, null, argb);
	}

	/** Füllt nur eine Seite einer Box (Weltkoordinaten). */
	public static void face(WorldContext context, AABB box, Direction side, int argb) {
		draw(context, box, side, argb);
	}

	/** Zuletzt gefüllte Form: ihre Boxen (je 6 Werte, relativ zum Block) und welche Seiten innen liegen. */
	private static VoxelShape lastShape;
	private static double[] lastBoxes = new double[0];
	private static boolean[] lastHidden = new boolean[0];

	/**
	 * Füllt eine Form an einer Blockposition, um {@code grow} vergrößert: alle Teil-Boxen in einem Zug, ohne
	 * die Seiten, die ganz an einer anderen Teil-Box anliegen (sonst wären innen dunklere Flächen zu sehen).
	 */
	public static void shape(WorldContext context, BlockPos pos, VoxelShape shape, double grow, int argb) {
		if (shape != lastShape) {
			java.util.List<AABB> parts = shape.toAabbs();
			double[] boxes = new double[parts.size() * 6];
			for (int i = 0; i < parts.size(); i++) {
				AABB b = parts.get(i);
				System.arraycopy(new double[] {b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ}, 0, boxes, i * 6, 6);
			}
			lastHidden = hiddenFaces(boxes);
			lastBoxes = boxes;
			lastShape = shape;
		}
		double[] boxes = lastBoxes;
		boolean[] hidden = lastHidden;
		Vec3 cam = Minecraft.getInstance().gameRenderer.getMainCamera().position();
		double ox = pos.getX() - cam.x;
		double oy = pos.getY() - cam.y;
		double oz = pos.getZ() - cam.z;
		//? if >=26.2 {
		/*context.submits().submitCustomGeometry(context.matrices(), TYPE, (pose, buffer) -> emitAll(pose, buffer, boxes, hidden, ox, oy, oz, grow, argb));
		*///?} else {
		emitAll(context.matrices().last(), context.consumers().getBuffer(TYPE), boxes, hidden, ox, oy, oz, grow, argb);
		if (context.consumers() instanceof MultiBufferSource.BufferSource source) {
			source.endBatch(TYPE);
		}
		//?}
	}

	/** Reihenfolge der Seiten in {@code hidden}: WEST, EAST, DOWN, UP, NORTH, SOUTH. */
	private static final Direction[] SIDES = {Direction.WEST, Direction.EAST, Direction.DOWN, Direction.UP, Direction.NORTH, Direction.SOUTH};

	private static boolean[] hiddenFaces(double[] b) {
		int n = b.length / 6;
		boolean[] hidden = new boolean[n * 6];
		for (int i = 0; i < n; i++) {
			for (int side = 0; side < 6; side++) {
				int axis = side / 2; // 0 = x, 1 = y, 2 = z
				boolean max = side % 2 == 1;
				double plane = b[i * 6 + (max ? 3 : 0) + axis];
				for (int j = 0; j < n && !hidden[i * 6 + side]; j++) {
					if (j == i) {
						continue;
					}
					double other = b[j * 6 + (max ? 0 : 3) + axis];
					if (Math.abs(other - plane) > 1.0E-7) {
						continue;
					}
					boolean covers = true;
					for (int a = 0; a < 3 && covers; a++) {
						if (a != axis) {
							covers = b[j * 6 + a] <= b[i * 6 + a] + 1.0E-7 && b[j * 6 + 3 + a] >= b[i * 6 + 3 + a] - 1.0E-7;
						}
					}
					hidden[i * 6 + side] = covers;
				}
			}
		}
		return hidden;
	}

	private static void emitAll(PoseStack.Pose pose, VertexConsumer buffer, double[] boxes, boolean[] hidden,
		double ox, double oy, double oz, double grow, int argb) {
		for (int i = 0; i < boxes.length / 6; i++) {
			int k = i * 6;
			float x0 = (float) (ox + boxes[k] - grow);
			float y0 = (float) (oy + boxes[k + 1] - grow);
			float z0 = (float) (oz + boxes[k + 2] - grow);
			float x1 = (float) (ox + boxes[k + 3] + grow);
			float y1 = (float) (oy + boxes[k + 4] + grow);
			float z1 = (float) (oz + boxes[k + 5] + grow);
			for (int side = 0; side < 6; side++) {
				if (!hidden[k + side]) {
					emit(pose, buffer, x0, y0, z0, x1, y1, z1, SIDES[side], argb);
				}
			}
		}
	}

	private static void draw(WorldContext context, AABB box, Direction only, int argb) {
		Vec3 cam = Minecraft.getInstance().gameRenderer.getMainCamera().position();
		float x0 = (float) (box.minX - cam.x);
		float y0 = (float) (box.minY - cam.y);
		float z0 = (float) (box.minZ - cam.z);
		float x1 = (float) (box.maxX - cam.x);
		float y1 = (float) (box.maxY - cam.y);
		float z1 = (float) (box.maxZ - cam.z);
		//? if >=26.2 {
		/*context.submits().submitCustomGeometry(context.matrices(), TYPE, (pose, buffer) -> emit(pose, buffer, x0, y0, z0, x1, y1, z1, only, argb));
		*///?} else {
		emit(context.matrices().last(), context.consumers().getBuffer(TYPE), x0, y0, z0, x1, y1, z1, only, argb);
		if (context.consumers() instanceof MultiBufferSource.BufferSource source) {
			source.endBatch(TYPE);
		}
		//?}
	}

	private static void emit(PoseStack.Pose pose, VertexConsumer buffer, float x0, float y0, float z0, float x1, float y1, float z1,
		Direction only, int argb) {
		if (only == null || only == Direction.WEST) {
			quad(pose, buffer, argb, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
		}
		if (only == null || only == Direction.EAST) {
			quad(pose, buffer, argb, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
		}
		if (only == null || only == Direction.DOWN) {
			quad(pose, buffer, argb, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
		}
		if (only == null || only == Direction.UP) {
			quad(pose, buffer, argb, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
		}
		if (only == null || only == Direction.NORTH) {
			quad(pose, buffer, argb, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
		}
		if (only == null || only == Direction.SOUTH) {
			quad(pose, buffer, argb, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
		}
	}

	private static void quad(PoseStack.Pose pose, VertexConsumer buffer, int argb, float... c) {
		for (int i = 0; i < 4; i++) {
			buffer.addVertex(pose, c[i * 3], c[i * 3 + 1], c[i * 3 + 2]).setColor(argb);
		}
	}
}
