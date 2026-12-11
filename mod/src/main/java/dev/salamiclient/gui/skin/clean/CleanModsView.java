package dev.salamiclient.gui.skin.clean;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin.ButtonKind;
import dev.salamiclient.gui.skin.Skin.Surface;
import dev.salamiclient.gui.skin.Skin.UiState;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Mod-Liste der cleanen Looks: Fenster mit Seitenleiste (Titel, Kategorien, Werkzeuge) und rechts
 * Suchfeld, „Esc“ und die Einträge als Karten in 1–3 Spalten (Name, eine Zeile Beschreibung, Schalter,
 * Zahnrad). Die ganze Beschreibung steht im Tooltip. Zeichnen, Klicken und Scrollen nutzen {@link #layout}.
 */
final class CleanModsView implements ModsView {
	private static final int MARGIN = 12;
	private static final int TAB_H = 18;
	private static final int CARD_H = 40;
	private static final int GAP = 5;
	private static final int BAR_H = 18;

	private final CleanSkin skin;

	CleanModsView(CleanSkin skin) {
		this.skin = skin;
	}

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	private record Layout(Rect window, Rect side, List<Rect> tabs, List<Rect> tools, Rect search, Rect close, Rect list, int cols,
		int cardW, boolean compactSide) {}

	private Layout layout(Font font, Model model, int uiW, int uiH) {
		int w = Math.min(660, uiW - MARGIN * 2);
		int h = Math.min(420, uiH - MARGIN * 2);
		Rect window = new Rect((uiW - w) / 2, (uiH - h) / 2, w, h);
		boolean compactSide = w < 360;
		int sideW = compactSide ? 84 : Math.max(104, Math.min(150, w * 27 / 100));
		Rect side = new Rect(window.x() + 6, window.y() + 6, sideW, h - 12);

		List<Rect> tabs = new ArrayList<>();
		int ty = side.y() + 30;
		for (int i = 0; i < model.tabs().size(); i++) {
			tabs.add(new Rect(side.x() + 4, ty, side.w() - 8, TAB_H));
			ty += TAB_H + 2;
		}
		List<Rect> tools = new ArrayList<>();
		int toolY = side.y() + side.h() - 6 - model.tools().size() * (TAB_H + 2);
		if (toolY < ty + 8) {
			toolY = ty + 8; // zu eng: Werkzeuge direkt unter die Kategorien (sie dürfen unten abgeschnitten werden)
		}
		for (int i = 0; i < model.tools().size(); i++) {
			tools.add(new Rect(side.x() + 4, toolY + i * (TAB_H + 2), side.w() - 8, TAB_H));
		}

		int x0 = side.x() + side.w() + 10;
		int x1 = window.x() + w - 10;
		int closeW = font.width(model.closeLabel()) + 16;
		Rect close = new Rect(x1 - closeW, window.y() + 10, closeW, BAR_H);
		Rect search = new Rect(x0, window.y() + 10, close.x() - 6 - x0, BAR_H);
		int listTop = window.y() + 10 + BAR_H + 10;
		Rect list = new Rect(x0, listTop, x1 - x0, window.y() + h - 8 - listTop);
		int usable = list.w() - 6; // Platz für den Rollbalken
		int cols = usable >= 440 ? 3 : usable >= 250 ? 2 : 1;
		int cardW = (usable - GAP * (cols - 1)) / cols;
		return new Layout(window, side, tabs, tools, search, close, list, cols, cardW, compactSide);
	}

	private Rect card(Layout l, int index, double scroll) {
		int col = index % l.cols();
		int row = index / l.cols();
		return new Rect(l.list().x() + col * (l.cardW() + GAP), l.list().y() + row * (CARD_H + GAP) - (int) Math.round(scroll), l.cardW(), CARD_H);
	}

	/** Zahnrad einer Karte. */
	private static Rect gear(Rect card) {
		return new Rect(card.x() + card.w() - 8 - 17 - 16, card.y() + 5, 13, 13);
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		Palette p = skin.palette();
		Rect win = l.window();
		skin.surface(g, Surface.WINDOW, win.x(), win.y(), win.w(), win.h());
		Rect side = l.side();
		skin.surface(g, Surface.SIDE, side.x(), side.y(), side.w(), side.h());

		skin.bold(g, font, GuiDraw.ellipsize(font, model.title(), side.w() - 16), side.x() + 10, side.y() + 11, p.text(), 1F);
		for (int i = 0; i < l.tabs().size(); i++) {
			Rect r = l.tabs().get(i);
			Tab tab = model.tabs().get(i);
			skin.tab(g, font, r.x(), r.y(), r.w(), r.h(), tab.label(), l.compactSide() ? null : tab.count(), i == model.activeTab(), true,
				UiState.of(r.contains(mouseX, mouseY)));
		}
		if (!l.tools().isEmpty()) {
			Rect first = l.tools().get(0);
			skin.divider(g, first.x() + 4, first.y() - 5, first.w() - 8, Surface.SIDE);
		}
		g.enableScissor(side.x(), side.y(), side.x() + side.w(), side.y() + side.h() - 2);
		for (int i = 0; i < l.tools().size(); i++) {
			Rect r = l.tools().get(i);
			Tool tool = model.tools().get(i);
			boolean hover = r.contains(mouseX, mouseY);
			skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
			g.pose().pushMatrix();
			g.pose().translate(r.x() + 5, r.y() + 4);
			g.pose().scale(10F / 12F, 10F / 12F);
			Icons.draw(g, tool.kind(), 0, 0, hover ? p.accentHover() : p.dim());
			g.pose().popMatrix();
			TextFit.draw(g, font, tool.label(), r.x() + 20, r.y() + 5, r.w() - 24, hover ? p.text() : p.dim());
		}
		g.disableScissor();

		// Suchfeld und Schließen
		Rect s = l.search();
		skin.input(g, s.x(), s.y(), s.w(), s.h(), !model.query().isEmpty());
		Icons.magnifier(g, s.x() + 6, s.y() + 5, false, p.dim());
		boolean empty = model.query().isEmpty();
		String shown = empty ? model.searchHint() : model.query() + ((System.currentTimeMillis() / 500) % 2 == 0 ? "_" : "");
		TextFit.draw(g, font, shown, s.x() + 17, s.y() + 5, s.w() - 22, empty ? CleanSkin.alpha(p.dim(), 0xB0) : p.text());
		Rect c = l.close();
		skin.button(g, font, c.x(), c.y(), c.w(), c.h(), model.closeLabel(), ButtonKind.SECONDARY, UiState.of(c.contains(mouseX, mouseY)));

		// Einträge
		Rect list = l.list();
		if (model.items().isEmpty()) {
			TextFit.drawCentered(g, font, model.emptyText(), list.x() + list.w() / 2, list.y() + 30, list.w() - 20, p.dim());
			return;
		}
		g.enableScissor(list.x() - 2, list.y(), list.x() + list.w(), list.y() + list.h());
		boolean inList = list.contains(mouseX, mouseY);
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = card(l, i, model.scroll());
			if (r.y() + r.h() < list.y() || r.y() > list.y() + list.h()) {
				continue;
			}
			item(g, font, model.items().get(i), r, inList && r.contains(mouseX, mouseY), inList && gear(r).contains(mouseX, mouseY), p);
		}
		g.disableScissor();

		int total = contentHeight(font, model, uiW, uiH);
		if (total > list.h()) {
			int thumb = Math.max(16, list.h() * list.h() / total);
			int thumbY = (int) Math.round((list.h() - thumb) * (model.scroll() / (total - list.h())));
			skin.scrollbar(g, list.x() + list.w() - 4, list.y(), 4, list.h(), thumbY, thumb, UiState.NORMAL);
		}
	}

	private void item(GuiGraphics g, Font font, Item item, Rect r, boolean hover, boolean gearHover, Palette p) {
		skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover));
		if (item.on() && item.toggleable()) {
			GuiDraw.rounded(g, r.x(), r.y() + 6, 2, r.h() - 12, 1, p.accent());
		}
		int right = r.x() + r.w() - 8;
		int nameW = r.w() - 16 - 20;
		if (item.toggleable()) {
			skin.toggle(g, right - 17, r.y() + 7, item.on(), UiState.of(hover && !gearHover));
			nameW -= 4;
		} else if (item.tag() != null) {
			int tw = font.width(item.tag());
			GuiDraw.text(g, font, item.tag(), right - tw, r.y() + 7, CleanSkin.alpha(p.dim(), 0xB0), false);
			nameW = r.w() - 24 - tw;
		}
		if (item.hasSettings()) {
			Rect gr = gear(r);
			if (gearHover) {
				GuiDraw.rounded(g, gr.x(), gr.y(), gr.w(), gr.h(), 3, CleanSkin.alpha(p.text(), 0x18));
			}
			Icons.gear(g, gr.x() + 3, gr.y() + 3, gearHover ? p.text() : p.dim());
			nameW -= 16;
		}
		// Lange Namen in voller Größe auf zwei Zeilen statt verkleinert; die Beschreibung bekommt den Rest
		// der Karte (zwei Zeilen, bei zweizeiligem Namen eine), ganz steht sie im Tooltip.
		int nameColor = item.on() || !item.toggleable() ? p.text() : CleanSkin.mix(p.text(), p.dim(), 0.4F);
		List<String> name = TextFit.wrap(font, item.name(), nameW, 2);
		String description = item.description() == null ? "" : item.description().getString();
		int y = name.size() > 1 ? r.y() + 4 : r.y() + 7;
		for (String line : name) {
			GuiDraw.text(g, font, line, r.x() + 9, y, nameColor, false);
			y += 9;
		}
		if (!description.isEmpty()) {
			y += name.size() > 1 ? 3 : 2;
			int lines = Math.max(1, (r.y() + r.h() - 2 - y) / 9);
			for (String line : TextFit.wrap(font, description, r.w() - 18, Math.min(2, lines))) {
				GuiDraw.text(g, font, line, r.x() + 9, y, p.dim(), false);
				y += 9;
			}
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
			Rect r = l.tools().get(i);
			if (r.contains(x, y) && r.y() + r.h() <= l.side().y() + l.side().h()) {
				return new Hit.ToolHit(i);
			}
		}
		if (!l.list().contains(x, y)) {
			return Hit.NONE;
		}
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = card(l, i, model.scroll());
			if (r.contains(x, y)) {
				if (model.items().get(i).hasSettings() && gear(r).contains(x, y)) {
					return new Hit.SettingsHit(i);
				}
				return new Hit.ItemHit(i);
			}
		}
		return Hit.NONE;
	}

	@Override
	public List<Component> tooltip(Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		if (!l.list().contains(mouseX, mouseY)) {
			return null;
		}
		for (int i = 0; i < model.items().size(); i++) {
			Rect r = card(l, i, model.scroll());
			if (!r.contains(mouseX, mouseY)) {
				continue;
			}
			Item item = model.items().get(i);
			if (gear(r).contains(mouseX, mouseY) && item.hasSettings()) {
				return List.of(Component.translatable("salami.clean.settings"));
			}
			if (item.description() == null || item.description().getString().isEmpty()) {
				return null;
			}
			List<Component> lines = new ArrayList<>();
			lines.add(Component.literal(item.name()));
			lines.add(item.description().copy().withStyle(ChatFormatting.GRAY));
			return lines;
		}
		return null;
	}

	@Override
	public int[] scrollArea(Model model, int uiW, int uiH) {
		Layout l = layout(net.minecraft.client.Minecraft.getInstance().font, model, uiW, uiH);
		Rect r = l.list();
		return new int[] {r.x(), r.y(), r.x() + r.w(), r.y() + r.h()};
	}

	@Override
	public int contentHeight(Font font, Model model, int uiW, int uiH) {
		Layout l = layout(font, model, uiW, uiH);
		int rows = (model.items().size() + l.cols() - 1) / l.cols();
		return rows == 0 ? 0 : rows * (CARD_H + GAP) - GAP;
	}
}
