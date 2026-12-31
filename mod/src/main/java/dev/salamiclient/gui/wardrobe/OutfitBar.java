package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Outfit;
import dev.salamiclient.cosmetics.outfits.OutfitStore;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.cosmetics.outfits.Wearing;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;

import java.io.IOException;
import java.util.List;

/** Die Leiste über der Figur: welches Outfit du trägst, ob du es verändert hast, speichern und zum nächsten wechseln. */
public final class OutfitBar {
	private static final int[] BAR = {10, 34, 137, 58};
	private static final int[] BACK = {10, 34, 26, 58};
	private static final int[] NEXT = {121, 34, 137, 58};
	private static final int[] SAVE = {76, 39, 121, 53};

	private OutfitBar() {}

	private static boolean canSave() {
		return Outfits.active() == null ? Wearing.now().count() > 0 : !Outfits.changes().none();
	}

	public static void draw(GuiGraphics g, Font font, int mx, int my) {
		Kit.box(g, BAR, Schnitt.R_FIELD, Kit.RED_DEEP);
		Outfit active = Outfits.active();
		boolean save = canSave();
		boolean several = !Outfits.all().isEmpty();
		Kit.icon(g, "menu_left", 14, 42, 8, !several ? 0x60F3C9B8 : Kit.inside(BACK, mx, my) ? Schnitt.WHITE : Schnitt.CREAM);
		Kit.icon(g, "menu_open", 125, 42, 8, !several ? 0x60F3C9B8 : Kit.inside(NEXT, mx, my) ? Schnitt.WHITE : Schnitt.CREAM);
		int room = save ? 48 : 93;
		Kit.text(g, font, Archivo.Face.BOLD, active == null ? I18n.get("salami.outfits.own_look") : active.name(), 26, 39.3F, 7, room, Schnitt.CREAM);
		Kit.text(g, font, Archivo.Face.TEXT, state(active), 26, 48.7F, 5.7F, room, Kit.ON_RED);
		if (save) {
			// während einer Anprobe matt: gespeichert würde, was du wirklich trägst
			boolean matte = MenuFigure.tried() != null;
			Kit.button(g, font, SAVE, "menu_save", I18n.get("salami.outfits.save"), 5.9F, Schnitt.R_FIELD,
				matte ? Kit.RED_DEEP_HI : Kit.inside(SAVE, mx, my) ? Schnitt.CREAM_HI : Kit.CREAM, matte ? Kit.ON_RED : Kit.ON_CREAM);
		}
	}

	private static String state(Outfit active) {
		if (active == null) {
			return I18n.get("salami.outfits.none_worn");
		}
		Look.Difference changes = Outfits.changes();
		if (changes.none()) {
			return parts(Outfits.split(active).available().count()) + " · " + I18n.get("salami.outfits.saved");
		}
		return changes.things() == 1 ? I18n.get("salami.outfits.changed." + changes.kind()) : I18n.get("salami.outfits.changed", changes.things());
	}

	/** „1 Teil“, „7 Teile“. */
	public static String parts(int count) {
		return I18n.get(count == 1 ? "salami.cosmetics.count_one" : "salami.cosmetics.count", count);
	}

	/** Klick in die Leiste; {@code open} führt zu den Outfits. */
	public static boolean clicked(double x, double y, Notes notes, Runnable open) {
		if (!Kit.inside(BAR, x, y)) {
			return false;
		}
		if (canSave() && Kit.inside(SAVE, x, y)) {
			save(notes);
		} else if (Kit.inside(BACK, x, y) || Kit.inside(NEXT, x, y)) {
			Outfit next = Outfits.neighbor(Kit.inside(NEXT, x, y) ? 1 : -1);
			if (next == null) {
				notes.say(I18n.get("salami.outfits.empty") + ". " + I18n.get("salami.outfits.empty_hint"));
			} else {
				wear(next, notes);
			}
		} else {
			open.run();
		}
		return true;
	}

	/** Legt ein Outfit an und sagt, was fehlt. Ungespeicherte Änderungen holt „Zurück“ wieder. */
	public static void wear(Outfit outfit, Notes notes) {
		MenuFigure.takeOffTried();
		Outfits.Before before = Outfits.before();
		Outfit old = Outfits.active();
		boolean lost = old == null ? before.look().count() > 0 : !Outfits.changes().none();
		Wearing.Split split = Outfits.wear(outfit, error -> notes.warn(I18n.get(error)));
		String missing = missing(split.missing());
		String message = I18n.get("salami.outfits.worn", outfit.name()) + (missing.isEmpty() ? "" : " " + missing);
		if (lost && !(old != null && old.id().equals(outfit.id()) && before.look().equals(Wearing.now()))) {
			String was = old == null ? I18n.get("salami.outfits.was_unsaved") : I18n.get("salami.outfits.was_changed", old.name());
			notes.undoable(missing.isEmpty() ? was : message, () -> Outfits.restore(before, error -> notes.warn(I18n.get(error))));
		} else if (missing.isEmpty()) {
			notes.say(message);
		} else {
			notes.warn(message);
		}
	}

	/** „Es fehlt: Salamiflügel.“ oder „2 Teile fehlen dir noch.“; leer, wenn nichts fehlt. */
	public static String missing(List<String> names) {
		return names.isEmpty() ? "" : names.size() == 1 ? I18n.get("salami.outfits.missing_named", names.getFirst())
			: I18n.get("salami.outfits.missing_more", names.size());
	}

	/** Speichert, was du trägst, im angelegten Outfit – ohne eins in einem neuen. */
	public static void save(Notes notes) {
		MenuFigure.takeOffTried();
		Outfit active = Outfits.active();
		try {
			if (active == null || !overwrite(active, notes)) {
				Outfit added = Outfits.add();
				undoable(notes, I18n.get("salami.outfits.saved_as", added.name()), () -> Outfits.delete(added.id()));
			}
		} catch (IOException | RuntimeException e) {
			failed(e, notes);
		}
	}

	/** Überschreibt das Outfit mit „Zurück“; {@code false}, wenn es das Outfit nicht mehr gibt. */
	public static boolean overwrite(Outfit outfit, Notes notes) throws IOException {
		Outfits.Overwritten old = Outfits.overwrite(outfit.id());
		if (old != null) {
			undoable(notes, I18n.get("salami.outfits.saved_as", outfit.name()), () -> Outfits.revert(old));
		}
		return old != null;
	}

	/** Etwas, das in die Datei schreibt. */
	public interface Change {
		void run() throws IOException;
	}

	/** Meldung mit „Zurück“. Lässt sich die Datei gerade nicht schreiben, bleibt der Knopf mit der Fehlermeldung stehen. */
	public static void undoable(Notes notes, String message, Change back) {
		notes.undoable(message, () -> takeBack(notes, back));
	}

	private static void takeBack(Notes notes, Change back) {
		try {
			back.run();
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Outfit nicht zurückgenommen: {}", e.toString());
			notes.retry(I18n.get("salami.cosmetics.error.save"), () -> takeBack(notes, back));
		}
	}

	public static void failed(Exception e, Notes notes) {
		if (e instanceof OutfitStore.FullException) {
			notes.warn(I18n.get("salami.outfits.full", OutfitStore.MAX));
			return;
		}
		SalamiClient.LOG.warn("Outfit nicht gespeichert: {}", e.toString());
		notes.warn(I18n.get("salami.cosmetics.error.save"));
	}
}
