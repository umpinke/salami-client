package dev.salamiclient.gui.figure;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Locale;

/** „Angelegt“ unter der Figur ({@link FigureStage}): ein Platz je Art, leer mit einem Plus, dazu „Alles ablegen“. */
public final class WornSlots {
	private enum Slot {
		CAPE(CosmeticsScreen.Tab.CAPES), HAT(CosmeticsScreen.Tab.HATS), BODY(CosmeticsScreen.Tab.BELTS), WINGS(CosmeticsScreen.Tab.WINGS),
		BUDDY(CosmeticsScreen.Tab.BUDDIES);

		final CosmeticsScreen.Tab tab;

		Slot(CosmeticsScreen.Tab tab) {
			this.tab = tab;
		}
	}

	private static final int HEAD_Y = 247;

	private WornSlots() {}

	private static int[] rect(int index) {
		int x = 8 + Math.round(index * 30.75F);
		return new int[] {x, 259, x + 28, 287};
	}

	/** Schrift-Knopf {@code label} rechts über den Plätzen, Oberkante bei {@code y}. */
	public static int[] action(Font font, String label, int y) {
		int w = Math.round(Archivo.width(font, Archivo.Face.TEXT, label, 6.5F));
		return new int[] {FigureStage.STAGE - 8 - w - 3, y, FigureStage.STAGE - 5, y + 10};
	}

	/** Überschrift links und der Schrift-Knopf rechts. */
	public static void head(GuiGraphics g, Font font, String title, String label, int y, int mx, int my) {
		int[] r = action(font, label, y);
		float middle = y + 5F;
		Archivo.fitted(g, font, Archivo.Face.BOLD, title, 8, middle, 6.7F, r[0] - 12, Schnitt.CREAM);
		Archivo.right(g, font, Archivo.Face.TEXT, label, FigureStage.STAGE - 8, middle, 6.5F, 80,
			SalamiWindow.inside(r, mx, my) ? Schnitt.WHITE : FigureStage.ON_RED);
	}

	public static void draw(GuiGraphics g, Font font, int mx, int my) {
		head(g, font, I18n.get("salami.cosmetics.equipped_badge"), I18n.get("salami.cosmetics.take_all_off"), HEAD_Y, mx, my);
		Slot tried = tried();
		for (Slot slot : Slot.values()) {
			int[] r = rect(slot.ordinal());
			GuiDraw.rounded(g, r[0], r[1], 28, 28, Schnitt.R_FIELD,
				SalamiWindow.inside(r, mx, my) ? FigureStage.RED_DARK_HI : FigureStage.RED_DARK);
			Object worn = worn(slot);
			if (worn instanceof ClientAsset.Texture cape) {
				FigureIcons.cape(g, cape.texturePath(), 64, r[0] + 7, r[1] + 3, 14, 22, 0xFFFFFFFF);
			} else if (worn != null) {
				Identifier texture = picture(worn, slot == Slot.BUDDY);
				if (texture != null) {
					FigureIcons.blit(g, texture, r[0] + 1, r[1] + 2, 26, 25, 0xFFFFFFFF);
				}
			} else {
				ModIcons.draw(g, "menu_plus", r[0] + 10, r[1] + 10, 8, 0xFFC77468);
			}
			boolean trying = slot == tried;
			if (trying) {
				GuiDraw.roundedOutline(g, r[0], r[1], 28, 28, Schnitt.R_FIELD, Schnitt.CREAM);
			}
			Archivo.centered(g, font, trying ? Archivo.Face.BOLD : Archivo.Face.TEXT,
				I18n.get("salami.cosmetics.slot." + (trying ? "trying" : slot.name().toLowerCase(Locale.ROOT))),
				r[0] + 14, r[3] + 7, 5.7F, 30, trying ? Schnitt.WHITE : FigureStage.ON_RED);
		}
	}

	/** Der Platz des Teils, das die Figur nur anprobiert. */
	private static @Nullable Slot tried() {
		String key = MenuFigure.tried();
		return key == null ? null : key.startsWith("hat:") ? Slot.HAT : key.startsWith("belt:") ? Slot.BODY : key.startsWith("wings:") ? Slot.WINGS
			: key.startsWith("buddy:") ? Slot.BUDDY : Slot.CAPE;
	}

	private static @Nullable Object worn(Slot slot) {
		return switch (slot) {
			case CAPE -> MenuFigure.skin().cape();
			case HAT -> MenuFigure.hats().stream().reduce((a, b) -> tried() == Slot.HAT ? b : a).orElse(null);
			case BODY -> MenuFigure.belts().stream().reduce((a, b) -> tried() == Slot.BODY ? b : a).orElse(null);
			case WINGS -> MenuFigure.wings();
			case BUDDY -> MenuFigure.buddies().stream().map(BuddyModule.Wish::buddy).reduce((a, b) -> tried() == Slot.BUDDY ? b : a).orElse(null);
		};
	}

	private static @Nullable Identifier picture(Object worn, boolean buddy) {
		return worn instanceof Belt belt ? FigureIcons.belt(belt) : worn instanceof Wings wings ? FigureIcons.wings(wings)
			: worn instanceof Hat hat ? buddy ? FigureIcons.buddy(hat) : FigureIcons.hat(hat) : null;
	}

	/** Wie viele Teile die Figur trägt (mit Cape). */
	public static int count() {
		return MenuFigure.hats().size() + MenuFigure.belts().size() + MenuFigure.buddies().size() + (MenuFigure.wings() != null ? 1 : 0)
			+ (MenuFigure.skin().cape() != null ? 1 : 0);
	}

	public static boolean hitTakeOff(Font font, double x, double y) {
		return SalamiWindow.inside(action(font, I18n.get("salami.cosmetics.take_all_off"), HEAD_Y), x, y);
	}

	/** Reiter zum Platz unter der Maus oder {@code null}. */
	public static CosmeticsScreen.@Nullable Tab hit(double x, double y) {
		for (Slot slot : Slot.values()) {
			if (SalamiWindow.inside(rect(slot.ordinal()), x, y)) {
				return slot.tab;
			}
		}
		return null;
	}

	/** Alles ablegen, was die Figur trägt; Mini Me und Schild bleiben. {@code false}, wenn das Speichern scheitert. */
	public static boolean takeAllOff() {
		MenuFigure.takeOffTried();
		if (HatsModule.instance() != null) {
			HatsModule.instance().choose(null);
		}
		if (BeltsModule.instance() != null) {
			BeltsModule.instance().choose(null);
		}
		if (WingsModule.instance() != null) {
			WingsModule.instance().choose(null);
		}
		if (BuddyModule.instance() != null) {
			BuddyModule.instance().choose(null);
		}
		SalamiClient.get().config().markDirty();
		CapesModule capes = CapesModule.instance();
		if (capes == null) {
			return true;
		}
		try {
			Path dir = CapeLibrary.launcherDir();
			if (dir != null) {
				CapeLibrary.select(dir, null);
				capes.choose(CapesModule.Cape.LAUNCHER);
			} else {
				capes.choose(CapesModule.Cape.NONE);
			}
			return true;
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Cape konnte nicht abgelegt werden: {}", e.toString());
			return false;
		}
	}
}
