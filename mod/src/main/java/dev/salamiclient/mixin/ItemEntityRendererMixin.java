package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.v2.WrapWithCondition;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import dev.salamiclient.modules.visual.ItemPhysicsModule;
import net.minecraft.client.renderer.entity.ItemEntityRenderer;
import net.minecraft.client.renderer.entity.state.ItemEntityRenderState;
import net.minecraft.world.phys.AABB;
import org.joml.Quaternionf;
import org.joml.Quaternionfc;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;

/**
 * Item Physics: kein Schweben, kein Drehen, flache Items liegen auf dem Boden.
 * Ohne aktives Modul ohne Allokation (läuft für jedes Item auf dem Boden in jedem Frame).
 */
@Mixin(ItemEntityRenderer.class)
public abstract class ItemEntityRendererMixin {
	@Unique
	private static final Quaternionf LAY_FLAT = Axis.XP.rotationDegrees(90.0F);
	@Unique
	private static final Quaternionf SPIN = new Quaternionf();

	@ModifyArg(method = "submit",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;translate(FFF)V"), index = 1)
	private float salami$restOnGround(float y, @Local AABB box, @Local(argsOnly = true) ItemEntityRenderState state) {
		return ItemPhysicsModule.active() ? ItemPhysicsModule.restingHeight(box, state.count) : y;
	}

	// Stapel aus Blöcken (und allem, was Minecraft wie einen Block stapelt): die weiteren Exemplare streut
	// Minecraft zufällig um das erste – auch nach unten. Auf dem Boden liegend dürfen sie nur nach oben.
	@WrapOperation(method = "submitMultipleFromCount(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/ItemClusterRenderState;Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/phys/AABB;)V",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;translate(FFF)V", ordinal = 0))
	private static void salami$pileUp(PoseStack poseStack, float x, float y, float z, Operation<Void> original,
		@Local(argsOnly = true) AABB box) {
		if (ItemPhysicsModule.active()) {
			if (ItemPhysicsModule.isFlat(box)) {
				z = -Math.abs(z); // flach hingelegt zeigt die Tiefe nach unten
			} else {
				y = Math.abs(y);
			}
		}
		original.call(poseStack, x, y, z);
	}

	// Die Vanilla-Drehung um die Hochachse (ab 26.3 als rotate(Axis, Winkel) statt mit Quaternion)
	//? if >=26.3 {
	/*@WrapWithCondition(method = "submit",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;rotate(Lcom/mojang/math/Axis;F)V"))
	private boolean salami$layFlat(PoseStack poseStack, Axis axis, float spin,
		@Local(argsOnly = true) ItemEntityRenderState state, @Local AABB box) {
	*///?} else {
	@WrapWithCondition(method = "submit",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;mulPose(Lorg/joml/Quaternionfc;)V"))
	private boolean salami$layFlat(PoseStack poseStack, Quaternionfc spin,
		@Local(argsOnly = true) ItemEntityRenderState state, @Local AABB box) {
	//?}
		if (!ItemPhysicsModule.active()) {
			return true; // Vanilla-Drehung
		}
		// feste, pro Item zufällige Ausrichtung statt Drehen (Render-Thread: wiederverwendbares Objekt)
		poseStack.mulPose(SPIN.rotationY(state.bobOffset));
		if (ItemPhysicsModule.isFlat(box)) {
			poseStack.mulPose(LAY_FLAT);
		}
		return false;
	}
}
