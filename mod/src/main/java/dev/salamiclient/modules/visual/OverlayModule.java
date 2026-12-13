package dev.salamiclient.modules.visual;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.resources.Identifier;
import net.minecraft.util.ARGB;

import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;

/**
 * Overlay: Dinge, für die man sonst ein Texturenpaket braucht – farbige Inventar-Fenster, Erze mit
 * Rand und klares Glas. Die Texturen werden beim Laden geändert ({@code SpriteContentsMixin},
 * {@code SimpleTextureMixin}); das funktioniert auch über einem Texturenpaket. Jede Änderung der
 * Einstellungen lädt die Texturen einmal neu, sobald das Salami-Menü zu ist.
 */
public final class OverlayModule extends Module {
	/** Farbe des Rands je Erz (Name der Textur ohne {@code block/} und ohne {@code deepslate_}). */
	private static final Map<String, Integer> ORES = Map.ofEntries(
		Map.entry("coal_ore", 0xFF1E1E1E),
		Map.entry("iron_ore", 0xFFE2B79A),
		Map.entry("copper_ore", 0xFFE67A4E),
		Map.entry("gold_ore", 0xFFFCEE4B),
		Map.entry("redstone_ore", 0xFFFF1A1A),
		Map.entry("emerald_ore", 0xFF17DD62),
		Map.entry("lapis_ore", 0xFF2F6BE0),
		Map.entry("diamond_ore", 0xFF4AEDD9),
		Map.entry("nether_gold_ore", 0xFFFCEE4B),
		Map.entry("nether_quartz_ore", 0xFFF4EEE4),
		Map.entry("ancient_debris_side", 0xFFD9967F),
		Map.entry("ancient_debris_top", 0xFFD9967F));

	/** Grau der Fensterfläche in Minecrafts Inventar-Bildern: bekommt genau die gewählte Farbe. */
	private static final float PANEL = 0xC6 / 255.0F;

	private static OverlayModule instance;
	/** Einstellungen, mit denen die Texturen zuletzt geladen wurden (0 = aus). */
	private static volatile int applied;
	private static CompletableFuture<Void> reloading;

	private final BoolSetting gui = add(new BoolSetting("gui", true));
	private final ColorSetting guiColor = add(new ColorSetting("gui_color", 0xFF8E5BD9).noChroma().noAlpha());
	private final BoolSetting ores = add(new BoolSetting("ores", true));
	private final BoolSetting glass = add(new BoolSetting("glass", true));

	public OverlayModule() {
		super("overlay", Category.VISUAL);
		instance = this;
	}

	/** Jeden Tick (auch im Hauptmenü): Texturen neu laden, wenn sich etwas geändert hat. */
	public static void tick() {
		Minecraft mc = Minecraft.getInstance();
		if (instance == null || wanted() == applied || (reloading != null && !reloading.isDone())) {
			return;
		}
		// nicht bei jedem Schritt am Farbregler: erst, wenn das Salami-Menü zu ist
		if (mc.screen != null && mc.screen.getClass().getName().startsWith("dev.salamiclient.")) {
			return;
		}
		applied = wanted();
		reloading = mc.reloadResourcePacks();
	}

	/** Sind die Texturen auf dem Stand der Einstellungen (kein Neuladen offen)? */
	public static boolean settled() {
		return wanted() == applied && (reloading == null || reloading.isDone());
	}

	private static int wanted() {
		return 31 * ownState() + ClearFluidModule.textureState();
	}

	private static int ownState() {
		OverlayModule m = instance;
		if (m == null || !m.isEnabled()) {
			return 0;
		}
		return Objects.hash(m.gui.isOn(), m.guiColor.argb(), m.ores.isOn(), m.glass.isOn()) | 1;
	}

	/** Minecrafts Farbe für Beschriftungen in Fenstern. */
	private static final int LABEL = 0xFF404040;

	/**
	 * Für {@code ContainerTextMixin}: Auf einem dunkel eingefärbten Fenster ist die dunkelgraue Schrift
	 * kaum zu lesen – dort fast weiß. Nur in Fenstern mit Inventar und nur genau diese eine Farbe.
	 */
	public static int windowText(int color) {
		OverlayModule m = instance;
		if (color != LABEL || m == null || !m.isEnabled() || !m.gui.isOn()) {
			return color;
		}
		Minecraft mc = Minecraft.getInstance();
		if (!(mc.screen instanceof AbstractContainerScreen<?>)) {
			return color;
		}
		int tint = m.guiColor.argb();
		float light = (ARGB.red(tint) * 0.299F + ARGB.green(tint) * 0.587F + ARGB.blue(tint) * 0.114F) / 255.0F;
		return light < 0.55F ? 0xFFF4F0F8 : color;
	}

	/** Für {@code SpriteContentsMixin}: ein Bild aus einem Atlas (Blöcke, GUI) vor dem Zusammensetzen. */
	public static void editSprite(Identifier name, NativeImage image) {
		OverlayModule m = instance;
		applied = wanted();
		if (m == null || !m.isEnabled() || image == null) {
			return;
		}
		String path = name.getPath();
		if (path.startsWith("block/")) {
			String block = path.substring("block/".length());
			Integer ore = ORES.get(block.startsWith("deepslate_") ? block.substring("deepslate_".length()) : block);
			if (ore != null && m.ores.isOn()) {
				outline(image, ore);
			} else if (m.glass.isOn() && (block.equals("glass") || block.endsWith("_stained_glass"))) {
				clear(image);
			}
		} else if (m.gui.isOn() && (path.startsWith("container/") || path.startsWith("recipe_book/"))) {
			tint(image, m.guiColor.argb());
		}
	}

	/** Für {@code SimpleTextureMixin}: ein einzelnes Bild (die Fenster von Inventar, Kiste, Werkbank …). */
	public static void editTexture(Identifier id, NativeImage image) {
		OverlayModule m = instance;
		applied = wanted();
		if (m != null && m.isEnabled() && m.gui.isOn() && image != null && id.getPath().startsWith("textures/gui/container/")) {
			tint(image, m.guiColor.argb());
		}
	}

	/** Rand in der Farbe des Erzes; bei Texturenpaketen mit mehr Pixeln entsprechend dicker. */
	private static void outline(NativeImage image, int argb) {
		int w = image.getWidth();
		int h = Math.min(image.getHeight(), w); // bei animierten Bildern nur das erste (Erze sind es nie)
		int border = Math.max(1, w / 16);
		for (int y = 0; y < h; y++) {
			for (int x = 0; x < w; x++) {
				if (x < border || y < border || x >= w - border || y >= h - border) {
					image.setPixel(x, y, argb);
				}
			}
		}
	}

	/** Glas: nur der Rahmen bleibt, die Schlieren in der Mitte verschwinden. */
	private static void clear(NativeImage image) {
		int w = image.getWidth();
		int h = image.getHeight();
		int border = Math.max(1, w / 16);
		for (int y = 0; y < h; y++) {
			int inFrame = y % w; // animierte Texturen: Bilder untereinander
			for (int x = 0; x < w; x++) {
				if (x >= border && x < w - border && inFrame >= border && inFrame < w - border) {
					image.setPixel(x, y, 0);
				}
			}
		}
	}

	/**
	 * Graue Flächen einfärben, Licht und Schatten behalten: das Fenster-Grau wird zur gewählten Farbe,
	 * Helleres geht Richtung Weiß, Dunkleres Richtung Schwarz. Bunte Stellen (Flammen, Pfeile in Farbe)
	 * bleiben, wie sie sind.
	 */
	private static void tint(NativeImage image, int argb) {
		float tr = ARGB.red(argb) / 255.0F;
		float tg = ARGB.green(argb) / 255.0F;
		float tb = ARGB.blue(argb) / 255.0F;
		for (int y = 0; y < image.getHeight(); y++) {
			for (int x = 0; x < image.getWidth(); x++) {
				int pixel = image.getPixel(x, y);
				int a = ARGB.alpha(pixel);
				int r = ARGB.red(pixel);
				int g = ARGB.green(pixel);
				int b = ARGB.blue(pixel);
				int max = Math.max(r, Math.max(g, b));
				int min = Math.min(r, Math.min(g, b));
				if (a == 0 || max - min > 24) {
					continue;
				}
				float light = (r + g + b) / 765.0F;
				float nr;
				float ng;
				float nb;
				if (light <= PANEL) {
					float k = light / PANEL;
					nr = tr * k;
					ng = tg * k;
					nb = tb * k;
				} else {
					float k = (light - PANEL) / (1.0F - PANEL);
					nr = tr + (1.0F - tr) * k;
					ng = tg + (1.0F - tg) * k;
					nb = tb + (1.0F - tb) * k;
				}
				image.setPixel(x, y, ARGB.color(a, Math.round(nr * 255), Math.round(ng * 255), Math.round(nb * 255)));
			}
		}
	}
}
