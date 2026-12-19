package dev.salamiclient.mixin;

import dev.salamiclient.gui.Popups;
import dev.salamiclient.modules.misc.NoAdvancementModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.toasts.Toast;
import net.minecraft.client.gui.components.toasts.ToastManager;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.BitSet;

/**
 * No Advancement: Fortschritts- und Rezept-Popups gar nicht erst anzeigen. Außerdem zeichnet hier die Mod ihre
 * eigenen Meldungen ({@link Popups}) – an derselben Stelle wie Minecrafts Toasts (über HUD und Menüs) und
 * unter denen, die gerade zu sehen sind.
 */
@Mixin(ToastManager.class)
public abstract class ToastManagerMixin {
	@Shadow
	@Final
	private BitSet occupiedSlots;

	@Inject(method = "addToast", at = @At("HEAD"), cancellable = true)
	private void salami$blockToast(Toast toast, CallbackInfo ci) {
		if (NoAdvancementModule.blocks(toast)) {
			ci.cancel();
		}
	}

	//? if >=26.1 {
	/*@Inject(method = "extractRenderState", at = @At("HEAD"))
	*///?} else
	@Inject(method = "render", at = @At("HEAD"))
	private void salami$popups(GuiGraphics graphics, CallbackInfo ci) {
		Minecraft mc = Minecraft.getInstance();
		Popups.render(graphics, occupiedSlots.length() * 32 /* Höhe eines Toast-Platzes */, mc.options.hideGui);
	}
}
