package dev.salamiclient.modules.visual;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.fog.FogData;
import net.minecraft.resources.Identifier;
import net.minecraft.tags.FluidTags;
import net.minecraft.util.ARGB;
import net.minecraft.world.level.material.FogType;

/**
 * Klares Wasser und klare Lava: fast kein Nebel, wenn man drin ist, und von außen durchsichtig. Die Durchsichtigkeit
 * steckt in den Texturen (so gilt sie auch mit Sodium); Änderungen laden sie neu, siehe {@link OverlayModule#tick()}.
 */
public abstract class ClearFluidModule extends Module {
	/** Dunst in Prozent auf {@link #hazeDistance} Blöcke; 0 = gar kein Nebel. */
	private final NumberSetting fog = add(new NumberSetting("fog", 15, 0, 50, 5));
	/** Deckkraft von außen in Prozent; 100 = wie in Minecraft. */
	private final NumberSetting opacity;
	private final String texture;

	/**
	 * Sichtweite bei 100 % Dunst. Der Regler darf nie dichter machen als Minecraft selbst – deshalb muss sein
	 * oberes Ende (50 %) bei Minecrafts eigener Sichtweite liegen, sonst tut der obere Teil des Reglers nichts:
	 * Wasser 96 Blöcke (also 48), Lava höchstens ein paar Blöcke (da reichen 16).
	 */
	private final float hazeDistance;
	private static final float FAR = 1.0e6F;

	private ClearFluidModule(String id, String texture, double opacity, float hazeDistance) {
		super(id, Category.VISUAL);
		this.texture = texture;
		this.hazeDistance = hazeDistance;
		this.opacity = add(new NumberSetting("opacity", opacity, 10, 100, 5));
	}

	public static final class Water extends ClearFluidModule {
		private static Water instance;

		private final BoolSetting overlay = add(new BoolSetting("overlay", true));

		public Water() {
			super("clear_water", "block/water_", 40, 48.0F);
			instance = this;
		}

		/** Für {@code ScreenEffectRendererMixin}: blauen Schleier unter Wasser weglassen? */
		public static boolean hidesOverlay() {
			return instance != null && instance.isEnabled() && instance.overlay.isOn();
		}
	}

	public static final class Lava extends ClearFluidModule {
		private static Lava instance;

		private final BoolSetting fire = add(new BoolSetting("fire", true));

		public Lava() {
			super("clear_lava", "block/lava_", 50, 16.0F);
			instance = this;
		}

		/** Für {@code ScreenEffectRendererMixin}: Feuer im Bild weglassen? Nur in der Lava – draußen sieht man, dass man brennt. */
		public static boolean hidesFire() {
			Minecraft mc = Minecraft.getInstance();
			return instance != null && instance.isEnabled() && instance.fire.isOn() && mc.player != null && mc.player.isEyeInFluid(FluidTags.LAVA);
		}

		/** Für {@code ItemBlockRenderTypesMixin} (bis 1.21.11): Lava als durchsichtige Schicht zeichnen? */
		public static boolean seeThrough() {
			return instance != null && instance.alpha() < 100;
		}
	}

	int alpha() {
		return isEnabled() ? opacity.get().intValue() : 100;
	}

	/** Für {@code NoFogModule}: Minecrafts dichten Nebel in dieser Flüssigkeit durch leichten Dunst ersetzen. */
	static void applyFog(FogData fog, FogType type) {
		ClearFluidModule m = type == FogType.WATER ? Water.instance : type == FogType.LAVA ? Lava.instance : null;
		if (m == null || !m.isEnabled()) {
			return;
		}
		float haze = m.fog.get().floatValue() / 100.0F;
		fog.environmentalStart = haze <= 0.0F ? FAR : 0.0F;
		fog.environmentalEnd = m.fogEnd(fog.environmentalEnd);
	}

	/** Für Gametests: Sichtweite (Blöcke) in dieser Flüssigkeit bei der eingestellten Dunst-Stärke, wenn Minecraft {@code vanillaEnd} hätte. */
	public float fogEnd(float vanillaEnd) {
		float haze = fog.get().floatValue() / 100.0F;
		// nie dichter als in Minecraft
		return haze <= 0.0F ? FAR : Math.max(hazeDistance / haze, vanillaEnd);
	}

	/** Stand der Texturen: ändert er sich, müssen sie neu geladen werden (0 = wie in Minecraft). */
	static int textureState() {
		return Water.instance == null || Lava.instance == null ? 0
			: (100 - Water.instance.alpha()) * 101 + 100 - Lava.instance.alpha();
	}

	/** Für {@code SpriteContentsMixin}: Wasser- und Lavatexturen durchsichtiger machen. */
	public static void editSprite(Identifier name, NativeImage image) {
		fade(Water.instance, name, image);
		fade(Lava.instance, name, image);
	}

	private static void fade(ClearFluidModule m, Identifier name, NativeImage image) {
		if (m == null || image == null || m.alpha() >= 100 || !name.getPath().startsWith(m.texture)) {
			return;
		}
		float factor = m.alpha() / 100.0F;
		for (int y = 0; y < image.getHeight(); y++) {
			for (int x = 0; x < image.getWidth(); x++) {
				int pixel = image.getPixel(x, y);
				image.setPixel(x, y, ARGB.color(Math.round(ARGB.alpha(pixel) * factor), pixel));
			}
		}
	}
}
