package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.render.ModelAnchor;
import net.minecraft.client.renderer.entity.layers.ParrotOnShoulderLayer;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.layers.WingsLayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Emotes, die die Taille beugen: Elytra und Papageien hängen bei Minecraft nicht am Rumpf, gehen aber mit der Brust mit. */
@Mixin({WingsLayer.class, ParrotOnShoulderLayer.class})
public abstract class ElytraLayerMixin {
	@Inject(method = {"submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/HumanoidRenderState;FF)V", "submitOnShoulder"},
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;translate(FFF)V"))
	private void salami$followChest(CallbackInfo ci, @Local(argsOnly = true) PoseStack poseStack) {
		ModelAnchor.chest(poseStack, ((RenderLayer<?, ?>) (Object) this).getParentModel());
	}
}
