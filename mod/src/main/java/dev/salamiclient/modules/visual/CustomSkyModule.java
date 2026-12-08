package dev.salamiclient.modules.visual;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ModeSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;

import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;

/**
 * Custom Sky: ein gemalter Himmel statt des einfarbigen – ohne Texturenpaket. Jeder Himmel hat ein
 * Bild für den Tag und eins für die Nacht; dazwischen wird mit der Tageszeit überblendet.
 * Gezeichnet in {@code SkyRendererMixin}, die Bilder kommen aus {@code branding/generate_skies.py}.
 */
public final class CustomSkyModule extends Module {
	public enum Sky {
		SUMMER,
		SUNSET,
		AURORA,
		GALAXY,
		CANDY
	}

	public enum Time {
		/** Tag und Nacht wie in der Welt. */
		AUTO,
		DAY,
		NIGHT
	}

	private static CustomSkyModule instance;

	private final ModeSetting<Sky> sky = add(new ModeSetting<>("sky", Sky.SUMMER));
	private final ModeSetting<Time> time = add(new ModeSetting<>("time", Time.AUTO));
	private final BoolSetting sunMoon = add(new BoolSetting("sun_moon", true));
	private final BoolSetting stars = add(new BoolSetting("stars", false));

	private final Map<Sky, Identifier> day = new EnumMap<>(Sky.class);
	private final Map<Sky, Identifier> night = new EnumMap<>(Sky.class);

	public CustomSkyModule() {
		super("custom_sky", Category.VISUAL);
		for (Sky value : Sky.values()) {
			String name = value.name().toLowerCase(Locale.ROOT);
			day.put(value, Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "textures/sky/" + name + "_day.png"));
			night.put(value, Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "textures/sky/" + name + "_night.png"));
		}
		instance = this;
	}

	/** Für {@code SkyRendererMixin}: ersetzt der eigene Himmel gerade den von Minecraft? */
	public static boolean active() {
		return instance != null && instance.isEnabled() && Minecraft.getInstance().level != null;
	}

	public static Identifier dayTexture() {
		return instance.day.get(instance.sky.get());
	}

	public static Identifier nightTexture() {
		return instance.night.get(instance.sky.get());
	}

	/** Anteil des Tag-Bilds (0 = Nacht, 1 = Tag). */
	public static float dayAmount() {
		return switch (instance.time.get()) {
			case DAY -> 1.0F;
			case NIGHT -> 0.0F;
			case AUTO -> dayAmount(Minecraft.getInstance().level);
		};
	}

	/** Sonne und Mond von Minecraft über dem eigenen Himmel zeichnen? */
	public static boolean hidesSunAndMoon() {
		return active() && !instance.sunMoon.isOn();
	}

	/** Minecrafts Sterne zeichnen? Die Nacht-Bilder haben eigene. */
	public static boolean hidesStars() {
		return active() && !instance.stars.isOn();
	}

	/** Helligkeit des Himmels aus der Uhrzeit, wie Minecraft sie für das Tageslicht rechnet. */
	private static float dayAmount(ClientLevel level) {
		if (level == null) {
			return 1.0F;
		}
		double part = Mth.frac(level.getDayTime() / 24000.0 - 0.25);
		double angle = (part * 2.0 + (0.5 - Math.cos(part * Math.PI) / 2.0)) / 3.0;
		float light = Mth.clamp((float) Math.cos(angle * 2.0 * Math.PI) * 2.0F + 0.35F, 0.0F, 1.0F);
		return light * light * (3.0F - 2.0F * light);
	}
}
