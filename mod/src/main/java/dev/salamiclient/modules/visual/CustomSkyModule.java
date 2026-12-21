package dev.salamiclient.modules.visual;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.render.CustomSkyImage;
import dev.salamiclient.setting.ActionSetting;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.material.FogType;
import org.joml.Vector4f;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Custom Sky: ein gemalter Himmel statt des einfarbigen – ohne Texturenpaket. Jeder Himmel hat ein
 * Bild für den Tag und eins für die Nacht; dazwischen wird mit der Tageszeit überblendet.
 * Gezeichnet in {@code SkyRendererMixin}, die Bilder kommen aus {@code branding/generate_skies.py}.
 */
public final class CustomSkyModule extends Module {
	public enum Sky {
		SUMMER(0.74F, 0.86F, 0.98F, 0.04F, 0.065F, 0.15F),
		SUNSET(1.0F, 0.72F, 0.42F, 0.3F, 0.1F, 0.22F),
		AURORA(0.86F, 0.94F, 0.98F, 0.02F, 0.09F, 0.11F),
		GALAXY(0.66F, 0.78F, 0.97F, 0.03F, 0.02F, 0.09F),
		CANDY(1.0F, 0.8F, 0.9F, 0.22F, 0.09F, 0.3F),
		/** Eigenes Bild aus dem Ordner, siehe {@link CustomSkyImage}. */
		CUSTOM(0, 0, 0, 0, 0, 0);

		/** Farbe am Horizont des Tag- und des Nacht-Bilds (wie in generate_skies.py) – für den Nebel. */
		private final float[] dayFog;
		private final float[] nightFog;

		Sky(float dr, float dg, float db, float nr, float ng, float nb) {
			this.dayFog = new float[] {dr, dg, db};
			this.nightFog = new float[] {nr, ng, nb};
		}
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
	private final BoolSetting fog = add(new BoolSetting("fog", true));
	/** Dateiname im Ordner der eigenen Bilder (für den Himmel „Eigenes Bild“). */
	private final TextSetting image = add(new TextSetting("image", "", 80));
	private final ActionSetting nextImage = add(new ActionSetting("next_image", this::nextImage)
		.button("salami.module.custom_sky.setting.next_image.button"));
	private final ActionSetting folder = add(new ActionSetting("folder", CustomSkyModule::openFolder));

	private final Map<Sky, Identifier> day = new EnumMap<>(Sky.class);
	private final Map<Sky, Identifier> night = new EnumMap<>(Sky.class);

	public CustomSkyModule() {
		super("custom_sky", Category.VISUAL);
		for (Sky value : Sky.values()) {
			if (value == Sky.CUSTOM) {
				continue;
			}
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

	/** Im Render-Thread: Bild für den Tag. Das eigene Bild wird dabei geladen; bis es da ist (oder wenn es fehlt), Sommerwolken. */
	public static Identifier dayTexture() {
		if (custom()) {
			return CustomSkyImage.ID;
		}
		return instance.day.get(shown());
	}

	public static Identifier nightTexture() {
		return instance.night.get(shown());
	}

	/** Anteil des Tag-Bilds (0 = Nacht, 1 = Tag). Ein eigenes Bild ist immer ganz da. */
	public static float dayAmount() {
		if (custom()) {
			return 1.0F;
		}
		return switch (instance.time.get()) {
			case DAY -> 1.0F;
			case NIGHT -> 0.0F;
			case AUTO -> dayAmount(Minecraft.getInstance().level);
		};
	}

	private static boolean custom() {
		return instance.sky.get() == Sky.CUSTOM && CustomSkyImage.ready(instance.image.get());
	}

	private static Sky shown() {
		return instance.sky.get() == Sky.CUSTOM ? Sky.SUMMER : instance.sky.get();
	}

	/**
	 * Für {@code FogRendererMixin}: Nebel in der Farbe, die das Bild am Horizont hat – sonst endet die
	 * Welt in Minecrafts Himmelblau vor einem Himmel in ganz anderer Farbe. Nur der normale Nebel der
	 * Oberwelt (nicht Wasser, Lava, Nether).
	 */
	public static void fog(Vector4f color, FogType type) {
		if (!active() || !instance.fog.isOn() || type != FogType.ATMOSPHERIC || Minecraft.getInstance().level.dimension() != Level.OVERWORLD) {
			return;
		}
		if (NoFogModule.effectFog()) {
			return; // Blindheit und Dunkelheit bleiben schwarz
		}
		float[] day;
		float[] night;
		if (instance.sky.get() == Sky.CUSTOM && CustomSkyImage.loaded()) {
			day = CustomSkyImage.fog();
			night = day;
		} else {
			day = shown().dayFog;
			night = shown().nightFog;
		}
		// Das eigene Bild ist immer gleich hell. Fehlt es, steht der Ersatzhimmel nach Tageszeit da –
		// dann auch der Nebel nach Tageszeit.
		float amount = instance.sky.get() == Sky.CUSTOM && CustomSkyImage.loaded() ? 1.0F : dayAmount();
		// Regen und Gewitter dunkeln Minecrafts Nebel ab – das Verhältnis übernehmen
		float rain = 1.0F - Minecraft.getInstance().level.getRainLevel(1.0F) * 0.45F;
		color.x = Mth.lerp(amount, night[0], day[0]) * rain;
		color.y = Mth.lerp(amount, night[1], day[1]) * rain;
		color.z = Mth.lerp(amount, night[2], day[2]) * rain;
	}

	/** Knopf „Nächstes Bild“: wählt die nächste Datei im Ordner und stellt auf „Eigenes Bild“. */
	private void nextImage() {
		List<String> files = CustomSkyImage.files();
		if (files.isEmpty()) {
			openFolder();
			return;
		}
		int index = files.indexOf(image.get());
		image.set(files.get((index + 1) % files.size()));
		sky.set(Sky.CUSTOM);
	}

	/** Ordner der eigenen Bilder im Dateimanager öffnen. */
	private static void openFolder() {
		Path dir = CustomSkyImage.directory();
		try {
			Files.createDirectories(dir);
			String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
			String opener = os.contains("win") ? "explorer" : os.contains("mac") ? "open" : "xdg-open";
			new ProcessBuilder(opener, dir.toString()).start();
		} catch (Exception e) {
			SalamiClient.LOG.warn("Custom Sky: could not open {}", dir, e);
		}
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
		float light = Math.clamp((float) Math.cos(angle * 2.0 * Math.PI) * 2.0F + 0.35F, 0.0F, 1.0F);
		return light * light * (3.0F - 2.0F * light);
	}
}
