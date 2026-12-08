package dev.salamiclient.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.modules.visual.OverlayModule;
import net.minecraft.client.renderer.texture.SpriteContents;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Overlay: Bilder der Atlanten (Erze, Glas, GUI-Teile) ändern, bevor sie zusammengesetzt und verkleinert werden. */
@Mixin(SpriteContents.class)
public abstract class SpriteContentsMixin {
	@Shadow @Final private Identifier name;
	@Shadow @Final private NativeImage originalImage;

	@Unique private boolean salami$edited;

	// alle Konstruktoren (der kurze ruft den langen): das Bild trotzdem nur einmal ändern
	@Inject(method = "<init>*", at = @At("RETURN"))
	private void salami$overlay(CallbackInfo ci) {
		if (!salami$edited) {
			salami$edited = true;
			OverlayModule.editSprite(name, originalImage);
		}
	}
}
