package dev.salamiclient.gui.skin.anschnitt;

import dev.salamiclient.gui.Anim;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin.ButtonKind;
import dev.salamiclient.gui.skin.Skin.UiState;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Mod-Liste im Look „Anschnitt“: Kopfzeile (Scheibe, Titel, Werkzeuge, Suche, „Esc“), darunter die Kategorien und die
 * Mods als ruhige Kacheln mit Symbol, kleinem Schalter und Name. An = heller, Schalter rot. Klick auf die Kachel schaltet,
 * Zahnrad (oder Rechtsklick) öffnet die Einstellungen, der Stern merkt Favoriten. Die Beschreibung steht im
 * Tooltip. Zeichnen, Klicken und Scrollen nutzen {@link #layout}.
 */
final class AnschnittModsView implements ModsView {
	private static final int PAD = 10;
	private static final int BAND = 29;
	private static final int TAB_H = 15;
	private static final int GAP = 4;
	private static final int TILE_H = 46;
	private static final int MIN_TILE_W = 60;
	private static final float NAME = 8.5F;
	private static final float NAV = 9F;

	private final AnschnittSkin skin;
	private final Anim anim = new Anim();
	private final Map<String, Float> hover = new HashMap<>();
	private long lastRender;
	private float open = 1F;

	AnschnittModsView(AnschnittSkin skin) {
		this.skin = skin;
	}

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	private record Layout(Rect window, List<Rect> tabs, List<Rect> tools, Rect search, Rect close, Rect list, int cols, int tileW) {}

	private Layout layout(Font font, Model model, int uiW, int uiH) {
		Rect window = new Rect(0, 0, uiW, uiH);
		int x0 = PAD;
		int x1 = uiW - PAD;
		int top = 7;
		int barH = 16;

		int closeW = (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, model.closeLabel(), NAV)) + 12;
		Rect close = new Rect(x1 - closeW, top, closeW, barH);
		int searchW = Math.max(60, Math.min(110, uiW * 28 / 100));
		Rect search = new Rect(close.x() - 4 - searchW, top, searchW, barH);
		List<Rect> tools = new ArrayList<>();
		int toolX = search.x() - 4 - model.tools().size() * (barH + 2) + 2;
		for (int i = 0; i < model.tools().size(); i++) {
			tools.add(new Rect(toolX + i * (barH + 2), top, barH, barH));
		}

		// Kategorien nebeneinander; zu viele für die Breite werden gleichmäßig schmaler
		int count = model.tabs().size();
		int wanted = 0;
		for (Tab tab : model.tabs()) {
			wanted += tabWidth(font, tab);
		}
		int room = x1 - x0 - 2 * Math.max(0, count - 1);
		float shrink = wanted > room ? room / (float) wanted : 1F;
		List<Rect> tabs = new ArrayList<>();
		int tx = x0;
		for (Tab tab : model.tabs()) {
			int tw = (int) (tabWidth(font, tab) * shrink);
			tabs.add(new Rect(tx, BAND + 2, tw, TAB_H));
			tx += tw + 2;
		}

		int listTop = BAND + 2 + TAB_H + 5;
		Rect list = new Rect(x0, listTop, x1 - x0, uiH - 7 - listTop);
		int usable = list.w() - 6; // Platz für den Rollbalken
		int cols = Math.max(2, Math.min(6, (usable + GAP) / (MIN_TILE_W + GAP)));
		int tileW = (usable - GAP * (cols - 1)) / cols;
		return new Layout(window, tabs, tools, search, close, list, cols, tileW);
	}

	private static int tabWidth(Font font, Tab tab) {
		return (int) Math.ceil(Archivo.width(font, Archivo.Face.BOLD, tab.label(), NAV)) + 13;
	}

	private static Rect tile(Layout l, int index, double scroll) {
		int col = index % l.cols();
		int row = index / l.cols();
		return new Rect(l.list().x() + col * (l.tileW() + GAP), l.list().y() + 1 + row * (TILE_H + GAP) - (int) Math.round(scroll), l.tileW(), TILE_H);
	}

	/** Stern und Zahnrad stehen zwischen Symbol und Schalter. */
	private static Rect star(Rect tile) {
		return new Rect(tile.x() + 20, tile.y() + 3, 11, 13);
	}

	private static Rect gear(Rect tile) {
		return new Rect(tile.x() + 31, tile.y() + 3, 11, 13);
	}

	@Override
	public boolean favorites() {
		return true;
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		anim.frame();
		long now = System.currentTimeMillis();
		if (now - lastRender > 250) {
			open = Anim.enabled() ? 0F : 1F;
			hover.clear();
		}
		lastRender = now;
		open = anim.toward(open, 1F);
		float in = Anim.easeOut(open);

		g.pose().pushMatrix();
		g.pose().translate(0, (1F - in) * 10F);

		AnschnittSkin.window(g, 0, 0, uiW, uiH);
		Schnitt.slice(g, PAD, 7, 16);
		int titleX = PAD + 21;
		int titleW = (l.tools().isEmpty() ? l.search().x() : l.tools().get(0).x()) - titleX - 5;
		Archivo.fitted(g, font, Archivo.Face.WIDE, model.title(), titleX, 15, 13F, titleW, Schnitt.CREAM);
		for (int i = 0; i < l.tools().size(); i++) {
			Rect r = l.tools().get(i);
			skin.iconButton(g, r.x(), r.y(), r.w(), ButtonKind.GHOST, UiState.of(r.contains(mouseX, mouseY)));
			ModIcons.draw(g, "menu_" + model.tools().get(i).kind().name().toLowerCase(Locale.ROOT), r.x() + 2, r.y() + 2, 12, Schnitt.CREAM);
		}

		// Suchfeld und Schließen
		Rect s = l.search();
		boolean empty = model.query().isEmpty();
		skin.input(g, s.x(), s.y(), s.w(), s.h(), !empty);
		ModIcons.draw(g, "menu_search", s.x() + 4, s.y() + 4, 8, Schnitt.MUTED);
		String shown = empty ? model.searchHint() : model.query() + ((System.currentTimeMillis() / 500) % 2 == 0 ? "_" : "");
		Archivo.fitted(g, font, Archivo.Face.TEXT, shown, s.x() + 16, s.y() + s.h() / 2F, NAME, s.w() - 20, empty ? Schnitt.MUTED : Schnitt.CREAM);
		Rect c = l.close();
		skin.button(g, font, c.x(), c.y(), c.w(), c.h(), model.closeLabel(), ButtonKind.SECONDARY, UiState.of(c.contains(mouseX, mouseY)));

		for (int i = 0; i < l.tabs().size(); i++) {
			Rect r = l.tabs().get(i);
			skin.tab(g, font, r.x(), r.y(), r.w(), r.h(), model.tabs().get(i).label(), null, i == model.activeTab(), false,
				UiState.of(r.contains(mouseX, mouseY)));
		}

		// Einträge
		Rect list = l.list();
		if (model.items().isEmpty()) {
			TextFit.drawCentered(g, font, model.emptyText(), list.x() + list.w() / 2, list.y() + 30, list.w() - 20, Schnitt.MUTED);
			g.pose().popMatrix();
			return;
		}
		g.enableScissor(list.x() - 1, list.y(), list.x() + list.w(), list.y() + list.h());
		boolean inList = list.contains(mouseX, mouseY);
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = tile(l, i, model.scroll());
			if (r.y() + r.h() < list.y() || r.y() > list.y() + list.h()) {
				continue;
			}
			item(g, font, model.items().get(i), r, inList ? mouseX : -1, mouseY);
		}
		g.disableScissor();

		int total = contentHeight(font, model, uiW, uiH);
		if (total > list.h()) {
			int thumb = Math.max(16, list.h() * list.h() / total);
			int thumbY = (int) Math.round((list.h() - thumb) * (model.scroll() / (total - list.h())));
			skin.scrollbar(g, list.x() + list.w() - 3, list.y(), 3, list.h(), thumbY, thumb, UiState.NORMAL);
		}
		g.pose().popMatrix();
	}

	private void item(GuiGraphics g, Font font, Item item, Rect r, int mx, int my) {
		boolean over = r.contains(mx, my);
		String key = item.id() == null ? item.name() : item.id();
		float t = anim.toward(hover.getOrDefault(key, 0F), over ? 1F : 0F);
		if (t > 0F) {
			hover.put(key, t);
		} else {
			hover.remove(key);
		}
		boolean on = item.on() && item.toggleable();
		boolean extra = !item.toggleable();
		int x = r.x();
		int y = r.y();
		int w = r.w();
		int h = r.h();

		GuiDraw.rounded(g, x, y, w, h, Schnitt.R_CARD, Schnitt.mix(on ? Schnitt.S3 : Schnitt.S1, Schnitt.S4, t));
		int ink = on || over ? Schnitt.CREAM : Schnitt.MUTED;
		ModIcons.draw(g, item.id(), x + 5, y + 5, 14, ink);
		if (!extra) {
			Schnitt.toggle(g, x + w - 6 - 14, y + 6, 14, 7, on, over);
		}

		Archivo.Face face = on ? Archivo.Face.BOLD : Archivo.Face.TEXT;
		List<String> name = Archivo.twoLines(font, face, item.name(), NAME, w - 11);
		float ty = y + (name.size() == 1 ? 34F : 28.5F);
		for (String line : name) {
			Archivo.fitted(g, font, face, line, x + 6, ty, NAME, w - 10, ink);
			ty += 9.5F;
		}

		if (item.toggleable() && (item.favorite() || over)) {
			Rect star = star(r);
			boolean overStar = star.contains(mx, my);
			ModIcons.star(g, item.favorite(), star.x() + 1, star.y() + 2, 9, item.favorite() || overStar ? Schnitt.CREAM_HI : Schnitt.MUTED);
		}
		if (item.hasSettings() && over) {
			Rect gear = gear(r);
			ModIcons.draw(g, "menu_settings", gear.x() + 1, gear.y() + 2, 9, gear.contains(mx, my) ? Schnitt.CREAM_HI : Schnitt.MUTED);
		}
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public Hit hit(Font font, Model model, int uiW, int uiH, double x, double y) {
		Layout l = layout(font, model, uiW, uiH);
		if (l.close().contains(x, y)) {
			return new Hit.CloseHit();
		}
		if (l.search().contains(x, y)) {
			return new Hit.SearchHit();
		}
		for (int i = 0; i < l.tabs().size(); i++) {
			if (l.tabs().get(i).contains(x, y)) {
				return new Hit.TabHit(i);
			}
		}
		for (int i = 0; i < l.tools().size(); i++) {
			if (l.tools().get(i).contains(x, y)) {
				return new Hit.ToolHit(i);
			}
		}
		if (!l.list().contains(x, y)) {
			return Hit.NONE;
		}
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = tile(l, i, model.scroll());
			if (r.contains(x, y)) {
				Item item = model.items().get(i);
				if (item.toggleable() && star(r).contains(x, y)) {
					return new Hit.FavoriteHit(i);
				}
				// mitgelieferte Mods lassen sich nicht schalten: die ganze Kachel öffnet ihre Einstellungen
				boolean settings = item.hasSettings() && (!item.toggleable() || gear(r).contains(x, y));
				return settings ? new Hit.SettingsHit(i) : new Hit.ItemHit(i);
			}
		}
		return Hit.NONE;
	}

	@Override
	public List<Component> tooltip(Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		for (int i = 0; i < l.tools().size(); i++) {
			if (l.tools().get(i).contains(mouseX, mouseY)) {
				return List.of(Component.literal(model.tools().get(i).label()));
			}
		}
		if (!l.list().contains(mouseX, mouseY)) {
			return null;
		}
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = tile(l, i, model.scroll());
			if (!r.contains(mouseX, mouseY)) {
				continue;
			}
			Item item = model.items().get(i);
			if (item.toggleable() && star(r).contains(mouseX, mouseY)) {
				return List.of(Component.translatable(item.favorite() ? "salami.mods.favorite_remove" : "salami.mods.favorite_add"));
			}
			List<Component> lines = new ArrayList<>();
			String state = !item.toggleable() ? item.tag() : I18n.get(item.on() ? "salami.on" : "salami.off");
			lines.add(state == null ? Component.literal(item.name()) : Component.literal(item.name()).append(
				Component.literal("  " + state).withStyle(item.on() && item.toggleable() ? ChatFormatting.RED : ChatFormatting.DARK_GRAY)));
			if (item.description() != null && !item.description().getString().isEmpty()) {
				lines.add(item.description().copy().withStyle(ChatFormatting.GRAY));
			}
			if (item.hasSettings()) {
				lines.add(Component.translatable("salami.clean.quick_settings").withStyle(ChatFormatting.DARK_GRAY));
			}
			return lines;
		}
		return null;
	}

	@Override
	public int[] scrollArea(Model model, int uiW, int uiH) {
		Layout l = layout(Minecraft.getInstance().font, model, uiW, uiH);
		Rect r = l.list();
		return new int[] {r.x(), r.y(), r.x() + r.w(), r.y() + r.h()};
	}

	@Override
	public int contentHeight(Font font, Model model, int uiW, int uiH) {
		Layout l = layout(font, model, uiW, uiH);
		int rows = (model.items().size() + l.cols() - 1) / l.cols();
		return rows == 0 ? 0 : rows * (TILE_H + GAP) - GAP + 2;
	}
}
