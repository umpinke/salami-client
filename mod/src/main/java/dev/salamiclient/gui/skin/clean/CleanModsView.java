package dev.salamiclient.gui.skin.clean;

import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.ModsView;
import dev.salamiclient.gui.skin.Skin.ButtonKind;
import dev.salamiclient.gui.skin.Skin.Surface;
import dev.salamiclient.gui.skin.Skin.UiState;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Mod-Liste der cleanen Looks: Fenster mit Titel, Werkzeugen, Suche und „Esc“, darunter die Kategorien und die Mods
 * als Kacheln (Symbol, Name, Balken „An“/„Aus“, Stern). Der Balken schaltet, das Bild öffnet die Einstellungen; die
 * Beschreibung steht im Tooltip. Zeichnen, Klicken und Scrollen nutzen {@link #layout}.
 */
final class CleanModsView implements ModsView {
	private static final int MARGIN = 12;
	private static final int PAD = 10;
	private static final int TAB_H = 16;
	private static final int GAP = 5;
	private static final int BAR_H = 18;
	/** Balken „An“/„Aus“ unten in der Kachel. */
	private static final int STATE_H = 13;
	private static final int MIN_TILE_W = 70;
	private static final int MAX_COLS = 6;

	private final CleanSkin skin;

	CleanModsView(CleanSkin skin) {
		this.skin = skin;
	}

	private record Rect(int x, int y, int w, int h) {
		boolean contains(double px, double py) {
			return px >= x && py >= y && px < x + w && py < y + h;
		}
	}

	private record Layout(Rect window, List<Rect> tabs, List<Rect> tools, Rect search, Rect close, Rect list, int cols, int tileW, int tileH) {}

	private Layout layout(Font font, Model model, int uiW, int uiH) {
		int w = Math.min(660, uiW - MARGIN * 2);
		int h = Math.min(420, uiH - MARGIN * 2);
		Rect window = new Rect((uiW - w) / 2, (uiH - h) / 2, w, h);
		int x0 = window.x() + PAD;
		int x1 = window.x() + w - PAD;
		int top = window.y() + 9;

		int closeW = font.width(model.closeLabel()) + 14;
		Rect close = new Rect(x1 - closeW, top, closeW, BAR_H);
		int searchW = Math.max(70, Math.min(170, w * 30 / 100));
		Rect search = new Rect(close.x() - 5 - searchW, top, searchW, BAR_H);
		List<Rect> tools = new ArrayList<>();
		int toolX = search.x() - 5 - model.tools().size() * (BAR_H + 3) + 3;
		for (int i = 0; i < model.tools().size(); i++) {
			tools.add(new Rect(toolX + i * (BAR_H + 3), top, BAR_H, BAR_H));
		}

		// Kategorien nebeneinander; zu viele für die Breite werden gleichmäßig schmaler
		int count = model.tabs().size();
		int wanted = 0;
		for (Tab tab : model.tabs()) {
			wanted += font.width(tab.label()) + 14;
		}
		int room = x1 - x0 - 3 * Math.max(0, count - 1);
		float shrink = wanted > room ? room / (float) wanted : 1F;
		List<Rect> tabs = new ArrayList<>();
		int tx = x0;
		for (Tab tab : model.tabs()) {
			int tw = (int) ((font.width(tab.label()) + 14) * shrink);
			tabs.add(new Rect(tx, top + BAR_H + 7, tw, TAB_H));
			tx += tw + 3;
		}

		int listTop = top + BAR_H + 7 + TAB_H + 7;
		Rect list = new Rect(x0, listTop, x1 - x0, window.y() + h - 8 - listTop);
		int usable = list.w() - 7; // Platz für den Rollbalken
		int cols = Math.max(2, Math.min(MAX_COLS, (usable + GAP) / (MIN_TILE_W + GAP)));
		int tileW = (usable - GAP * (cols - 1)) / cols;
		return new Layout(window, tabs, tools, search, close, list, cols, tileW, tileW >= 84 ? 74 : 64);
	}

	private static Rect tile(Layout l, int index, double scroll) {
		int col = index % l.cols();
		int row = index / l.cols();
		return new Rect(l.list().x() + col * (l.tileW() + GAP), l.list().y() + row * (l.tileH() + GAP) - (int) Math.round(scroll), l.tileW(), l.tileH());
	}

	private static Rect stateBar(Rect tile) {
		return new Rect(tile.x(), tile.y() + tile.h() - STATE_H, tile.w(), STATE_H);
	}

	private static Rect star(Rect tile) {
		return new Rect(tile.x() + tile.w() - 15, tile.y() + 1, 14, 14);
	}

	@Override
	public boolean favorites() {
		return true;
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	public void render(GuiGraphics g, Font font, Model model, int uiW, int uiH, int mouseX, int mouseY) {
		Layout l = layout(font, model, uiW, uiH);
		Palette p = skin.palette();
		Rect win = l.window();
		skin.surface(g, Surface.WINDOW, win.x(), win.y(), win.w(), win.h());
		int titleW = (l.tools().isEmpty() ? l.search().x() : l.tools().get(0).x()) - win.x() - PAD - 6;
		float titleScale = skin.headingWidth(font, model.title(), 1.5F) <= titleW ? 1.5F : 1F;
		// kein Platz (Menügröße 150 % auf kleinem Fenster): ohne Titel statt „Salami Mo…“
		skin.heading(g, font, skin.headingWidth(font, model.title(), titleScale) <= titleW ? model.title() : "", win.x() + PAD,
			win.y() + (titleScale > 1F ? 12 : 14), skin.titleColor(), titleScale);
		for (int i = 0; i < l.tabs().size(); i++) {
			Rect r = l.tabs().get(i);
			skin.tab(g, font, r.x(), r.y(), r.w(), r.h(), model.tabs().get(i).label(), null, i == model.activeTab(), false,
				UiState.of(r.contains(mouseX, mouseY)));
		}
		for (int i = 0; i < l.tools().size(); i++) {
			Rect r = l.tools().get(i);
			UiState state = UiState.of(r.contains(mouseX, mouseY));
			skin.iconButton(g, r.x(), r.y(), r.w(), ButtonKind.SECONDARY, state);
			Icons.draw(g, model.tools().get(i).kind(), r.x() + 3, r.y() + 3, skin.buttonInk(ButtonKind.SECONDARY, state));
		}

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
			Rect r = tile(l, i, model.scroll());
			if (r.y() + r.h() < list.y() || r.y() > list.y() + list.h()) {
				continue;
			}
			item(g, font, model.items().get(i), r, inList ? mouseX : -1, mouseY, p);
		}
		g.disableScissor();

		int total = contentHeight(font, model, uiW, uiH);
		if (total > list.h()) {
			int thumb = Math.max(16, list.h() * list.h() / total);
			int thumbY = (int) Math.round((list.h() - thumb) * (model.scroll() / (total - list.h())));
			skin.scrollbar(g, list.x() + list.w() - 4, list.y(), 4, list.h(), thumbY, thumb, UiState.NORMAL);
		}
	}

	private void item(GuiGraphics g, Font font, Item item, Rect r, int mx, int my, Palette p) {
		boolean hover = r.contains(mx, my);
		Rect bar = stateBar(r);
		boolean overBar = bar.contains(mx, my) && item.toggleable();
		boolean bright = item.on() || !item.toggleable();
		skin.row(g, r.x(), r.y(), r.w(), r.h(), false, UiState.of(hover && !overBar));

		int size = r.h() >= 74 ? 28 : 20;
		int iconColor = bright ? p.text() : hover ? CleanSkin.mix(p.dim(), p.text(), 0.5F) : p.dim();
		ModIcons.draw(g, item.id(), r.x() + (r.w() - size) / 2, r.y() + 7, size, iconColor);

		// Name mittig zwischen Symbol und Balken, höchstens zwei Zeilen
		List<String> name = TextFit.wrap(font, item.name(), r.w() - 6, 2);
		if (name.get(name.size() - 1).endsWith("…")) {
			name = List.of(item.name()); // langes Wort: lieber etwas kleiner als abgeschnitten
		}
		int top = r.y() + 7 + size + 2;
		int y = top + (bar.y() - top - name.size() * 9) / 2 + 1;
		for (String line : name) {
			TextFit.drawCentered(g, font, line, r.x() + r.w() / 2, y, r.w() - 6, bright ? p.text() : CleanSkin.mix(p.text(), p.dim(), 0.6F));
			y += 9;
		}

		int fill = !item.toggleable() ? CleanSkin.alpha(p.raised(), 0x70)
			: item.on() ? overBar ? p.accentHover() : p.accent() : overBar ? CleanSkin.mix(p.raised(), 0xFFFFFFFF, 0.1F) : p.raised();
		// unten rund wie die Kachel, oben gerade
		g.enableScissor(bar.x(), bar.y(), bar.x() + bar.w(), bar.y() + bar.h());
		GuiDraw.rounded(g, bar.x(), bar.y() - p.radius(), bar.w(), bar.h() + p.radius(), p.radius(), fill);
		g.disableScissor();
		String state = item.toggleable() ? I18n.get(item.on() ? "salami.on" : "salami.off") : item.tag() == null ? "" : item.tag();
		TextFit.drawCentered(g, font, state, bar.x() + bar.w() / 2, bar.y() + 3, bar.w() - 6, item.on() && item.toggleable() ? p.onAccent() : p.dim());

		Rect star = star(r);
		if (item.toggleable() && (item.favorite() || hover)) {
			ModIcons.star(g, item.favorite(), star.x() + 2, star.y() + 2, 10, item.favorite() || star.contains(mx, my) ? p.text() : p.dim());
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
				return item.hasSettings() && !(item.toggleable() && stateBar(r).contains(x, y)) ? new Hit.SettingsHit(i) : new Hit.ItemHit(i);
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
			lines.add(Component.literal(item.name()));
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
		Layout l = layout(net.minecraft.client.Minecraft.getInstance().font, model, uiW, uiH);
		Rect r = l.list();
		return new int[] {r.x(), r.y(), r.x() + r.w(), r.y() + r.h()};
	}

	@Override
	public int contentHeight(Font font, Model model, int uiW, int uiH) {
		Layout l = layout(font, model, uiW, uiH);
		int rows = (model.items().size() + l.cols() - 1) / l.cols();
		return rows == 0 ? 0 : rows * (l.tileH() + GAP) - GAP;
	}
}
