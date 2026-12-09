package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
//? if >=26.4 {
/*import com.llamalad7.mixinextras.sugar.Local;
*///?}
import dev.salamiclient.modules.visual.OverlayModule;
//? if <26.4 {
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.client.renderer.texture.SimpleTexture;
//?}
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Overlay: einzelne Bilder (die Fenster von Inventar, Kiste, Werkbank …) nach dem Lesen einfärben. */
//? if >=26.4 {
/*// ab 26.4 gibt es keine Textur-Klassen mehr; alle Bilder aus Ressourcen kommen durch TextureContents.load
@Mixin(TextureContents.class)
public abstract class SimpleTextureMixin {
	@ModifyReturnValue(method = "load", at = @At("RETURN"))
	private static TextureContents salami$overlay(TextureContents contents, @Local(argsOnly = true) Identifier id) {
		OverlayModule.editTexture(id, contents.image());
		return contents;
	}
}
*///?} else {
@Mixin(SimpleTexture.class)
public abstract class SimpleTextureMixin {
	@ModifyReturnValue(method = "loadContents", at = @At("RETURN"))
	private TextureContents salami$overlay(TextureContents contents) {
		OverlayModule.editTexture(((ReloadableTexture) (Object) this).resourceId(), contents.image());
		return contents;
	}
}
//?}
