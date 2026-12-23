package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.modules.visual.HideArmorModule;
import dev.salamiclient.modules.visual.WingsModule;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.core.component.DataComponents;
import org.joml.Quaternionf;

/**
 * Zeichnet die Flügel eines Spielers (Cosmetics → Flügel). Welche es gibt und wie sie aussehen, steht als Daten
 * im Katalog ({@link dev.salamiclient.cosmetics.WingsCatalog}). Sie sitzen fest am Rücken (Drehen, Schleichen) und
 * schlagen ruhig, beim Gehen schneller. Über einem Brustpanzer rücken sie so weit nach hinten, wie er absteht.
 * Wer eine echte Elytra trägt, bei dem fehlen sie: Zwei Paar Flügel stecken sonst ineinander.
 */
public final class WingsLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
	/** So weit (in Spieler-Pixeln) steht der Brustpanzer über den Rücken. */
	private static final float CHESTPLATE = 1f;

	public WingsLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
		super(parent);
	}

	@Override
	public void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, float yRot, float xRot) {
		if (state.isInvisible || BoxRender.tooFar(state.distanceToCameraSq, BoxRender.FAR_HAT)
			|| state.chestEquipment.has(DataComponents.GLIDER)) {
			return;
		}
		Wings wings = WingsModule.wingsOf(state.id);
		if (wings == null) {
			return;
		}
		float armor = state.chestEquipment.isEmpty() || HideArmorModule.hides(state) ? 0f : CHESTPLATE;
		float walking = Math.max(0f, Math.min(1f, state.walkAnimationSpeed));
		int brightness = wings.glow() ? BoxRender.FULL_BRIGHT : light;
		// die Flächen stehen in Spieler-Pixeln
		float scale = wings.scale() / 16f;
		poseStack.pushPose();
		ModelAnchor.to(poseStack, getParentModel(), getParentModel().body);
		poseStack.translate(0f, 0f, armor / 16f);
		poseStack.scale(scale, scale, scale);
		for (Wings.Piece piece : wings.pieces()) {
			poseStack.pushPose();
			float[] swing = piece.swing();
			if (swing != null) {
				float[] at = piece.at();
				float[] rot = piece.rot();
				poseStack.translate(at[0], at[1], at[2]);
				poseStack.mulPose(new Quaternionf().rotationZYX(rot[2], rot[1], rot[0]));
				poseStack.mulPose(new Quaternionf().rotationZYX(
					Wings.swingAngle(swing[2], state.ageInTicks, walking),
					Wings.swingAngle(swing[1], state.ageInTicks, walking),
					Wings.swingAngle(swing[0], state.ageInTicks, walking)));
			}
			BoxRender.submit(collector, poseStack, BoxRender.detail(piece.model(), state.distanceToCameraSq), false, brightness);
			poseStack.popPose();
		}
		poseStack.popPose();
	}
}
