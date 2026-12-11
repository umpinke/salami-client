package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
//? if <26.2
import net.minecraft.client.renderer.MultiBufferSource;
//? if >=1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.core.Direction;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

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
