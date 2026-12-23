package dev.salamiclient.mixin;

import dev.salamiclient.util.MixinTargets;
import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import dev.salamiclient.modules.hud.PotionStatusModule;
import dev.salamiclient.modules.hud.ScoreboardModule;
import dev.salamiclient.modules.hud.TitlesModule;
import dev.salamiclient.modules.misc.StreamerModeModule;
import dev.salamiclient.modules.visual.CrosshairModule;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.numbers.NumberFormat;
import net.minecraft.resources.Identifier;
import net.minecraft.world.scores.Objective;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Vanilla-HUD anpassen: Fadenkreuz, Effektsymbole (Potion Status), Scoreboard, Titel und Actionbar.
 * Jede Skalierung merkt sich, ob sie die Matrix verschoben hat, und stellt sie am Ende zurück.
 */
@Mixin(Gui.class)
public abstract class GuiMixin {
	@Unique
	private boolean salami$scoreboardScaled;
	@Unique
	private boolean salami$titleScaled;
	@Unique
	private boolean salami$actionBarMoved;

	// ------------------------------------------------------------------ Fadenkreuz

	/**
	 * Eigenes Fadenkreuz: nur das Kreuz-Bild wird ersetzt. Ob überhaupt ein Fadenkreuz erscheint
	 * (Ich-Sicht, Zuschauer nur über Wesen und Blöcken mit Menü), das F3-Fadenkreuz und die
	 * Angriffsanzeige darunter bleiben bei Minecraft. Unter einem Salami-Fenster in der Mitte bleibt es weg.
	 */
	@WrapOperation(method = "renderCrosshair",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(" + MixinTargets.GUI_PIPELINE + "Lnet/minecraft/resources/Identifier;IIII)V"))
	private void salami$customCrosshair(GuiGraphics graphics,
		//? if >=26.4 {
		/*net.minecraft.client.gui.GuiPipeline pipeline,
		*///?} else {
		RenderPipeline pipeline,
		//?}
		Identifier sprite, int x, int y, int width, int height,
		Operation<Void> original) {
		net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getInstance();
		if (dev.salamiclient.gui.SalamiWindow.compactOpen(mc.screen)) {
			return; // schiene mitten durch die Beschriftungen des Fensters
		}
		if (!CrosshairModule.replaceVanilla(graphics, sprite)) {
			original.call(graphics, pipeline, sprite, x, y, width, height);
		}
	}

	// ------------------------------------------------------------------ Effekte

	@Inject(method = "renderEffects", at = @At("HEAD"), cancellable = true)
	private void salami$hideVanillaEffects(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
		if (PotionStatusModule.hidesVanillaEffects()) {
			ci.cancel();
		}
	}

	// ------------------------------------------------------------------ Scoreboard

	@Inject(method = "displayScoreboardSidebar", at = @At("HEAD"), cancellable = true)
	private void salami$scoreboardBegin(GuiGraphics graphics, Objective objective, CallbackInfo ci) {
		if (ScoreboardModule.hides()) {
			ci.cancel();
			return;
		}
		salami$scoreboardScaled = ScoreboardModule.pushScale(graphics);
	}

	@Inject(method = "displayScoreboardSidebar", at = @At("RETURN"))
	private void salami$scoreboardEnd(GuiGraphics graphics, Objective objective, CallbackInfo ci) {
		if (salami$scoreboardScaled) {
			graphics.pose().popMatrix();
			salami$scoreboardScaled = false;
		}
	}

	@ModifyExpressionValue(method = "displayScoreboardSidebar",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/world/scores/Objective;numberFormatOrDefault(Lnet/minecraft/network/chat/numbers/NumberFormat;)Lnet/minecraft/network/chat/numbers/NumberFormat;"))
	private NumberFormat salami$hideScoreNumbers(NumberFormat format) {
		return ScoreboardModule.numberFormat(format);
	}

	@ModifyExpressionValue(method = "displayScoreboardSidebar",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/Options;getBackgroundColor(F)I"))
	private int salami$scoreboardBackground(int argb) {
		return ScoreboardModule.background(argb);
	}

	// ------------------------------------------------------------------ Titel

	@Inject(method = "renderTitle", at = @At("HEAD"), cancellable = true)
	private void salami$titleBegin(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
		if (TitlesModule.hidesTitles()) {
			ci.cancel();
			return;
		}
		salami$titleScaled = TitlesModule.pushTitleScale(graphics);
	}

	@Inject(method = "renderTitle", at = @At("RETURN"))
	private void salami$titleEnd(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
		if (salami$titleScaled) {
			graphics.pose().popMatrix();
			salami$titleScaled = false;
		}
	}

	// ------------------------------------------------------------------ Actionbar

	@Inject(method = "renderOverlayMessage", at = @At("HEAD"), cancellable = true)
	private void salami$actionBarBegin(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
		if (TitlesModule.hidesActionBar()) {
			ci.cancel();
			return;
		}
		salami$actionBarMoved = TitlesModule.pushActionBarOffset(graphics);
	}

	@Inject(method = "renderOverlayMessage", at = @At("RETURN"))
	private void salami$actionBarEnd(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
		if (salami$actionBarMoved) {
			graphics.pose().popMatrix();
			salami$actionBarMoved = false;
		}
	}

	// Streamer Mode: der eigene Name auch in Titeln, der Aktionsleiste und der Überschrift der Seitenleiste
	// (ihre Zeilen ersetzt PlayerScoreEntryMixin). Ersetzt wird beim Setzen, nicht in jedem Bild.
	@ModifyVariable(method = "setTitle", at = @At("HEAD"), argsOnly = true)
	private Component salami$streamerTitle(Component text) {
		return StreamerModeModule.hideName(text);
	}

	@ModifyVariable(method = "setSubtitle", at = @At("HEAD"), argsOnly = true)
	private Component salami$streamerSubtitle(Component text) {
		return StreamerModeModule.hideName(text);
	}

	@ModifyVariable(method = "setOverlayMessage", at = @At("HEAD"), argsOnly = true)
	private Component salami$streamerActionBar(Component text) {
		return StreamerModeModule.hideName(text);
	}

	@ModifyExpressionValue(method = "displayScoreboardSidebar",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/world/scores/Objective;getDisplayName()Lnet/minecraft/network/chat/Component;"))
	private Component salami$streamerSidebarTitle(Component title) {
		return StreamerModeModule.hideName(title);
	}
}
