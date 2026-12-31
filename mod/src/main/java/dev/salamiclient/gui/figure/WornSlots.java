package dev.salamiclient.gui.figure;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.ShieldTextures;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Wearing;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.gui.wardrobe.Kit;
import dev.salamiclient.gui.wardrobe.Notes;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.util.List;
import java.util.Objects;

/**
 * „Angelegt“ unter der Figur ({@link FigureStage}): zwölf Plätze, je einer für alles, was man zugleich tragen kann. Ein
 * Klick auf ein Teil legt es ab, ein Klick auf einen leeren Platz führt dorthin, wo man es findet.
 */
public final class WornSlots {
	/** Ein Platz: wohin er führt, sein Symbol und der Ausschnitt des Bildes darin (x, y, Breite, Höhe). */
	public enum Slot {
		TOP(CosmeticsScreen.Tab.HATS, "tab_hats", -3, 0.5F, 34, 29),
		HEAD(CosmeticsScreen.Tab.HATS, "hats", -3, 0.5F, 34, 29),
		FACE(CosmeticsScreen.Tab.HATS, "slot_face", -7, -4, 42, 36),
		CAPE(CosmeticsScreen.Tab.CAPES, "tab_capes", 8, 1.5F, 12, 18),
		NECK(CosmeticsScreen.Tab.BELTS, "slot_neck", -4, -6, 36, 31),
		HIP(CosmeticsScreen.Tab.BELTS, "belts", -8, -9, 41, 36),
		BACK(CosmeticsScreen.Tab.BELTS, "kits", -3, -3, 34, 29),
		TAIL(CosmeticsScreen.Tab.BELTS, "slot_tail", -3, -8, 34, 29),
		WINGS(CosmeticsScreen.Tab.WINGS, "tab_wings", 0.5F, 0.5F, 27, 23),
		BUDDY(CosmeticsScreen.Tab.BUDDIES, "tab_buddies", 2, 2, 24, 17),
		BUDDY_2(CosmeticsScreen.Tab.BUDDIES, "tab_buddies", 2, 2, 24, 17),
		SHIELD(CosmeticsScreen.Tab.SHIELDS, "tab_shields", 8, 2, 12, 17);

		final CosmeticsScreen.Tab tab;
		final String icon;
		final float[] seat;

		Slot(CosmeticsScreen.Tab tab, String icon, float... seat) {
			this.tab = tab;
			this.icon = icon;
			this.seat = seat;
		}

		public CosmeticsScreen.Tab tab() {
			return tab;
		}

		String label() {
			String name = this == BUDDY_2 ? "buddy" : name().toLowerCase(java.util.Locale.ROOT);
			return I18n.get("salami.cosmetics.slot." + name);
		}
	}

	/** Was auf einem Platz liegt: Kachel-Schlüssel, Name und das Teil selbst. */
	public record Item(String key, String name, Object part) {}

	private static final int[] TAKE_OFF = {90, 212, 137, 224};
	private static final int W = 28;
	private static final int H = 21;

	private WornSlots() {}

	private static int[] rect(Slot slot) {
		return Kit.rect(10 + slot.ordinal() % 4 * 33, 226 + slot.ordinal() / 4 * 25, W, H);
	}

	/** Überschrift links und ein Schrift-Knopf rechts, über den Plätzen oder der Schnellwahl. */
	public static void head(GuiGraphics g, Font font, String title, String label, int mx, int my) {
		Kit.right(g, font, Archivo.Face.TEXT, label, 137, 216.1F, 5.7F, 62, SalamiWindow.inside(TAKE_OFF, mx, my) ? Schnitt.WHITE : Kit.ON_RED);
		Kit.text(g, font, Archivo.Face.BOLD, title, 10, 215, 6.6F, 62, Schnitt.CREAM);
	}

	/** Der Schrift-Knopf aus {@link #head}. */
	public static boolean hitAction(double x, double y) {
		return SalamiWindow.inside(TAKE_OFF, x, y);
	}

	/** Gibt es den Platz? Ohne Schild-Recht zeigt der letzte einen dritten Buddy oder bleibt leer. */
	private static boolean exists(Slot slot) {
		return slot != Slot.SHIELD || !ShieldCatalog.available().isEmpty() || MenuFigure.buddies().size() > 2;
	}

	/** Das Teil auf dem Platz, auch ein nur anprobiertes. */
	public static @Nullable Item item(Slot slot) {
		return switch (slot) {
			case TOP, HEAD, FACE -> {
				Hat.Slot wanted = Hat.Slot.valueOf(slot.name());
				yield MenuFigure.hats().stream().filter(hat -> (hat.anchor() == Hat.Anchor.HEAD ? hat.slot() : Hat.Slot.TOP) == wanted)
					.map(hat -> new Item("hat:" + hat.id(), hat.displayName(), hat)).findFirst().orElse(null);
			}
			case NECK, HIP, BACK, TAIL -> {
				Belt.Slot wanted = Belt.Slot.valueOf(slot.name());
				yield MenuFigure.wornBelts().stream().filter(belt -> belt.slot() == wanted)
					.map(belt -> new Item("belt:" + belt.id(), belt.displayName(), belt)).findFirst().orElse(null);
			}
			case CAPE -> {
				ClientAsset.Texture cape = MenuFigure.skin().cape();
				String tried = MenuFigure.tried();
				boolean own = !Wearing.cape().isEmpty() || tried != null;
				yield cape == null || !own ? null : new Item("cape", I18n.get("salami.cosmetics.kind.capes"), cape);
			}
			case WINGS -> {
				Wings wings = MenuFigure.wornWings();
				yield wings == null ? null : new Item("wings:" + wings.id(), wings.displayName(), wings);
			}
			case BUDDY -> buddy(0);
			case BUDDY_2 -> buddy(1);
			case SHIELD -> {
				if (ShieldCatalog.available().isEmpty()) {
					yield buddy(2);
				}
				ShieldCatalog.Shield shield = MenuFigure.shield();
				yield shield == null ? null : new Item("shield:" + shield.id(), shield.displayName(), shield);
			}
		};
	}

	private static @Nullable Item buddy(int index) {
		List<BuddyModule.Wish> buddies = MenuFigure.buddies();
		if (index >= buddies.size()) {
			return null;
		}
		Hat buddy = buddies.get(index).buddy();
		return new Item("buddy:" + buddy.id(), CosmeticsScreen.buddyName(buddy), buddy);
	}

	public static void draw(GuiGraphics g, Font font, int mx, int my) {
		head(g, font, I18n.get("salami.cosmetics.equipped_badge"), I18n.get("salami.cosmetics.take_all_off"), mx, my);
		String tried = MenuFigure.tried();
		for (Slot slot : Slot.values()) {
			if (!exists(slot)) {
				continue;
			}
			int[] r = rect(slot);
			Item item = item(slot);
			boolean hover = SalamiWindow.inside(r, mx, my);
			boolean trying = tried != null && item != null && (item.key().equals(tried) || slot == Slot.CAPE && isCape(tried));
			Kit.box(g, r, Schnitt.R_FIELD, hover || trying ? Kit.RED_DEEP_HI : Kit.RED_DEEP);
			if (item == null) {
				int color = hover ? Schnitt.CREAM : Kit.ON_RED;
				Kit.icon(g, slot.icon, r[0] + 10.5F, r[1] + 3, 7, color);
				Kit.centered(g, font, Archivo.Face.TEXT, slot.label(), r[0] + 14, r[1] + 11.5F, 5.7F, W - 2, color);
				continue;
			}
			boolean hidden = MenuFigure.capeInView() && (item.part() instanceof Wings || item.part() instanceof Belt belt && MenuFigure.coversCape(belt));
			picture(g, slot, item.part(), r, hidden ? 0x80FFFFFF : 0xFFFFFFFF);
			if (hover || trying) {
				Kit.outline(g, r, Schnitt.R_FIELD, Schnitt.CREAM);
			}
			if (hover && !trying) {
				Kit.plate(g, r[0] + 16, r[1] + 1, "menu_close", 7, Kit.RED_DEEP, Schnitt.CREAM);
			} else if (hidden) {
				Kit.plate(g, r[0] + 16, r[1] + 1, "hide_armor", 7, Kit.RED_DEEP, Schnitt.CREAM);
			}
			int more = MenuFigure.buddies().size() - 2;
			if (slot == Slot.BUDDY_2 && more > 0 && !ShieldCatalog.available().isEmpty()) {
				Archivo.fitted(g, font, Archivo.Face.BOLD, "+" + more, r[0] + 2.5F, r[1] + 5.5F, 5.7F, 12, Schnitt.CREAM);
			}
		}
	}

	private static boolean isCape(String key) {
		return key.startsWith("builtin:") || key.startsWith("official:") || key.startsWith("own:") || key.equals("custom") || key.startsWith("outfit:");
	}

	private static void picture(GuiGraphics g, Slot slot, Object part, int[] r, int tint) {
		float[] s = slot == Slot.SHIELD && part instanceof Hat ? Slot.BUDDY.seat : slot.seat;
		float x = r[0] + s[0];
		float y = r[1] + s[1];
		if (part instanceof ClientAsset.Texture cape) {
			FigureIcons.cape(g, cape.texturePath(), 64, x, y, s[2], s[3], tint);
			return;
		}
		if (part instanceof ShieldCatalog.Shield shield) {
			shield(g, shield, x, y, s[2], s[3], tint);
			return;
		}
		boolean alone = slot == Slot.BUDDY || slot == Slot.BUDDY_2 || slot == Slot.SHIELD;
		Picture picture = part instanceof Belt belt ? FigureIcons.belt(belt) : part instanceof Wings wings ? FigureIcons.wings(wings)
			: alone ? FigureIcons.buddy((Hat) part) : FigureIcons.hat((Hat) part);
		if (picture != null) {
			g.enableScissor(r[0] + 1, r[1] + 1, r[2] - 1, r[3] - 1);
			picture.contain(g, x, y, s[2], s[3], alone, tint);
			g.disableScissor();
		}
	}

	/** Vorderseite eines Schildes: im 64x64-Layout bei (1,1), 12x22 Pixel. {@code false}, solange das Bild lädt. */
	public static boolean shield(GuiGraphics g, ShieldCatalog.Shield shield, float x, float y, float w, float h, int tint) {
		Identifier texture = ShieldTextures.texture(shield, ShieldsModule.animationsOn());
		int size = ShieldTextures.size(shield);
		if (texture == null || size < 64) {
			return false;
		}
		int k = size / 64;
		float scale = Math.min(w / 12F, h / 22F);
		Picture.blit(g, texture, x + (w - 12F * scale) / 2F, y + (h - 22F * scale) / 2F, 12F * scale, 22F * scale, k, k, 12 * k, 22 * k, size, size, tint);
		return true;
	}

	/** Wie viele Teile du trägst. */
	public static int count() {
		return Wearing.now().count();
	}

	/** Platz unter der Maus oder {@code null}. */
	public static @Nullable Slot hit(double x, double y) {
		for (Slot slot : Slot.values()) {
			if (exists(slot) && SalamiWindow.inside(rect(slot), x, y)) {
				return slot;
			}
		}
		return null;
	}

	/** Lage eines Platzes ({@code head}, {@code buddy_2}) oder des Knopfes „Alles ablegen“ ({@code all}) – für Tests. */
	public static int[] rectOf(String name) {
		return name.equals("all") ? TAKE_OFF : rect(Slot.valueOf(name.toUpperCase(java.util.Locale.ROOT)));
	}

	/**
	 * Legt ab, was auf dem Platz liegt; {@code false}, wenn dort nichts ist. Zeigt der Platz gerade eine Anprobe, endet nur
	 * sie: Was du wirklich trägst, war dort nicht zu sehen.
	 */
	public static boolean takeOff(Slot slot, Notes notes) {
		boolean trying = MenuFigure.tried() != null;
		Item shown = item(slot);
		MenuFigure.takeOffTried();
		Item item = item(slot);
		if (trying && !Objects.equals(shown, item)) {
			return true;
		}
		if (item == null) {
			return false;
		}
		String id = item.key().substring(item.key().indexOf(':') + 1);
		notes.say(I18n.get("salami.cosmetics.taken_off", item.name()));
		if (item.part() instanceof Belt && BeltsModule.instance() != null) {
			BeltsModule.instance().takeOff(id);
		} else if (item.part() instanceof Wings && WingsModule.instance() != null) {
			WingsModule.instance().choose(null);
		} else if (item.part() instanceof ShieldCatalog.Shield && ShieldsModule.instance() != null) {
			ShieldsModule.instance().choose(null);
		} else if (item.key().startsWith("buddy:") && BuddyModule.instance() != null) {
			BuddyModule.instance().takeOff(id);
		} else if (item.part() instanceof Hat && HatsModule.instance() != null) {
			HatsModule.instance().takeOff(id);
		} else if (slot == Slot.CAPE) {
			Wearing.cape("", error -> notes.warn(I18n.get(error)), () -> {});
		}
		SalamiClient.get().config().markDirty();
		return true;
	}

	/** Alles ablegen, auch Schild und Mini Me; „Zurück“ zieht es wieder an. */
	public static void takeAllOff(Notes notes) {
		MenuFigure.takeOffTried();
		Outfits.Before before = Outfits.before();
		notes.undoable(I18n.get("salami.cosmetics.all_off"), () -> Outfits.restore(before, error -> notes.warn(I18n.get(error))));
		Wearing.put(Look.NOTHING, error -> notes.warn(I18n.get(error)));
	}
}
