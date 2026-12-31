package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.render.BendCube;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.entity.layers.StuckInBodyLayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Emotes, die Gelenke beugen: Pfeile und Bienenstachel stecken in der richtigen Hälfte des Arms, Beins oder Rumpfs. */
@Mixin(StuckInBodyLayer.class)
public abstract class StuckInBodyLayerMixin {
	@WrapOperation(method = "submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;translate(FFF)V"))
	private void salami$stickInBentPart(PoseStack poseStack, float x, float y, float z, Operation<Void> original, @Local ModelPart.Cube cube) {
		if (cube instanceof BendCube bent) {
			bent.stick(poseStack, x, y, z);
		} else {
			original.call(poseStack, x, y, z);
		}
	}
}
