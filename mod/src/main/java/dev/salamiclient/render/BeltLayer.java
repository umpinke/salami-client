package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.emotes.BentModel;
import dev.salamiclient.emotes.Joints;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.HideArmorModule;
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
 * Zeichnet, was ein Spieler am Körper trägt (Cosmetics → Gürtel), je Platz ein Teil. Welche es gibt und wie sie aussehen, steht als
 * Daten im Katalog ({@link dev.salamiclient.cosmetics.BeltCatalog}). Er sitzt fest am Oberkörper (Drehen,
 * Schleichen); einzelne Teile schwingen beim Gehen. Beugt ein Emote die Taille, bleibt an der Hüfte, was dort sitzt.
 * Über Hose oder Brustpanzer rückt er so weit nach außen, wie die Rüstung absteht: was um den Körper liegt, wird weiter;
 * was daneben hängt, rückt zur Seite.
 */
public final class BeltLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
	/** So weit (in Spieler-Pixeln) steht Rüstung über den Körper: Brustpanzer und Hose. */
	private static final float CHESTPLATE = 1f;
	private static final float LEGGINGS = 0.5f;

	public BeltLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
		super(parent);
	}

	@Override
	public void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, float yRot, float xRot) {
		if (state.isInvisible || BoxRender.tooFar(state.distanceToCameraSq, BoxRender.FAR_HAT)) {
			return;
		}
		for (Belt belt : BeltsModule.beltsOf(state.id)) {
			submit(poseStack, collector, light, state, belt);
		}
	}

	private void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, Belt belt) {
		float armor = armor(state);
		float walking = Math.max(0f, Math.min(1f, state.walkAnimationSpeed));
		int brightness = belt.glow() ? BoxRender.FULL_BRIGHT : light;
		// die Flächen stehen in Spieler-Pixeln
		float scale = belt.scale() / 16f;
		poseStack.pushPose();
		ModelAnchor.to(poseStack, getParentModel(), getParentModel().body);
		Joints.Bend waist = BentModel.of(getParentModel(), Joints.Part.BODY);
		for (Belt.Piece piece : belt.pieces()) {
			poseStack.pushPose();
			if (piece.hip()) {
				ModelAnchor.other(poseStack, waist);
			}
			if (armor > 0f) {
				if (piece.sideX() == 0 && piece.sideZ() == 0) {
					poseStack.scale(1f + armor / Belt.BODY_X, 1f, 1f + armor / Belt.BODY_Z);
				} else {
					poseStack.translate(piece.sideX() * armor / 16f, 0f, piece.sideZ() * armor / 16f);
				}
			}
			poseStack.scale(scale, scale, scale);
			float[] swing = piece.swing();
			if (swing != null) {
				float[] at = piece.at();
				float[] rot = piece.rot();
				poseStack.translate(at[0], at[1], at[2]);
				poseStack.mulPose(new Quaternionf().rotationZYX(rot[2], rot[1], rot[0]));
				poseStack.mulPose(new Quaternionf().rotationZYX(
					Belt.swingAngle(swing[2], state.ageInTicks, walking),
					Belt.swingAngle(swing[1], state.ageInTicks, walking),
					Belt.swingAngle(swing[0], state.ageInTicks, walking)));
			}
			BoxRender.submit(collector, poseStack, BoxRender.detail(piece.model(), state.distanceToCameraSq), false, brightness);
			poseStack.popPose();
		}
		poseStack.popPose();
	}

	/** Wie weit (in Spieler-Pixeln) die Rüstung an Brust und Hüfte absteht; Elytren und ausgeblendete Rüstung zählen nicht. */
	private static float armor(AvatarRenderState state) {
		if (HideArmorModule.hides(state)) {
			return 0f;
		}
		if (!state.chestEquipment.isEmpty() && !state.chestEquipment.has(DataComponents.GLIDER)) {
			return CHESTPLATE;
		}
		return state.legsEquipment.isEmpty() ? 0f : LEGGINGS;
	}
}
