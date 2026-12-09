package dev.salamiclient.util;

/**
 * Teile von Mixin-Zielen, die sich je Minecraft-Version ändern (Konstanten, damit sie in
 * Annotationen stehen dürfen). Hier als Versionsweiche statt als Textersatz in
 * stonecutter.gradle.kts: längere Ersetzungen überdecken dort die kürzeren anderer Versionen.
 */
public final class MixinTargets {
	/** Pipeline-Parameter der GUI-Zeichenmethoden ({@code blit}, {@code blitSprite}). */
	//? if >=26.4 {
	/*public static final String GUI_PIPELINE = "Lnet/minecraft/client/gui/GuiPipeline;";
	*///?} else {
	public static final String GUI_PIPELINE = "Lcom/mojang/blaze3d/pipeline/RenderPipeline;";
	//?}

	private MixinTargets() {
	}
}
