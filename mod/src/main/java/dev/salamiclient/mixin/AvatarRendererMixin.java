package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
//? if <26.1 {
import com.llamalad7.mixinextras.sugar.Local;
import dev.salamiclient.modules.visual.NameTagsModule;
import org.spongepowered.asm.mixin.injection.ModifyArg;
//?}
import dev.salamiclient.emotes.BentModel;
import dev.salamiclient.emotes.Emotes;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Emotes mit Verwandlung: an einem verwandelten Spieler hängt nichts mehr – keine Rüstung, kein
 * Cape, nichts in der Hand, kein Hut. An seiner Stelle steht die Figur
 * ({@link dev.salamiclient.emotes.EmoteEffects}).
 */
@Mixin(AvatarRenderer.class)
public abstract class AvatarRendererMixin {
	@ModifyReturnValue(method = "shouldRenderLayers(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;)Z", at = @At("RETURN"))
	private boolean salami$noLayersWhenTransformed(boolean render, AvatarRenderState state) {
		return render && !Emotes.transformed(state);
	}

	// Gelenke: die eigene Hand zeichnet dasselbe Modell, ohne setupAnim davor – sonst wäre sie noch gebeugt wie im letzten Emote.
	//? if >=26.4 {
	/*@Inject(method = "submitHand", at = @At("HEAD"))
	*///?} else
	@Inject(method = "renderHand", at = @At("HEAD"))
	private void salami$straightHand(CallbackInfo ci) {
		BentModel.straighten(((AvatarRenderer<?>) (Object) this).getModel());
	}

	// NameTags: Unter dem Namen kann eine zweite Zeile stehen (Punktestand, z. B. Leben). Beide Zeilen wachsen
	// mit der eingestellten Größe nach oben – der Abstand dazwischen muss mitwachsen, sonst überdecken sie sich.
	// (Ab 26.1 steht das für alle Wesen in EntityRenderer, siehe EntityRendererMixin.)
	//? if <26.1 {
	@ModifyArg(method = "submitNameTag(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
		at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;translate(FFF)V"), index = 1)
	private float salami$scoreLineGap(float gap, @Local(argsOnly = true) AvatarRenderState state) {
		return gap * NameTagsModule.scale(state.distanceToCameraSq);
	}
	//?}
}
