package dev.salamiclient.render;

import com.mojang.blaze3d.pipeline.RenderPipeline;
//? if >=26.1 {
/*import com.mojang.blaze3d.pipeline.DepthStencilState;
import com.mojang.blaze3d.platform.CompareOp;
*///?} else
import com.mojang.blaze3d.platform.DepthTestFunction;
//? if >=26.3
/*import com.mojang.renderpearl.api.pipeline.ColorTargetState;*/
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.salamiclient.SalamiClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.RenderPipelines;
//? if <26.2 {
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.ShapeRenderer;
//?}
//? if >=1.21.11 {
import net.minecraft.client.renderer.rendertype.LayeringTransform;
import net.minecraft.client.renderer.rendertype.RenderSetup;
import net.minecraft.client.renderer.rendertype.RenderTypes;
//?} else {
/*import net.minecraft.client.renderer.RenderStateShard;
import java.util.HashMap;
import java.util.Map;
import java.util.OptionalDouble;
*///?}
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;
import org.joml.Vector3fc;

/**
 * Linien in der Welt (Block-Umrisse, ESP-Boxen).
 *
 * <p>{@link #VISIBLE}: normale Tiefenprüfung (verdeckt hinter Blöcken).
 * {@link #THROUGH_WALLS}: eigene Pipeline ohne Tiefentest – sichtbar durch Wände.
 *
 * <p>Bis 26.1 gehen die Linien sofort in einen Puffer ({@link #flush} zeichnet ihn); ab 26.2
 * werden sie eingereicht und von Minecraft später im selben Frame gezeichnet.
 */
public final class WorldLines {
	//? if >=26.4 {
	/*// ab 26.4 baut Minecraft seine Linien-Pipelines aus Varianten: dieselbe wie „solid“, nur ohne Tiefentest
	private static final RenderPipeline NO_DEPTH_PIPELINE = RenderPipelines.lines(new RenderPipelines.LinesParameters(
		new net.minecraft.client.renderer.pipeline.variant.LineRenderPipelineVariant(
			"salami_through_walls", ColorTargetState.DEFAULT, new DepthStencilState(CompareOp.ALWAYS_PASS, false), false),
		null));
	*///?} else {
	private static final RenderPipeline NO_DEPTH_PIPELINE = RenderPipelines.register(
		RenderPipeline.builder(RenderPipelines.LINES_SNIPPET)
			.withLocation(Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "pipeline/lines_through_walls"))
			//? if >=26.3
			/*.withColorTargetState(ColorTargetState.DEFAULT)*/
			//? if >=26.1 {
			/*.withDepthStencilState(new DepthStencilState(CompareOp.ALWAYS_PASS, false))
			*///?} else
			.withDepthTestFunction(DepthTestFunction.NO_DEPTH_TEST)
			.build());
	//?}

	//? if >=1.21.11 {
	public static final RenderType VISIBLE = RenderTypes.lines();
	public static final RenderType THROUGH_WALLS = RenderType.create(
		"salami_lines_through_walls",
		//? if >=26.4 {
		/*RenderSetup.nonOitBuilder(NO_DEPTH_PIPELINE).setLayeringTransform(LayeringTransform.VIEW_OFFSET_Z_LAYERING).createRenderSetup());
		*///?} else
		RenderSetup.builder(NO_DEPTH_PIPELINE).setLayeringTransform(LayeringTransform.VIEW_OFFSET_Z_LAYERING).createRenderSetup());
	//?} else {
	/*public static final RenderType VISIBLE = RenderType.lines();
	public static final RenderType THROUGH_WALLS = linesType("salami_lines_through_walls", NO_DEPTH_PIPELINE, OptionalDouble.empty());

	// Bis 1.21.10 ist die Linienbreite eine Eigenschaft des RenderType (nicht der Ecke):
	// pro Basistyp und Breite eine eigene Variante.
	private static final Map<RenderType, Map<Float, RenderType>> WIDTHS = new HashMap<>();

	private static RenderType linesType(String name, RenderPipeline pipeline, OptionalDouble width) {
		return RenderType.create(name, 1536, pipeline, RenderType.CompositeState.builder()
			.setLineState(new RenderStateShard.LineStateShard(width))
			.setLayeringState(RenderStateShard.VIEW_OFFSET_Z_LAYERING)
			.setOutputState(RenderStateShard.ITEM_ENTITY_TARGET)
			.createCompositeState(false));
	}

	private static RenderType withWidth(RenderType type, float width) {
		return WIDTHS.computeIfAbsent(type, t -> new HashMap<>()).computeIfAbsent(width, w -> {
			boolean throughWalls = type == THROUGH_WALLS;
			return linesType((throughWalls ? "salami_lines_through_walls_" : "salami_lines_") + w,
				throughWalls ? NO_DEPTH_PIPELINE : RenderPipelines.LINES, OptionalDouble.of(w));
		});
	}
	*///?}

	private WorldLines() {}

	/** Lädt die Klasse (und registriert damit die Pipeline) schon beim Start. */
	public static void init() {}

	/** Zeichnet Linien selbst (Koordinaten relativ zur Kamera, siehe {@link #line}). */
	@FunctionalInterface
	public interface LineDrawer {
		void draw(VertexConsumer lines, PoseStack.Pose pose);
	}

	/** Viele Linien eines Typs in derselben Breite, z. B. Markierungen auf dem Boden. */
	public static void lines(WorldContext context, RenderType type, float width, LineDrawer drawer) {
		//? if >=26.2 {
		/*long submitted = frame;
		context.submits().submitCustomGeometry(context.matrices(), type, (pose, lines) -> {
			if (frame != submitted) {
				lateDraws++;
			}
			drawer.draw(lines, pose);
		});
		*///?} else
		drawer.draw(buffer(context.consumers(), type, width), context.matrices().last());
	}

	/** Laufende Nummer des Weltbilds (ab 26.2 gezählt, siehe {@link #frameStart()}). */
	private static long frame;
	private static int lateDraws;

	/** Beginn eines Weltbilds (aus {@code SalamiClient}). */
	public static void frameStart() {
		frame++;
	}

	/**
	 * Für Tests: wie oft eingereichte Linien erst in einem späteren Bild gezeichnet wurden. Das darf nicht
	 * vorkommen – die Koordinaten sind relativ zur Kamera und lägen beim Laufen neben ihrem Block.
	 */
	public static int lateDraws() {
		return lateDraws;
	}

	/** Für Tests: gezählte Weltbilder (bleibt bis 26.1 bei 0). */
	public static long frames() {
		return frame;
	}

	/** Zeichnet den Umriss einer Form an einer Blockposition. */
	public static void shape(WorldContext context, RenderType type, BlockPos pos, VoxelShape shape, int argb, float width) {
		Vec3 cam = camera();
		//? if >=26.2 {
		/*PoseStack pose = context.matrices();
		pose.pushPose();
		pose.translate(pos.getX() - cam.x, pos.getY() - cam.y, pos.getZ() - cam.z);
		context.submits().submitShapeOutline(pose, shape, type, argb, width, false);
		pose.popPose();
		*///?} else if >=1.21.11 {
		ShapeRenderer.renderShape(context.matrices(), context.consumers().getBuffer(type), shape,
			pos.getX() - cam.x, pos.getY() - cam.y, pos.getZ() - cam.z, argb, width);
		//?} else
		/*ShapeRenderer.renderShape(context.matrices(), buffer(context.consumers(), type, width), shape, pos.getX() - cam.x, pos.getY() - cam.y, pos.getZ() - cam.z, argb);*/
	}

	/** Farbe einer Kante: {@code index} von {@code count} Kanten (für Verläufe um den Block). */
	@FunctionalInterface
	public interface EdgeColor {
		int argb(int index, int count);
	}

	/**
	 * Zeichnet die Kanten einer Form einzeln – jede Kante mit eigener Farbe (z. B. ein Regenbogen, der um
	 * den Block läuft). {@code grow} schiebt die Kanten vom Mittelpunkt der Form weg (gegen Flackern).
	 */
	public static void edges(WorldContext context, RenderType type, BlockPos pos, VoxelShape shape, float width, double grow, EdgeColor color) {
		Vec3 cam = camera();
		double[] list = edgesOf(shape);
		if (list.length == 0) {
			return;
		}
		AABB bounds = shape.bounds();
		Vec3 center = bounds.getCenter();
		double ox = pos.getX() - cam.x;
		double oy = pos.getY() - cam.y;
		double oz = pos.getZ() - cam.z;
		int count = list.length / 6;
		lines(context, type, width, (lines, last) -> {
			for (int i = 0; i < count; i++) {
				int e = i * 6;
				float ax = (float) (ox + push(list[e], center.x, bounds.minX, bounds.maxX, grow));
				float ay = (float) (oy + push(list[e + 1], center.y, bounds.minY, bounds.maxY, grow));
				float az = (float) (oz + push(list[e + 2], center.z, bounds.minZ, bounds.maxZ, grow));
				float bx = (float) (ox + push(list[e + 3], center.x, bounds.minX, bounds.maxX, grow));
				float by = (float) (oy + push(list[e + 4], center.y, bounds.minY, bounds.maxY, grow));
				float bz = (float) (oz + push(list[e + 5], center.z, bounds.minZ, bounds.maxZ, grow));
				float dx = bx - ax;
				float dy = by - ay;
				float dz = bz - az;
				float len = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
				if (len < 1.0E-6F) {
					continue;
				}
				line(lines, last, ax, ay, az, bx, by, bz, dx / len, dy / len, dz / len, color.argb(i, count), width);
			}
		});
	}

	/** Zuletzt benutzte Form und ihre Kanten (je 6 Werte): der anvisierte Block wechselt selten. */
	private static VoxelShape edgeShape;
	private static double[] edgeList = new double[0];

	private static double[] edgesOf(VoxelShape shape) {
		if (shape != edgeShape) {
			java.util.List<double[]> list = new java.util.ArrayList<>();
			shape.forAllEdges((ax, ay, az, bx, by, bz) -> list.add(new double[] {ax, ay, az, bx, by, bz}));
			double[] flat = new double[list.size() * 6];
			for (int i = 0; i < list.size(); i++) {
				System.arraycopy(list.get(i), 0, flat, i * 6, 6);
			}
			edgeList = flat;
			edgeShape = shape;
		}
		return edgeList;
	}

	/** Koordinate auf dem Rand der Box um {@code grow} nach außen schieben. */
	private static double push(double v, double center, double min, double max, double grow) {
		if (grow <= 0) {
			return v;
		}
		if (Math.abs(v - min) < 1.0E-6) {
			return v - grow;
		}
		if (Math.abs(v - max) < 1.0E-6) {
			return v + grow;
		}
		return v < center ? v - grow : v + grow;
	}

	/**
	 * Zeichnet den Rahmen einer Box in Weltkoordinaten (z. B. eine Entity-Hitbox) – direkt als
	 * 12 Kanten, ohne pro Aufruf eine Form zu bauen (läuft für viele Boxen in jedem Frame).
	 */
	public static void box(WorldContext context, RenderType type, AABB box, int argb, float width) {
		Vec3 cam = camera();
		float x0 = (float) (box.minX - cam.x);
		float y0 = (float) (box.minY - cam.y);
		float z0 = (float) (box.minZ - cam.z);
		float x1 = (float) (box.maxX - cam.x);
		float y1 = (float) (box.maxY - cam.y);
		float z1 = (float) (box.maxZ - cam.z);
		lines(context, type, width, (lines, last) -> {
			// entlang x
			line(lines, last, x0, y0, z0, x1, y0, z0, 1, 0, 0, argb, width);
			line(lines, last, x0, y1, z0, x1, y1, z0, 1, 0, 0, argb, width);
			line(lines, last, x0, y0, z1, x1, y0, z1, 1, 0, 0, argb, width);
			line(lines, last, x0, y1, z1, x1, y1, z1, 1, 0, 0, argb, width);
			// entlang y
			line(lines, last, x0, y0, z0, x0, y1, z0, 0, 1, 0, argb, width);
			line(lines, last, x1, y0, z0, x1, y1, z0, 0, 1, 0, argb, width);
			line(lines, last, x0, y0, z1, x0, y1, z1, 0, 1, 0, argb, width);
			line(lines, last, x1, y0, z1, x1, y1, z1, 0, 1, 0, argb, width);
			// entlang z
			line(lines, last, x0, y0, z0, x0, y0, z1, 0, 0, 1, argb, width);
			line(lines, last, x1, y0, z0, x1, y0, z1, 0, 0, 1, argb, width);
			line(lines, last, x0, y1, z0, x0, y1, z1, 0, 0, 1, argb, width);
			line(lines, last, x1, y1, z0, x1, y1, z1, 0, 0, 1, argb, width);
		});
	}

	/**
	 * Eine Linie (Koordinaten relativ zur Kamera, Normale = Linienrichtung). Nur in einem
	 * {@link LineDrawer} – bis 1.21.10 hängt die Breite am Puffer, nicht an der Ecke.
	 */
	public static void line(VertexConsumer lines, PoseStack.Pose pose, float ax, float ay, float az, float bx, float by, float bz,
		float nx, float ny, float nz, int argb, float width) {
		//? if >=1.21.11 {
		lines.addVertex(pose, ax, ay, az).setColor(argb).setNormal(pose, nx, ny, nz).setLineWidth(width);
		lines.addVertex(pose, bx, by, bz).setColor(argb).setNormal(pose, nx, ny, nz).setLineWidth(width);
		//?} else {
		/*lines.addVertex(pose, ax, ay, az).setColor(argb).setNormal(pose, nx, ny, nz);
		lines.addVertex(pose, bx, by, bz).setColor(argb).setNormal(pose, nx, ny, nz);
		*///?}
	}

	/** Gepufferte Linien eines Typs sofort zeichnen (z. B. am Ende eines Welt-Events). Ab 26.2 unnötig. */
	public static void flush(WorldContext context, RenderType type) {
		//? if <26.2 {
		if (context.consumers() instanceof MultiBufferSource.BufferSource source) {
			source.endBatch(type);
			//? if <1.21.11 {
			/*for (RenderType variant : WIDTHS.getOrDefault(type, Map.of()).values()) {
				source.endBatch(variant);
			}
			*///?}
		}
		//?}
	}

	private static Vec3 camera() {
		return Minecraft.getInstance().gameRenderer.getMainCamera().position();
	}

	/** Blickrichtung der Kamera (nicht des Spielers – FreeLook dreht nur die Kamera). */
	public static Vector3fc cameraForward() {
		//? if >=1.21.11 {
		return Minecraft.getInstance().gameRenderer.getMainCamera().forwardVector();
		//?} else
		/*return Minecraft.getInstance().gameRenderer.getMainCamera().getLookVector();*/
	}

	//? if <26.2 {
	private static VertexConsumer buffer(MultiBufferSource buffers, RenderType type, float width) {
		//? if >=1.21.11 {
		return buffers.getBuffer(type);
		//?} else
		/*return buffers.getBuffer(withWidth(type, width));*/
	}
	//?}
}
