package dev.salamiclient.modules.visual;

import net.minecraft.client.Minecraft;
import net.minecraft.world.effect.MobEffects;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import net.minecraft.client.renderer.fog.FogData;
import net.minecraft.world.level.material.FogType;

/** No Fog: entfernt den Nebel am Rand der Sichtweite und optional unter Wasser und in Lava. */
public final class NoFogModule extends Module {
	private static final float FAR = 1.0e6F;

	private static NoFogModule instance;

	private final BoolSetting distance = add(new BoolSetting("distance", true));
	private final BoolSetting water = add(new BoolSetting("water", false));
	private final BoolSetting lava = add(new BoolSetting("lava", false));

	public NoFogModule() {
		super("no_fog", Category.VISUAL);
		instance = this;
	}

	/**
	 * Blindheit und Dunkelheit sind Spielmechanik (Tränke, Warden) und kein Nebel am Rand der Sichtweite.
	 * Minecraft zeichnet sie über dieselben Nebelwerte – solange einer der Effekte wirkt, bleibt der
	 * Nebel deshalb unangetastet (auch für Klares Wasser und den eigenen Himmel).
	 */
	public static boolean effectFog() {
		var player = Minecraft.getInstance().player;
		return player != null && (player.hasEffect(MobEffects.BLINDNESS) || player.hasEffect(MobEffects.DARKNESS));
	}

	/** Für {@code FogRendererMixin}: Nebelgrenzen vor dem Hochladen anpassen. */
	public static void apply(FogData fog, FogType type) {
		if (effectFog()) {
			return;
		}
		ClearFluidModule.applyFog(fog, type);
		if (instance == null || !instance.isEnabled()) {
			return;
		}
		// In 1.21.10 haben Nether und Boss-Nebel eine eigene Art, ab 1.21.11 laufen sie als ATMOSPHERIC
		boolean air = type == FogType.ATMOSPHERIC || type.name().equals("DIMENSION_OR_BOSS");
		boolean clearEnvironment = switch (type) {
			case WATER -> instance.water.isOn();
			case LAVA -> instance.lava.isOn();
			default -> air && instance.distance.isOn();
		};
		if (clearEnvironment) {
			fog.environmentalStart = FAR;
			fog.environmentalEnd = FAR;
		}
		if (instance.distance.isOn() && air) {
			fog.renderDistanceStart = FAR;
			fog.renderDistanceEnd = FAR;
		}
	}
}
