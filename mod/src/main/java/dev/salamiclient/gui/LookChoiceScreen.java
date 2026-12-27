package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.Skins;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Auswahl des Designs der Salami-Menüs (Klar, Regal, Panorama, Klassik): beim ersten Öffnen des
 * Salami-Menüs und später über Configs. Jede Karte zeigt das echte Startmenü des Looks verkleinert.
 * Gezeichnet wird im aktuellen Look; die Vorschauen in ihrem eigenen.
 */
public final class LookChoiceScreen extends Screen {
	/** Größe, in der die Vorschau das Startmenü rechnet (wird dann verkleinert). */
	private static final int PREVIEW_W = 480;
	private static final int PREVIEW_H = 300;
	private static final int GAP = 8;

	private final Screen back;
	private final MenuView.Model model;
	private final List<String> ids = Skins.CHOOSABLE;
	private final List<Skin> previews = new ArrayList<>();
	private String selected;
	private float uiScale = 1f;

	/**
	 * @param back  wohin es danach geht (Salami-Menü bzw. Configs)
	 * @param model Inhalt der Vorschau (das Modell des Salami-Menüs, ohne Hinweis)
	 */
	public LookChoiceScreen(Screen back, MenuView.Model model) {
		super(Component.translatable("salami.lookchoice.title"));
		this.back = back;
		this.model = new MenuView.Model(model.title(), model.status(), model.entries(), null, model.quick(), model.stage());
		for (String id : ids) {
			previews.add(Skins.preview(id));
		}
		String current = Skins.current().id();
		selected = ids.contains(current) ? current : null;
	}

	@Override
	protected void init() {
		uiScale = GuiScaleModule.clickGuiScale();
	}

	private int uiW() {
		return Math.round(width / uiScale);
	}

	private int uiH() {
		return Math.round(height / uiScale);
	}

	private record Layout(int[][] cards, int[] confirm, int titleY) {}

	private Layout layout() {
		int w = uiW();
		int h = uiH();
		int cols = w >= 600 ? ids.size() : 3;
		int rows = ids.size() / cols + (ids.size() % cols == 0 ? 0 : 1);
		int maxW = cols > 3 ? 760 : 420;
		int areaW = Math.min(maxW, w - 24);
		int cardW = (areaW - GAP * (cols - 1)) / cols;
		int previewH = cardW * PREVIEW_H / PREVIEW_W;
		int cardH = previewH + 32;
		// Platz: Titel 34, Karten, Knopf 30 – passt es nicht, werden die Karten flacher (Vorschau kleiner)
		int needed = 34 + rows * cardH + (rows - 1) * GAP + 34;
		if (needed > h - 16) {
			int spare = h - 16 - 34 - 34 - (rows - 1) * GAP;
			cardH = Math.max(48, spare / rows);
			previewH = cardH - 32;
			needed = 34 + rows * cardH + (rows - 1) * GAP + 34;
		}
		int top = Math.max(8, (h - needed) / 2);
		int left = (w - (cardW * cols + GAP * (cols - 1))) / 2;
		int[][] cards = new int[ids.size()][];
		for (int i = 0; i < ids.size(); i++) {
			// eine nicht volle letzte Reihe steht mittig
			int inRow = i / cols == rows - 1 ? ids.size() - (rows - 1) * cols : cols;
			int x = left + (cols - inRow) * (cardW + GAP) / 2 + (i % cols) * (cardW + GAP);
			int y = top + 34 + (i / cols) * (cardH + GAP);
			cards[i] = new int[] {x, y, cardW, cardH, previewH};
		}
		int buttonW = 150;
		int buttonY = top + 34 + rows * cardH + (rows - 1) * GAP + 10;
		return new Layout(cards, new int[] {(w - buttonW) / 2, buttonY, buttonW, 20}, top);
	}

	private static boolean inside(int[] r, double x, double y) {
		return x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3];
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.extractBackground(graphics, mouseX, mouseY, partialTick);
	*///?} else {
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.renderBackground(graphics, mouseX, mouseY, partialTick);
	//?}
		SalamiWindow.backdrop(graphics, width, height, uiScale);
	}

	@Override
	//? if >=26.1 {
	/*public void extractRenderState(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.extractRenderState(g, mouseX, mouseY, partialTick);
	*///?} else {
	public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.render(g, mouseX, mouseY, partialTick);
	//?}
		int mx = (int) (mouseX / uiScale);
		int my = (int) (mouseY / uiScale);
		Skin skin = Skins.current();
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		Layout l = layout();

		g.pose().pushMatrix();
		g.pose().scale(uiScale, uiScale);

		String title = I18n.get("salami.lookchoice.title");
		float scale = skin.headingWidth(font, title, 1.5f) <= uiW() - 24 ? 1.5f : 1f;
		int tw = skin.headingWidth(font, title, scale);
		skin.heading(g, font, title, (uiW() - tw) / 2, l.titleY(), 0xFFFFFFFF, scale);
		TextFit.drawCentered(g, font, I18n.get("salami.lookchoice.subtitle"), uiW() / 2, l.titleY() + 17, uiW() - 24, 0xFFC8C8C8);

		for (int i = 0; i < ids.size(); i++) {
			card(g, i, l.cards()[i], inside(l.cards()[i], mx, my), ink);
		}

		int[] c = l.confirm();
		boolean can = selected != null;
		skin.button(g, font, c[0], c[1], c[2], c[3], I18n.get(can ? "salami.lookchoice.confirm" : "salami.lookchoice.pick"),
			Skin.ButtonKind.PRIMARY, Skin.UiState.of(inside(c, mx, my), can));
		g.pose().popMatrix();
	}

	private void card(GuiGraphics g, int index, int[] r, boolean hover, Skin.Ink ink) {
		String id = ids.get(index);
		Skin preview = previews.get(index);
		boolean active = id.equals(selected);
		int x = r[0];
		int y = r[1];
		int w = r[2];
		int h = r[3];
		int previewH = r[4];

		GuiDraw.rounded(g, x, y, w, h, 5, active ? 0xFF2A2A30 : hover ? 0xF0262628 : 0xE01C1C1F);
		if (preview != null && previewH > 8) {
			// Vorschau: Hintergrund und Startmenü des Looks, verkleinert und auf die Karte beschnitten
			int px = x + 3;
			int py = y + 3;
			int pw = w - 6;
			int ph = previewH - 3;
			g.enableScissor(px, py, px + pw, py + ph);
			float f = pw / (float) PREVIEW_W;
			// so hoch wie die Karte: das Startmenü verkleinert sich darin selbst und bleibt ganz sichtbar
			int virtualH = Math.max(120, Math.round(ph / f));
			g.pose().pushMatrix();
			g.pose().translate(px, py);
			g.pose().scale(f, f);
			g.fill(0, 0, PREVIEW_W, virtualH, 0xFF3A4A3A);
			g.fillGradient(0, 0, PREVIEW_W, virtualH, 0xFF5A7A9A, 0xFF2E3A2E);
			preview.backdrop(g, PREVIEW_W, virtualH);
			TextFit.plain = true;
			preview.menuView().render(g, font, model, PREVIEW_W, virtualH, -1000, -1000);
			TextFit.plain = false;
			g.pose().popMatrix();
			g.disableScissor();
		}
		String name = I18n.get("salami.look." + id);
		String tagline = I18n.get("salami.look." + id + ".tagline");
		TextFit.draw(g, font, name, x + 7, y + previewH + 5, w - 14, 0xFFFFFFFF);
		TextFit.draw(g, font, tagline, x + 7, y + previewH + 17, w - 14, 0xFFA8A8B0);
		if (active) {
			GuiDraw.roundedOutline(g, x, y, w, h, 5, ink.accent());
			GuiDraw.roundedOutline(g, x + 1, y + 1, w - 2, h - 2, 4, ink.accent());
		} else if (hover) {
			GuiDraw.roundedOutline(g, x, y, w, h, 5, 0x60FFFFFF);
		}
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) {
			return super.mouseClicked(event, doubleClick);
		}
		double x = event.x() / uiScale;
		double y = event.y() / uiScale;
		Layout l = layout();
		for (int i = 0; i < ids.size(); i++) {
			if (inside(l.cards()[i], x, y)) {
				selected = ids.get(i);
				if (doubleClick) {
					confirm();
				}
				return true;
			}
		}
		if (selected != null && inside(l.confirm(), x, y)) {
			confirm();
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if ((event.key() == InputConstants.KEY_RETURN || event.key() == InputConstants.KEY_NUMPADENTER) && selected != null) {
			confirm();
			return true;
		}
		int index = selected == null ? -1 : ids.indexOf(selected);
		if (event.key() == InputConstants.KEY_RIGHT || event.key() == InputConstants.KEY_TAB) {
			selected = ids.get((index + 1) % ids.size());
			return true;
		}
		if (event.key() == InputConstants.KEY_LEFT) {
			selected = ids.get((index - 1 + ids.size()) % ids.size());
			return true;
		}
		return super.keyPressed(event);
	}

	private void confirm() {
		LookChoice.choose(SalamiClient.get().config(), selected);
		minecraft.setScreen(back);
	}

	/** Esc: den bisherigen Look behalten (und nicht wieder fragen). */
	@Override
	public void onClose() {
		LookChoice.choose(SalamiClient.get().config(), Skins.current().id());
		minecraft.setScreen(back);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	/** Für Tests: Mitte der Karte {@code index} in GUI-Koordinaten. */
	public double[] pointOfCard(int index) {
		int[] r = layout().cards()[index];
		return new double[] {(r[0] + r[2] / 2.0) * uiScale, (r[1] + r[3] / 2.0) * uiScale};
	}

	/** Für Tests: Mitte des Knopfs „Dieses Design nehmen“ in GUI-Koordinaten. */
	public double[] pointOfConfirm() {
		int[] r = layout().confirm();
		return new double[] {(r[0] + r[2] / 2.0) * uiScale, (r[1] + r[3] / 2.0) * uiScale};
	}
}
