package dev.salamiclient.mixin;

import dev.salamiclient.emotes.EmoteEffects;
import dev.salamiclient.gui.figure.MenuFigure;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import com.mojang.blaze3d.vertex.PoseStack;
import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.modules.visual.NameTagsModule;
import dev.salamiclient.render.ModelAnchor;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.client.renderer.entity.state.LivingEntityRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
//? if >=26.1 {
/*import net.minecraft.client.renderer.state.level.CameraRenderState;
*///?} else
import net.minecraft.client.renderer.state.CameraRenderState;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * NameTags: eigenen Namen in der Third-Person-Ansicht zeigen, andere nur bis zur eingestellten Reichweite.
 * Emotes mit Verwandlung: das Modell eines verwandelten Spielers nicht zeichnen – an seiner Stelle steht
 * die Figur ({@link dev.salamiclient.emotes.EmoteEffects}); was an ihm hängt, lässt {@code AvatarRendererMixin} weg.
 * Emotes, die die ganze Figur bewegen: sobald das Modell an seinem Platz steht und bevor es und alle Ebenen
 * (Rüstung, Cape, Cosmetics) gezeichnet werden. Der Name bleibt, wo er ist – er kommt nach dem Zurücksetzen.
 * Beugen sie die Taille, hängt der Umhang weit genug ab ({@link ModelAnchor#liftCape}).
 */
@Mixin(LivingEntityRenderer.class)
public abstract class LivingEntityRendererMixin {
	@ModifyReturnValue(method = "shouldShowName(Lnet/minecraft/world/entity/LivingEntity;D)Z", at = @At("RETURN"))
	private boolean salami$ownNameTag(boolean show, LivingEntity entity, double distanceSq) {
		return (show && NameTagsModule.inRange(distanceSq)) || NameTagsModule.showOwn(entity);
	}

	//? if >=26.1 {
	/*@Inject(method = "submit(Lnet/minecraft/client/renderer/entity/state/LivingEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V",
	*///?} else
	@Inject(method = "submit(Lnet/minecraft/client/renderer/entity/state/LivingEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/LivingEntityRenderer;isBodyVisible(Lnet/minecraft/client/renderer/entity/state/LivingEntityRenderState;)Z"))
	private void salami$moveBody(LivingEntityRenderState state, PoseStack poseStack, SubmitNodeCollector collector, CameraRenderState camera, CallbackInfo ci) {
		if (state instanceof AvatarRenderState avatar && avatar.id == MenuFigure.ID && Emotes.transformed(state)) {
			EmoteEffects.menuCostume(poseStack, collector, Emotes.activeOf(state));
		}
		Emotes.moveBody(state, poseStack);
	}

	//? if >=26.1 {
	/*@WrapOperation(method = "submit(Lnet/minecraft/client/renderer/entity/state/LivingEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V",
	*///?} else
	@WrapOperation(method = "submit(Lnet/minecraft/client/renderer/entity/state/LivingEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/layers/RenderLayer;submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/EntityRenderState;FF)V"))
	private void salami$capeOverBentWaist(RenderLayer<?, ?> layer, PoseStack poseStack, SubmitNodeCollector collector, int light, EntityRenderState state,
			float yRot, float xRot, Operation<Void> original) {
		boolean lifted = (layer instanceof CapeLayer || layer.getClass().getName().startsWith("dev.tr7zw.waveycapes."))
			&& state instanceof AvatarRenderState avatar && layer.getParentModel() instanceof PlayerModel model
			&& ModelAnchor.liftCape(poseStack, model, avatar);
		original.call(layer, poseStack, collector, light, state, yRot, xRot);
		if (lifted) {
			poseStack.popPose();
		}
	}

	@ModifyReturnValue(method = "getRenderType", at = @At("RETURN"))
	private RenderType salami$noBodyWhenTransformed(RenderType type, LivingEntityRenderState state, boolean visible, boolean translucent, boolean glowing) {
		return type != null && Emotes.transformed(state) ? null : type;
	}
}
