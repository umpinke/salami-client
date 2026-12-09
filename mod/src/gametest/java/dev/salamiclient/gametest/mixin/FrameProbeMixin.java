package dev.salamiclient.gametest.mixin;

import dev.salamiclient.gametest.Probe;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//? if >=26.4 {
/*import net.minecraft.client.renderer.GameRenderer;
*///?} else {
import dev.salamiclient.module.ModuleManager;
//?}

/**
 * Gametest-Messfühler: ein Aufruf pro gezeichnetem Frame, bevor Spieler eingereicht werden.
 * Ab 26.4 läuft Salamis Weltrendering (BEFORE_GIZMOS) zwischen Einreichen und Zeichnen der
 * Modelle; dort hochgezählt, landeten Anker und gezeichnetes Teil in verschiedenen Frames.
 */
//? if >=26.4 {
/*@Mixin(GameRenderer.class)
public abstract class FrameProbeMixin {
	@Inject(method = "render()V", at = @At("HEAD"))
*///?} else {
@Mixin(ModuleManager.class)
public abstract class FrameProbeMixin {
	@Inject(method = "renderWorld", at = @At("HEAD"))
//?}
	private void salamiGametest$frame(CallbackInfo ci) {
		Probe.frame(Minecraft.getInstance());
	}
}
