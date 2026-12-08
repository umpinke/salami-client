package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.salamiclient.modules.visual.OverlayModule;
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.client.renderer.texture.SimpleTexture;
import net.minecraft.client.renderer.texture.TextureContents;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Overlay: einzelne Bilder (die Fenster von Inventar, Kiste, Werkbank …) nach dem Lesen einfärben. */
@Mixin(SimpleTexture.class)
public abstract class SimpleTextureMixin {
	@ModifyReturnValue(method = "loadContents", at = @At("RETURN"))
	private TextureContents salami$overlay(TextureContents contents) {
		OverlayModule.editTexture(((ReloadableTexture) (Object) this).resourceId(), contents.image());
		return contents;
	}
}
