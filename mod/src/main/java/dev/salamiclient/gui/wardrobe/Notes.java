package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

/** Die Meldung in der Hinweiszeile, wenn etwas angelegt oder gespeichert wurde – auf Wunsch mit „Zurück“. */
public final class Notes {
	private static final long SHOWN_MS = 4_000L;
	private static final long UNDO_MS = 6_000L;

	private @Nullable String text;
	private boolean error;
	private @Nullable Runnable undo;
	private long until;

	public void say(String message) {
		show(message, false, null);
	}

	public void warn(String message) {
		show(message, true, null);
	}

	/** Mit Knopf „Zurück“, der {@code back} ausführt. */
	public void undoable(String message, Runnable back) {
		show(message, false, back);
	}

	/** Das Zurücknehmen ging nicht: Warnung, der Knopf bleibt. */
	public void retry(String message, Runnable back) {
		show(message, true, back);
	}

	private void show(String message, boolean bad, @Nullable Runnable back) {
		text = message;
		error = bad;
		undo = back;
		until = System.currentTimeMillis() + (back == null ? SHOWN_MS : UNDO_MS);
	}

	public void clear() {
		text = null;
		undo = null;
	}

	/** Die Maus ist auf etwas anderem: Meldungen ohne „Zurück“ machen Platz. */
	public void moved() {
		if (undo == null) {
			text = null;
		}
	}

	public boolean showing() {
		if (text != null && System.currentTimeMillis() > until) {
			clear();
		}
		return text != null;
	}

	public @Nullable String text() {
		return showing() ? text : null;
	}

	public boolean error() {
		return showing() && error;
	}

	/** Knopf „Zurück“ in der Zeile {@code r} oder {@code null} – für Tests. */
	public int @Nullable [] undoRect(Font font, int[] r) {
		return showing() && undo != null ? button(font, r) : null;
	}

	private int[] button(Font font, int[] r) {
		int w = Kit.buttonWidth(font, null, I18n.get("salami.outfits.undo"), 5.9F, 6F);
		return new int[] {r[2] - 3 - w, r[1] + 2, r[2] - 3, r[3] - 2};
	}

	/** Zeichnet die Meldung in die Zeile {@code r}; {@code false}, wenn es keine gibt. */
	public boolean draw(GuiGraphics g, Font font, int[] r, int mx, int my) {
		if (!showing()) {
			return false;
		}
		Kit.box(g, r, Schnitt.R_FIELD, Kit.CARD);
		float middle = (r[1] + r[3]) / 2F;
		int right = r[2] - 7;
		if (undo != null) {
			int[] b = button(font, r);
			Kit.button(g, font, b, null, I18n.get("salami.outfits.undo"), 5.9F, 3, Kit.inside(b, mx, my) ? Schnitt.CREAM_HI : Kit.CREAM, Kit.ON_CREAM);
			right = b[0] - 6;
		}
		Kit.icon(g, error ? "menu_lock" : "menu_check", r[0] + 6, middle - 3.5F, 7F, error ? Kit.WARNING : Kit.CREAM);
		Archivo.fitted(g, font, Archivo.Face.TEXT, text, r[0] + 18, middle, 6.2F, right - r[0] - 18, Kit.CREAM);
		return true;
	}

	public boolean clicked(Font font, int[] r, double x, double y) {
		if (!showing() || undo == null || !Kit.inside(button(font, r), x, y)) {
			return false;
		}
		Runnable back = undo;
		clear();
		back.run();
		return true;
	}
}
