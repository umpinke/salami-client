package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.sugar.Local;
import dev.salamiclient.modules.visual.CapesModule;
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Salami Capes: Das eigene Cape bleibt auch mit Unsichtbarkeit zu sehen (Einstellung „Auch wenn unsichtbar“).
 * Das Spiel lässt das Cape eines Unsichtbaren sonst ganz weg. Gilt nur für die eigene Figur – unsichtbare
 * Mitspieler werden dadurch nicht verraten.
 */
@Mixin(CapeLayer.class)
public abstract class CapeLayerMixin {
	@ModifyExpressionValue(
		method = "submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V",
		at = @At(value = "FIELD", target = "Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;isInvisible:Z"))
	private boolean salami$capeWhenInvisible(boolean invisible, @Local(argsOnly = true) AvatarRenderState state) {
		return invisible && !CapesModule.showWhenInvisible(state);
	}
}
