package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.FigureStage;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.gui.wardrobe.CardGrid;
import dev.salamiclient.gui.wardrobe.EntryCard;
import dev.salamiclient.gui.wardrobe.Kit;
import dev.salamiclient.gui.wardrobe.QuickSlots;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import org.jetbrains.annotations.Nullable;

import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * Emote-Menü: alle Emotes auf einer Seite, links macht die Figur vor, worauf die Maus zeigt, darunter die Schnellwahl. Klicken
 * spielt ab, 1 bis 8 immer die Schnellwahl. Taste kurz tippen lässt das Menü offen; halten, auf ein Emote zeigen und
 * loslassen spielt es ab. Kommen mehr Emotes dazu, als auf die Seite passen, rollt das Raster.
 */
public final class EmoteWheelScreen extends Screen {
	private static final int COLUMNS = 8;
	private static final CardGrid.Measure CARDS = new CardGrid.Measure(COLUMNS, 44, 41, 47, 44);
	private static final int[] VIEW = {FigureStage.LEFT, 36, FigureStage.RIGHT, 297};
	/** Kürzer gedrückt ist getippt: Das Menü bleibt offen. */
	private static final long TAP_MS = 200L;
	/** So weit muss die Maus seit dem Öffnen gewandert sein, damit Loslassen abspielt – sonst träfe es, was zufällig darunter liegt. */
	private static final double MOVED = 4;

	private final @Nullable KeyMapping key;
	private final long openedAt = System.currentTimeMillis();
	private final FigureStage stage = new FigureStage();
	private final Anim anim = new Anim();
	private final QuickSlots quick = new QuickSlots();
	private final CardGrid<Emote> grid = new CardGrid<>();
	private SalamiWindow.Canvas canvas = new SalamiWindow.Canvas(1F, 0F, 0F, FigureStage.W, FigureStage.H);
	private long revision = -1;
	private String query = "";
	private boolean searchFocused;

	private double startX = Double.NaN;
	private double startY;
	private boolean mouseMoved;
	/** Die Taste ist seit dem Öffnen noch gedrückt. */
	private boolean held = true;
	/** Die Taste wurde im offenen Menü noch einmal gedrückt. */
	private boolean again;
	private @Nullable Emote hovered;
	private boolean overRandom;

	public EmoteWheelScreen(@Nullable KeyMapping key) {
		super(Component.translatable("salami.emotes.title"));
		this.key = key;
	}

	@Override
	protected void init() {
		canvas = FigureStage.canvas(width, height);
		grid.view(VIEW[0], VIEW[1], VIEW[2] - VIEW[0], VIEW[3] - VIEW[1]);
		fill();
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}

	/** Für {@link dev.salamiclient.SalamiClient#isTyping}. */
	public boolean isTyping() {
		return searchFocused;
	}

	private void fill() {
		revision = EmoteCatalog.revision() * 31L + Rewards.revision();
		String search = query.trim().toLowerCase(Locale.ROOT);
		List<Emote> shown = EmoteWheel.all().stream().filter(emote -> emote.displayName().toLowerCase(Locale.ROOT).contains(search)).toList();
		grid.fill(CARDS, List.of(new CardGrid.Shelf<>(null, -1, shown)));
	}

	/** „Zufall“ füllt den Rest der letzten Reihe; ohne freien Platz und beim Suchen gibt es ihn nicht. */
	private int @Nullable [] random() {
		int count = grid.cells().size();
		int free = Math.floorMod(-count, COLUMNS);
		if (free == 0 || !query.isBlank()) {
			return null;
		}
		int[] last = grid.rect(grid.cells().getLast());
		return Kit.rect(last[2] + 3, last[1], free * 47 - 3, 41);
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
		SalamiWindow.backdrop(graphics, width, height, 1F);
	}

	@Override
	//? if >=26.1 {
	/*public void extractRenderState(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.extractRenderState(g, mouseX, mouseY, partialTick);
	*///?} else {
	public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.render(g, mouseX, mouseY, partialTick);
	//?}
		TextInput.sync(this, isTyping());
		anim.frame();
		canvas = FigureStage.canvas(width, height);
		int mx = (int) Math.floor(canvas.x(mouseX));
		int my = (int) Math.floor(canvas.y(mouseY));
		if (revision != EmoteCatalog.revision() * 31L + Rewards.revision()) {
			fill();
		}
		grid.frame(anim.delta(), Anim.enabled());
		track(canvas.x(mouseX), canvas.y(mouseY));
		point(mx, my);

		g.pose().pushMatrix();
		g.pose().translate(canvas.ox(), canvas.oy());
		g.pose().scale(canvas.scale(), canvas.scale());
		stage.draw(g, font, canvas, anim, mx, my);
		quick.drawBar(g, font, hovered);
		quick.draw(g, font, hovered, true, mx, my);
		float titleW = FigureStage.head(g, font, FigureStage.LEFT, I18n.get("salami.emotes.title"), query, I18n.get("salami.emotes.search"), searchFocused, mx, my);
		drawHelp(g, FigureStage.LEFT + titleW + 10);
		drawGrid(g, mx, my);
		quick.drawDragged(g, mx, my);
		g.pose().popMatrix();
	}

	private void track(double x, double y) {
		if (Double.isNaN(startX)) {
			startX = x;
			startY = y;
		}
		mouseMoved |= Math.hypot(x - startX, y - startY) >= MOVED;
	}

	/** Worauf die Maus zeigt: ein Emote im Raster oder in der Schnellwahl, sonst nichts. */
	private void point(int mx, int my) {
		int slot = quick.hit(mx, my);
		CardGrid.Cell<Emote> cell = quick.dragging() ? null : grid.at(mx, my);
		hovered = slot >= 0 ? EmoteWheel.slots().get(slot) : cell == null ? null : cell.item();
		int[] dice = random();
		overRandom = cell == null && dice != null && Kit.inside(dice, mx, my) && Kit.inside(grid.view(), mx, my);
		FigureStage.show(hovered);
	}

	/** „Klick“ oder „B“ loslassen: abspielen – neben dem Titel, wenn der Platz reicht. */
	private void drawHelp(GuiGraphics g, float x) {
		String click = I18n.get("salami.emotes.help.click");
		String or = I18n.get("salami.emotes.help.or");
		String release = I18n.get("salami.emotes.help.release");
		String name = key == null || key.isUnbound() ? null : key.getTranslatedKeyMessage().getString();
		float room = FigureStage.SEARCH[0] - 8 - x;
		float keys = Archivo.width(font, Archivo.Face.BOLD, click, 5.7F) + 9 + (name == null ? 0 : Archivo.width(font, Archivo.Face.BOLD, name, 5.7F) + 9
			+ Archivo.width(font, Archivo.Face.TEXT, or, 6.2F) + 3);
		String text = name == null ? I18n.get("salami.emotes.help.play") : release;
		if (keys + Archivo.width(font, Archivo.Face.TEXT, text, 6.2F) > room) {
			return;
		}
		x += Kit.key(g, font, click, x, 13, Kit.QUIET, Kit.QUIET) + 3;
		if (name != null) {
			x += Archivo.fitted(g, font, Archivo.Face.TEXT, or, x, 18, 6.2F, 40, Kit.QUIET) + 3;
			x += Kit.key(g, font, name, x, 13, Kit.QUIET, Kit.QUIET) + 3;
		}
		Archivo.fitted(g, font, Archivo.Face.TEXT, text, x, 18, 6.2F, 120, Kit.QUIET);
	}

	private void drawGrid(GuiGraphics g, int mx, int my) {
		if (grid.cells().isEmpty()) {
			boolean none = query.isBlank();
			Kit.empty(g, font, (VIEW[0] + VIEW[2]) / 2F, 118, 350, none ? "menu_offline" : "menu_search",
				I18n.get(none ? "salami.cosmetics.empty.offline" : "salami.cosmetics.empty.search"),
				I18n.get(none ? "salami.cosmetics.empty.offline.hint" : "salami.cosmetics.empty.search.hint"));
			return;
		}
		g.enableScissor(VIEW[0], VIEW[1], VIEW[2], VIEW[3]);
		for (CardGrid.Cell<Emote> cell : grid.cells()) {
			int[] r = grid.rect(cell);
			if (grid.visible(r)) {
				Emote emote = cell.item();
				EntryCard.State state = new EntryCard.State(false, emote == hovered, false, false, false);
				EntryCard.emote(g, font, emote, !Rewards.has(emote.reward()), EmoteWheel.slotOf(emote) + 1, r, state, true);
			}
		}
		int[] dice = random();
		if (dice != null && grid.visible(dice)) {
			drawRandom(g, dice);
		}
		g.disableScissor();
		Kit.scrollbar(g, grid.track(), grid.thumb(), grid.hoverTrack(mx, my));
	}

	private void drawRandom(GuiGraphics g, int[] r) {
		int text = overRandom ? Kit.ON_CREAM : Kit.CREAM;
		int w = r[2] - r[0];
		Kit.box(g, r, Schnitt.R_CARD, overRandom ? Kit.CREAM : Kit.CARD);
		String name = I18n.get("salami.emotes.random");
		if (w < 60) {
			Kit.icon(g, "menu_minigames", r[0] + w / 2F - 7, r[1] + 9, 14, text);
			Kit.centered(g, font, Archivo.Face.TEXT, name, r[0] + w / 2F, r[1] + 32.3F, 5.7F, w - 3, text);
			return;
		}
		Kit.icon(g, "menu_minigames", r[0] + 12, r[1] + 13.5F, 14, text);
		Kit.text(g, font, Archivo.Face.BOLD, name, r[0] + 36, r[1] + 12.7F, 7.2F, w - 40, text);
		Kit.text(g, font, Archivo.Face.TEXT, I18n.get("salami.emotes.random.hint"), r[0] + 36, r[1] + 22.2F, 5.9F, w - 40, overRandom ? Kit.ON_CREAM : Kit.QUIET);
	}

	// ------------------------------------------------------------------ Abspielen

	private void play(@Nullable Emote emote) {
		if (emote == null) {
			return;
		}
		if (!Rewards.has(emote.reward())) {
			quick.blink();
			return;
		}
		onClose();
		Emotes.play(emote);
	}

	private void playRandom() {
		List<Emote> own = EmoteCatalog.all().stream().filter(emote -> Rewards.has(emote.reward())).toList();
		if (!own.isEmpty()) {
			play(own.get(new Random().nextInt(own.size())));
		}
	}

	/** Die Taste wurde losgelassen; beim Tippen in der Suche spielt das nichts ab. */
	private void letGo() {
		if (searchFocused) {
			held = false;
			again = false;
		} else {
			release();
		}
	}

	private void release() {
		boolean first = held;
		held = false;
		if (!first && !again) {
			return;
		}
		again = false;
		if (first && (!mouseMoved || System.currentTimeMillis() - openedAt < TAP_MS)) {
			return; // nur getippt: offen lassen
		}
		if (quick.editing()) {
			return;
		}
		if (hovered != null) {
			play(hovered);
		} else if (overRandom) {
			playRandom();
		} else if (!first) {
			onClose(); // noch einmal gedrückt, ohne auf etwas zu zeigen
		}
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		double x = canvas.x(event.x());
		double y = canvas.y(event.y());
		if (key != null && key.matchesMouse(event)) {
			again = true;
			return true;
		}
		int slot = quick.hit(x, y);
		if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT) {
			if (slot >= 0) {
				EmoteWheel.set(slot, null);
			} else {
				onClose();
			}
			return true;
		}
		if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) {
			return super.mouseClicked(event, doubleClick);
		}
		searchFocused = Kit.inside(FigureStage.SEARCH, x, y);
		if (searchFocused) {
			if (FigureStage.hitClear(query, x, y)) {
				search("");
			}
			return true;
		}
		if (Kit.inside(FigureStage.CLOSE, x, y)) {
			onClose();
			return true;
		}
		if (stage.pressed(x, y) || quick.clickedEdit(x, y) || grid.grip(x, y)) {
			return true;
		}
		CardGrid.Cell<Emote> cell = grid.at(x, y);
		if (slot >= 0) {
			Emote emote = EmoteWheel.slots().get(slot);
			if (emote == null && !quick.editing()) {
				quick.edit();
			}
			if (quick.editing()) {
				quick.select(slot);
			}
			quick.press(emote, slot, x, y); // abgespielt wird beim Loslassen, sonst ließe sich nichts ziehen
			return true;
		}
		if (cell != null) {
			quick.press(cell.item(), -1, x, y);
			return true;
		}
		int[] dice = random();
		if (dice != null && Kit.inside(dice, x, y) && Kit.inside(grid.view(), x, y)) {
			playRandom();
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		if (key != null && key.matchesMouse(event)) {
			letGo();
			return true;
		}
		double x = canvas.x(event.x());
		double y = canvas.y(event.y());
		stage.released();
		grid.release();
		Emote pressed = quick.pressed();
		int from = quick.pressedFrom();
		if (quick.release(x, y) || pressed == null) {
			return super.mouseReleased(event);
		}
		if (!quick.editing()) {
			play(pressed);
		} else if (from < 0) {
			if (Rewards.has(pressed.reward())) {
				quick.assign(pressed);
			} else {
				quick.blink();
			}
		}
		return true;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		double y = canvas.y(event.y());
		quick.drag(canvas.x(event.x()), y);
		return grid.drag(y) || stage.dragged(dragX / canvas.scale()) || super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		grid.wheel(scrollY);
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		int k = event.key();
		if (event.hasControlDown() && k == InputConstants.KEY_F) {
			searchFocused = true;
			return true;
		}
		if (searchFocused) {
			switch (k) {
				case InputConstants.KEY_ESCAPE -> {
					searchFocused = false;
					search("");
				}
				case InputConstants.KEY_BACKSPACE -> {
					if (!query.isEmpty()) {
						search(query.substring(0, query.offsetByCodePoints(query.length(), -1)));
					}
				}
				case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> {
					searchFocused = false;
					if (!query.isBlank() && !grid.cells().isEmpty()) {
						play(grid.cells().getFirst().item());
					}
				}
				default -> {
					// Zeichen kommen über charTyped
				}
			}
			return true;
		}
		if (k >= InputConstants.KEY_1 && k < InputConstants.KEY_1 + EmoteWheel.SLOTS) {
			int slot = k - InputConstants.KEY_1;
			if (!event.hasShiftDown() && !minecraft.hasShiftDown()) {
				play(EmoteWheel.slots().get(slot));
			} else if (hovered != null && Rewards.has(hovered.reward())) {
				EmoteWheel.set(slot, hovered);
			} else if (hovered != null) {
				quick.blink();
			}
			return true;
		}
		if (key != null && key.matches(event)) {
			again |= !held; // solange die Taste vom Öffnen noch unten ist, sind das nur Wiederholungen
			return true;
		}
		if (k == InputConstants.KEY_ESCAPE && !query.isEmpty()) {
			search("");
			return true;
		}
		return super.keyPressed(event);
	}

	@Override
	public boolean keyReleased(KeyEvent event) {
		if (key != null && key.matches(event)) {
			letGo();
			return true;
		}
		return super.keyReleased(event);
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		if (!searchFocused || !event.isAllowedChatCharacter()) {
			return super.charTyped(event);
		}
		if (query.length() < 32) {
			search(query + event.codepointAsString());
		}
		return true;
	}

	private void search(String text) {
		query = text;
		fill();
		grid.jump(0);
	}

	// ------------------------------------------------------------------ Für Tests

	/** Mitte der Karte dieses Emotes, von {@code slot:3} (Schnellwahl), {@code random} oder {@code search} in GUI-Koordinaten; {@code null}, wenn nicht zu sehen. */
	public double @Nullable [] pointOf(String what) {
		int[] r = what.equals("random") ? random() : what.equals("search") ? FigureStage.SEARCH : what.startsWith("slot:") ? QuickSlots.rect(Integer.parseInt(what.substring(5))) : null;
		for (CardGrid.Cell<Emote> cell : grid.cells()) {
			if (cell.item().id().equals(what) && grid.visible(grid.rect(cell))) {
				r = grid.rect(cell);
			}
		}
		return r == null ? null : new double[] {canvas.guiX((r[0] + r[2]) / 2.0), canvas.guiY((r[1] + r[3]) / 2.0)};
	}

	public int cards() {
		return grid.cells().size();
	}

	/** Muss man rollen, um alle Emotes zu sehen? */
	public boolean scrolls() {
		return grid.thumb() != null;
	}

	@Override
	public void removed() {
		MenuFigure.reset();
		FigureIcons.clear();
		super.removed();
	}

	@Override
	public void onClose() {
		minecraft.setScreen(null);
	}
}
