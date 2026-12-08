package dev.salamiclient.mixin;

import dev.salamiclient.modules.visual.OverlayModule;
import net.minecraft.client.gui.GuiGraphics;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Overlay: Minecrafts dunkelgraue Fensterschrift („Inventar“, „Werkbank“) hell zeichnen, wenn das Fenster dunkel eingefärbt ist. */
@Mixin(GuiGraphics.class)
public abstract class ContainerTextMixin {
	//? if >=26.1 {
	/*@ModifyVariable(method = {
		"text(Lnet/minecraft/client/gui/Font;Lnet/minecraft/util/FormattedCharSequence;IIIZ)V",
		"text(Lnet/minecraft/client/gui/Font;Ljava/lang/String;IIIZ)V"
	}, at = @At("HEAD"), ordinal = 2, argsOnly = true)
	*///?} else {
	@ModifyVariable(method = {
		"drawString(Lnet/minecraft/client/gui/Font;Lnet/minecraft/util/FormattedCharSequence;IIIZ)V",
		"drawString(Lnet/minecraft/client/gui/Font;Ljava/lang/String;IIIZ)V"
	}, at = @At("HEAD"), ordinal = 2, argsOnly = true)
	//?}
	private int salami$windowText(int color) {
		return OverlayModule.windowText(color);
	}
}
