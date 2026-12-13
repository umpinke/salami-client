package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.modules.visual.ClearFluidModule;
import dev.salamiclient.modules.visual.OverlayModule;
import net.minecraft.client.renderer.texture.SpriteContents;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Overlay, Klares Wasser, Klare Lava: Bilder der Atlanten ändern, bevor sie zusammengesetzt und verkleinert werden. */
@Mixin(SpriteContents.class)
public abstract class SpriteContentsMixin {
	@Unique private static final ThreadLocal<NativeImage> SALAMI$EDITED = new ThreadLocal<>();

	// Ganz am Anfang: Minecraft (ab 26.1) und Sodium sehen schon im Konstruktor nach, ob das Bild durchsichtig ist.
	// Alle Konstruktoren (der kurze ruft den langen): das Bild trotzdem nur einmal ändern.
	@ModifyVariable(method = "<init>*", at = @At("HEAD"), argsOnly = true)
	private static NativeImage salami$edit(NativeImage image, @Local(argsOnly = true) Identifier name) {
		if (SALAMI$EDITED.get() != image) {
			SALAMI$EDITED.set(image);
			OverlayModule.editSprite(name, image);
			ClearFluidModule.editSprite(name, image);
		}
		return image;
	}
}
