package dev.salamiclient.util;

import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
//? if >=26.4
/*import net.minecraft.core.registries.BuiltInRegistries;*/
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;

/** Töne, deren Schnittstelle sich zwischen den Minecraft-Versionen unterscheidet. */
public final class Sounds {
	private Sounds() {
	}

	/** Ton für Menüs abspielen (ohne Ort in der Welt). */
	public static void ui(SoundEvent event, float pitch, float volume) {
		//? if >=26.4 {
		/*// ab 26.4 nimmt forUI nur noch Registry-Einträge
		Minecraft.getInstance().getSoundManager().play(SimpleSoundInstance.forUI(BuiltInRegistries.SOUND_EVENT.wrapAsHolder(event), pitch, volume));
		*///?} else
		Minecraft.getInstance().getSoundManager().play(SimpleSoundInstance.forUI(event, pitch, volume));
	}

	/** Schnee zerbricht (Schneeball trifft). */
	public static SoundEvent snowBreak() {
		//? if >=26.4 {
		/*return SoundEvents.SNOW.breakSound().map(net.minecraft.core.Holder::value).orElse(SoundEvents.SNOWBALL_THROW);
		*///?} else
		return SoundEvents.SNOW_BREAK;
	}

	/** Ein Schritt auf Stein. */
	public static SoundEvent step() {
		//? if >=26.4 {
		/*return SoundEvents.STONE.stepSound().map(net.minecraft.core.Holder::value).orElse(SoundEvents.PLAYER_SMALL_FALL);
		*///?} else
		return SoundEvents.STONE_STEP;
	}

	/** Fanfare „Herausforderung geschafft“. */
	public static SoundEvent challengeComplete() {
		//? if >=26.4 {
		/*return SoundEvents.UI_TOAST_CHALLENGE_COMPLETE.value();
		*///?} else
		return SoundEvents.UI_TOAST_CHALLENGE_COMPLETE;
	}
}
