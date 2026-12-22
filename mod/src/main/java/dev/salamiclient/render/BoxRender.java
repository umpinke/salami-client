package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.modules.visual.ZoomModule;
import net.minecraft.client.Minecraft;
//? if <26.2
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.SubmitNodeCollector;
//? if >=1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.Identifier;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LightLayer;

/**
 * Zeichnet Würfel-Modelle ({@link BoxModel}): Hüte, Buddys, Gürtel, Requisiten und Verwandlungen. Die Würfel
 * haben kein eigenes Bild – eine weiße Textur, die Farbe steht an jeder Fläche. Am Spielermodell
 * werden sie eingereicht ({@link #submit}), in der Welt je nach Version direkt in den Puffer
 * geschrieben oder ebenfalls eingereicht ({@link #world}).
 */
public final class BoxRender {
	private static final Identifier TEXTURE = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "textures/cosmetics/white.png");
	// Ohne Rückseiten-Auslese: gespiegelte Modelle (andere Schulter) haben die Flächen andersherum.
	// Ab 26.1 heißt genau das „entityCutout“ (mit Auslese: entityCutoutCull).
	//? if >=26.1 {
	/*private static final RenderType TYPE = RenderTypes.entityCutout(TEXTURE);
	*///?} else if >=1.21.11 {
	private static final RenderType TYPE = RenderTypes.entityCutoutNoCull(TEXTURE);
	//?} else
	/*private static final RenderType TYPE = RenderType.entityCutoutNoCull(TEXTURE);*/
	/** Volle Helligkeit (leuchtende Modelle, auch im Dunkeln). */
	public static final int FULL_BRIGHT = 0xF000F0;
	/** Ab hier (in Blöcken) ist ein Hut nur noch ein paar Bildpunkte groß und wird weggelassen. */
	public static final double FAR_HAT = 96;
	/** Dasselbe für Buddys, Mini Mes und Emote-Requisiten – sie sind kleiner oder nur kurz da. */
	public static final double FAR_SMALL = 64;
	/** Ab hier sieht man die Texturen nicht mehr: gezeichnet wird das Modell nur in den Grundfarben. */
	public static final double FAR_TEXTURE = 24;

	private BoxRender() {}

	/** An einem Wesen (in einer Render-Schicht): das Modell mit der aktuellen Matrix einreichen. */
	public static void submit(SubmitNodeCollector collector, PoseStack poseStack, BoxModel model, boolean mirror, int light) {
		collector.submitCustomGeometry(poseStack, TYPE, (pose, buffer) -> model.emit(pose, buffer, mirror, light));
	}

	/** Das Modell, wie es in dieser Entfernung (im Quadrat) gebraucht wird: nah mit Texturen, fern nur in Grundfarben. */
	public static BoxModel detail(BoxModel model, double distanceSq) {
		return model.plain() != model && tooFar(distanceSq, FAR_TEXTURE) ? model.plain() : model;
	}

	/**
	 * Ob etwas in dieser Entfernung (im Quadrat) weggelassen werden kann. Beim Zoomen und durchs
	 * Fernrohr rückt alles näher – dann zählt die Entfernung entsprechend weniger.
	 */
	public static boolean tooFar(double distanceSq, double blocks) {
		if (distanceSq <= blocks * blocks) {
			return false;
		}
		double zoom = ZoomModule.factor();
		Minecraft mc = Minecraft.getInstance();
		if (mc.player != null && mc.player.isScoping()) {
			zoom = Math.max(zoom, 10);
		}
		return distanceSq > blocks * blocks * zoom * zoom;
	}

	/**
	 * In der Welt (siehe {@link WorldContext}): das Modell mit der aktuellen Matrix zeichnen. Bis
	 * 26.1 landet es nur im Puffer – gezeichnet wird alles zusammen in {@link #flush}.
	 */
	public static void world(WorldContext context, BoxModel model, int light) {
		//? if >=26.2 {
		/*context.submits().submitCustomGeometry(context.matrices(), TYPE, (pose, buffer) -> model.emit(pose, buffer, false, light));
		*///?} else
		model.emit(context.matrices().last(), context.consumers().getBuffer(TYPE), false, light);
	}

	/**
	 * Nach allen Modulen eines Frames: die mit {@link #world} gesammelten Modelle in einem
	 * Zeichenaufruf abschicken (statt einem je Buddy, Wurf und Kostümteil).
	 */
	public static void flush(WorldContext context) {
		//? if <26.2 {
		if (context.consumers() instanceof MultiBufferSource.BufferSource source) {
			source.endBatch(TYPE);
		}
		//?}
	}

	/** Licht an einer Stelle der Welt, so verpackt, wie die Puffer es erwarten. */
	public static int lightAt(Level level, double x, double y, double z) {
		BlockPos at = BlockPos.containing(x, y, z);
		return level.getBrightness(LightLayer.BLOCK, at) << 4 | level.getBrightness(LightLayer.SKY, at) << 20;
	}
}
