package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.render.ShieldSkins;
//? if >=1.21.11 {
import net.minecraft.client.model.object.equipment.ShieldModel;
//?} else
/*import net.minecraft.client.model.ShieldModel;*/
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.special.ShieldSpecialRenderer;
import net.minecraft.core.component.DataComponentMap;
//? if <26.1
import net.minecraft.world.item.ItemDisplayContext;
import org.jetbrains.annotations.Nullable;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Salami-Schilde: Cosmetic des Trägers an die Item-Daten hängen und statt des normalen Schildes zeichnen.
@Mixin(ShieldSpecialRenderer.class)
public abstract class ShieldSpecialRendererMixin {
	@Shadow
	@Final
	private ShieldModel model;

	@ModifyReturnValue(method = "extractArgument(Lnet/minecraft/world/item/ItemStack;)Lnet/minecraft/core/component/DataComponentMap;", at = @At("RETURN"))
	private DataComponentMap salami$markOwner(DataComponentMap components) {
		return ShieldSkins.mark(components);
	}

	//? if >=26.1 {
	/*@Inject(method = "submit(Lnet/minecraft/core/component/DataComponentMap;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;IIZI)V",
		at = @At("HEAD"), cancellable = true)
	private void salami$drawSkin(@Nullable DataComponentMap components, PoseStack poseStack, SubmitNodeCollector collector,
			int light, int overlay, boolean foil, int outline, CallbackInfo ci) {
	*///?} else {
	@Inject(method = "submit(Lnet/minecraft/core/component/DataComponentMap;Lnet/minecraft/world/item/ItemDisplayContext;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;IIZI)V",
		at = @At("HEAD"), cancellable = true)
	private void salami$drawSkin(@Nullable DataComponentMap components, ItemDisplayContext context, PoseStack poseStack, SubmitNodeCollector collector,
			int light, int overlay, boolean foil, int outline, CallbackInfo ci) {
	//?}
		if (ShieldSkins.submit(components, model, poseStack, collector, light, overlay, foil, outline)) {
			ci.cancel();
		}
	}
}
