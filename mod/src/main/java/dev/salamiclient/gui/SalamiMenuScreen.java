package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.ConfigManager;
import dev.salamiclient.friends.Friends;
import dev.salamiclient.gui.clickgui.ClickGuiScreen;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.FigureStage;
import dev.salamiclient.gui.figure.WornSlots;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.gui.skin.Skins;
import dev.salamiclient.gui.wardrobe.Notes;
import dev.salamiclient.gui.wardrobe.OutfitBar;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.Setting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

/**
 * Salami-Menü (Menü-Taste, Standard Rechte Umschalttaste; außerdem Knöpfe im Titelbildschirm und
 * Pausemenü und der Eintrag in Mod Menu): Einstieg ins Spielmenü – Mods, HUD, Configs, Panel-Ansicht,
 * Freunde, Cosmetics und Minispiele.
 *
 * <p>Aufbau und Aussehen kommen vom Look ({@link MenuView} des aktuellen {@link dev.salamiclient.gui.skin.Skin});
 * dieser Bildschirm hält nur Logik und Eingabe. Rechnet wie die übrigen Salami-Menüs in skalierten
 * Koordinaten (Modul „Oberfläche“).
 */
public final class SalamiMenuScreen extends Screen {
	/**
	 * Bildschirm, aus dem das Salami-Menü zuletzt geöffnet wurde (Titelbildschirm, Pausemenü, Mod Menu;
	 * {@code null} = im Spiel über die Taste). Dorthin führt {@link #closeAll}.
	 */
	private static Screen origin;

	private final ModuleManager modules;
	private final ConfigManager config;
	private final Screen parent;
	private float uiScale = 1f;
	private final FigureStage stage = new FigureStage();
	/** Zeile ganz unten für Meldungen zu Outfit und Plätzen. */
	private static final int[] NOTE = {FigureStage.LEFT, 290, FigureStage.RIGHT, 305};
	private final Notes notes = new Notes();
	private final Anim anim = new Anim();
	/** Suche im breiten Fenster: findet Menüs und Mods. */
	private String query = "";
	/** So viele Treffer passen ins Fenster. */
	private static final int MAX_FOUND = 20;

	/** Im Spiel über die Menü-Taste: schließen führt zurück ins Spiel. */
	public SalamiMenuScreen(ModuleManager modules, ConfigManager config) {
		this(modules, config, null);
	}

	/** Aus einem anderen Bildschirm (Titelbildschirm, Pausemenü, Mod Menu): schließen führt dorthin zurück. */
	public SalamiMenuScreen(ModuleManager modules, ConfigManager config, Screen parent) {
		super(Component.translatable("salami.clickgui.title"));
		this.modules = modules;
		this.config = config;
		this.parent = parent;
		origin = parent;
	}

	/** Öffnet das Salami-Menü über {@code parent} (Knöpfe im Titelbildschirm und Pausemenü, Mod Menu). */
	public static SalamiMenuScreen over(Screen parent) {
		SalamiClient salami = SalamiClient.get();
		return new SalamiMenuScreen(salami.modules(), salami.config(), parent);
	}

	/**
	 * Schließt alle Salami-Menüs auf einmal (Menü-Taste): zurück zu dem Bildschirm, aus dem das Menü
	 * geöffnet wurde – ins Spiel, ins Pausemenü oder zum Titelbildschirm.
	 */
	public static void closeAll(Minecraft minecraft) {
		Screen target = origin;
		// Pausemenü nur in einer Welt, sonst (z. B. Titelbildschirm) nur ohne Welt
		boolean inWorld = minecraft.level != null;
		if (target instanceof PauseScreen ? !inWorld : inWorld) {
			target = null;
		}
		minecraft.setScreen(target);
	}

	/**
	 * Menü-Taste in einem Salami-Bildschirm (Mods, Panel-Ansicht, HUD-Editor, Configs …): schließt immer
	 * alle Salami-Menüs auf einmal ({@link #closeAll}) – außer {@code typing}, dann gehört die Taste dem
	 * Textfeld bzw. Spiel. Esc geht dagegen eine Ebene zurück.
	 *
	 * @return {@code true}, wenn die Taste verbraucht wurde
	 */
	public static boolean closeOnMenuKey(Minecraft minecraft, KeyEvent event, boolean typing) {
		if (typing || !SalamiClient.get().clickGuiKey().matches(event)) {
			return false;
		}
		closeAll(minecraft);
		return true;
	}

	@Override
	protected void init() {
		uiScale = GuiScaleModule.clickGuiScale();
	}

	/** Beim ersten Öffnen überhaupt: zuerst das Design der Menüs wählen lassen. */
	@Override
	public void tick() {
		super.tick();
		if (LookChoice.shouldAsk(config)) {
			minecraft.setScreen(new LookChoiceScreen(this, model()));
		}
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return pausesGame();
	}

	/**
	 * Aus dem Pausemenü geöffnet: dann bleibt eine Einzelspielerwelt in allen Salami-Menüs angehalten
	 * (sonst liefe sie weiter, während man Einstellungen durchsieht). Mit der Taste im Spiel geöffnet
	 * läuft das Spiel wie bisher weiter.
	 */
	public static boolean pausesGame() {
		return origin instanceof PauseScreen;
	}

	// ------------------------------------------------------------------ Inhalt

	/** Die kompakte Fläche, in der der Look das Menü rechnet und zeichnet. */
	private SalamiWindow.Canvas canvas() {
		return staged() ? FigureStage.canvas(width, height) : SalamiWindow.canvas(width, height);
	}

	/** Zeigt der Look das breite Fenster mit der Figur? */
	private static boolean staged() {
		return Skins.current().menuView().stage();
	}

	/** Für {@link SalamiClient#isTyping}: im breiten Fenster geht Tippen immer in die Suche. */
	public boolean isTyping() {
		return staged();
	}

	private int uiWidth() {
		return canvas().w();
	}

	private int uiHeight() {
		return canvas().h();
	}

	/** Inhalt des Salami-Menüs für Vorschauen (Auswahl des Designs aus Configs). */
	public static MenuView.Model previewModel() {
		Screen saved = origin; // der Konstruktor merkt sich den Ursprung – für eine Vorschau nicht
		SalamiClient salami = SalamiClient.get();
		MenuView.Model model = new SalamiMenuScreen(salami.modules(), salami.config(), null).model();
		origin = saved;
		return model;
	}

	private MenuView.Model model() {
		int total = 0;
		int enabled = 0;
		for (Module module : modules.all()) {
			total++;
			if (module.isEnabled()) {
				enabled++;
			}
		}
		// ungelesene Nachrichten und offene Anfragen als Zahl an den Freunden
		int friendsBadge = Friends.unreadTotal() + (int) Friends.requests().stream().filter(Friends.Request::incoming).count();
		long online = Friends.friends().stream().filter(Friends.Friend::online).count();
		List<MenuView.Entry> entries = List.of(
			new MenuView.Entry(MenuView.Kind.MODS, I18n.get("salami.menu.mods"), enabled + " / " + total, 0),
			new MenuView.Entry(MenuView.Kind.HUD, I18n.get("salami.menu.hud"), null, 0),
			new MenuView.Entry(MenuView.Kind.CONFIGS, I18n.get("salami.clickgui.configs"), null, 0),
			new MenuView.Entry(MenuView.Kind.PANELS, I18n.get("salami.menu.panels"), null, 0),
			new MenuView.Entry(MenuView.Kind.FRIENDS, I18n.get("salami.menu.friends"), online > 0 ? I18n.get("salami.menu.online", online) : null,
				friendsBadge),
			new MenuView.Entry(MenuView.Kind.COSMETICS, I18n.get("salami.menu.cosmetics"), null, 0),
			new MenuView.Entry(MenuView.Kind.MINIGAMES, I18n.get("salami.clickgui.minigames"), null, 0));
		List<MenuView.Entry> more = List.of(new MenuView.Entry(MenuView.Kind.EMOTES, I18n.get("salami.cosmetics.tab.emotes"), null, 0),
			new MenuView.Entry(MenuView.Kind.MUSIC, I18n.get("salami.music.title"), null, 0));
		if (staged() && !query.isBlank()) {
			String search = query.trim().toLowerCase(Locale.ROOT);
			entries = Stream.concat(entries.stream(), more.stream()).filter(entry -> entry.label().toLowerCase(Locale.ROOT).contains(search)).toList();
		}
		int worn = WornSlots.count();
		MenuView.Stage extra = new MenuView.Stage(query, more, quick(grid()), I18n.get("salami.menu.enabled", enabled, total),
			I18n.get("salami.menu.worn", worn));
		return new MenuView.Model("Salami", I18n.get("salami.menu.status", enabled, total), entries, I18n.get("salami.menu.hint"),
			quick(quickModules()), extra);
	}

	/**
	 * Module für die Schnellschalter (Looks dürfen sie zeigen, z. B. als Hotbar der Werkbank): die am
	 * häufigsten umgeschalteten, sofern es sie gibt.
	 */
	private static final List<String> QUICK = List.of("zoom", "free_look", "fullbright", "hitbox", "capes", "toggle_sprint", "hats",
		"time_changer", "particles");
	/** Mods auf dem Symbolbild des Mods-Knopfs. */
	private static final List<String> GRID = List.of("crosshair", "zoom", "keystrokes", "particles", "armor_hud", "nametags", "free_look", "cps",
		"fullbright");

	/** Schnellschalter oder, beim Suchen im breiten Fenster, die gefundenen Mods. */
	private List<Module> quickModules() {
		if (!staged() || query.isBlank()) {
			return modules(QUICK);
		}
		String search = query.trim().toLowerCase(Locale.ROOT);
		int menus = (int) MENU_LABELS.stream().filter(key -> I18n.get(key).toLowerCase(Locale.ROOT).contains(search)).count();
		return modules.all().stream().filter(module -> I18n.get(module.translationKey()).toLowerCase(Locale.ROOT).contains(search))
			.limit(MAX_FOUND - menus).toList();
	}

	/** Beschriftungen aller Menüs (siehe {@link #model}). */
	private static final List<String> MENU_LABELS = List.of("salami.menu.mods", "salami.menu.hud", "salami.clickgui.configs", "salami.menu.panels",
		"salami.menu.friends", "salami.menu.cosmetics", "salami.clickgui.minigames", "salami.cosmetics.tab.emotes", "salami.music.title");

	/** Neun Mods fürs Symbolbild, abwechselnd an und aus, solange es von beiden genug gibt. */
	private List<Module> grid() {
		List<Module> pool = new ArrayList<>(modules(GRID));
		modules.all().stream().filter(module -> module.isEnabled() && !pool.contains(module)).forEach(pool::add);
		List<Module> on = pool.stream().filter(Module::isEnabled).toList();
		List<Module> off = pool.stream().filter(module -> !module.isEnabled()).toList();
		List<Module> grid = new ArrayList<>();
		for (int i = 0; i < 9 && i < pool.size(); i++) {
			if (i < on.size()) {
				grid.add(on.get(i));
			}
			if (i < off.size()) {
				grid.add(off.get(i));
			}
		}
		return grid.subList(0, Math.min(9, grid.size()));
	}

	private List<Module> modules(List<String> ids) {
		List<Module> list = new ArrayList<>();
		for (String id : ids) {
			modules.get(id).ifPresent(list::add);
		}
		return list;
	}

	private static List<MenuView.Quick> quick(List<Module> modules) {
		List<MenuView.Quick> list = new ArrayList<>();
		for (Module module : modules) {
			list.add(new MenuView.Quick(module.id(), I18n.get(module.translationKey()), module.description(), module.isEnabled(),
				shortKey(module), hasSettings(module)));
		}
		return list;
	}

	/** Kurzer Name der Taste des Moduls (eigene Umschalt-Taste, sonst die erste belegte Taste seiner Einstellungen), höchstens 2 Zeichen. */
	private static String shortKey(Module module) {
		KeybindSetting key = module.keybind.isBound() ? module.keybind : null;
		if (key == null) {
			for (Setting<?> setting : module.settings()) {
				if (setting instanceof KeybindSetting bind && !setting.isHidden() && bind.isBound()) {
					key = bind;
					break;
				}
			}
		}
		if (key == null) {
			return null;
		}
		String name = key.keyName();
		return name.length() <= 2 ? name : null;
	}

	private static boolean hasSettings(Module module) {
		for (Setting<?> setting : module.settings()) {
			if (!setting.isHidden()) {
				return true;
			}
		}
		return false;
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
		TextInput.sync(this, isTyping());
		anim.frame();
		MenuView view = Skins.current().menuView();
		MenuView.Model model = model();
		SalamiWindow.Canvas canvas = canvas();
		int mx = (int) Math.floor(canvas.x(mouseX));
		int my = (int) Math.floor(canvas.y(mouseY));
		g.pose().pushMatrix();
		g.pose().translate(canvas.ox(), canvas.oy());
		g.pose().scale(canvas.scale(), canvas.scale());
		if (!Skins.current().ownWindow()) {
			// ältere Looks zeichnen direkt auf ihren Hintergrund: der liegt als Grund in der kompakten Fläche
			g.enableScissor(0, 0, canvas.w(), canvas.h());
			Skins.current().backdrop(g, canvas.w(), canvas.h());
			g.disableScissor();
		}
		if (view.stage()) {
			stage.draw(g, font, canvas, anim, mx, my);
			OutfitBar.draw(g, font, mx, my);
			WornSlots.draw(g, font, mx, my);
			FigureStage.head(g, font, FigureStage.LEFT, model.title(), query, I18n.get("salami.menu.search"), !query.isEmpty(), mx, my);
		}
		view.render(g, font, model, uiWidth(), uiHeight(), mx, my);
		if (view.stage() && notes.showing()) {
			notes.draw(g, font, NOTE, mx, my);
		}
		g.pose().popMatrix();

		List<Component> tooltip = view.tooltip(font, model, uiWidth(), uiHeight(), mx, my);
		if (tooltip != null && !tooltip.isEmpty()) {
			List<FormattedCharSequence> lines = new ArrayList<>();
			for (Component line : tooltip) {
				lines.addAll(font.split(line, 220));
			}
			g.setTooltipForNextFrame(lines, mouseX, mouseY);
		}
	}

	// ------------------------------------------------------------------ Für Tests

	/** Mitte des Eintrags {@code kind} in GUI-Koordinaten oder {@code null} – für Tests (sucht über {@link MenuView#hit}). */
	public double[] pointOf(MenuView.Kind kind) {
		MenuView view = Skins.current().menuView();
		MenuView.Model model = model();
		return find((x, y) -> {
			MenuView.Entry entry = view.hit(model, uiWidth(), uiHeight(), x, y);
			return entry != null && entry.kind() == kind;
		});
	}

	/** Mitte des Schnellschalters {@code index} in GUI-Koordinaten oder {@code null}, wenn der Look keine zeigt – für Tests. */
	public double[] pointOfQuick(int index) {
		MenuView view = Skins.current().menuView();
		MenuView.Model model = model();
		return find((x, y) -> view.hitQuick(model, uiWidth(), uiHeight(), x, y) == index);
	}

	/** Mitte aller UI-Punkte (Raster 2 Pixel), auf die {@code test} zutrifft, in GUI-Koordinaten. */
	private double[] find(java.util.function.BiPredicate<Double, Double> test) {
		int x0 = Integer.MAX_VALUE;
		int y0 = Integer.MAX_VALUE;
		int x1 = -1;
		int y1 = -1;
		for (int y = 1; y < uiHeight(); y += 2) {
			for (int x = 1; x < uiWidth(); x += 2) {
				if (test.test((double) x, (double) y)) {
					x0 = Math.min(x0, x);
					y0 = Math.min(y0, y);
					x1 = Math.max(x1, x);
					y1 = Math.max(y1, y);
				}
			}
		}
		return x1 < 0 ? null : new double[] {canvas().guiX((x0 + x1) / 2.0), canvas().guiY((y0 + y1) / 2.0)};
	}

	// ------------------------------------------------------------------ Eingabe

	/** Eingabetaste beim Suchen: das erste Menü oder die Einstellungen des ersten Mods. */
	private void openFirst() {
		List<MenuView.Entry> entries = model().entries();
		List<Module> found = quickModules();
		if (!entries.isEmpty()) {
			open(entries.get(0).kind());
		} else if (!found.isEmpty() && hasSettings(found.get(0))) {
			minecraft.setScreen(new ModSettingsScreen(modules, found.get(0), this));
		}
	}

	private void open(MenuView.Kind kind) {
		switch (kind) {
			case MODS -> minecraft.setScreen(new ModsScreen(modules, this));
			case HUD -> minecraft.setScreen(new HudEditorScreen(this));
			case CONFIGS -> minecraft.setScreen(new ConfigsScreen(this));
			// Panel-Ansicht nur als Unteransicht: Esc führt hierher zurück
			case PANELS -> minecraft.setScreen(new ClickGuiScreen(modules, config, this));
			case FRIENDS -> minecraft.setScreen(new FriendsScreen(this));
			case COSMETICS -> minecraft.setScreen(new CosmeticsScreen(this));
			case MINIGAMES -> MinigamesScreen.open(this);
			case EMOTES -> minecraft.setScreen(new CosmeticsScreen(this, CosmeticsScreen.Tab.EMOTES));
			case MUSIC -> minecraft.setScreen(new MusicScreen(this));
		}
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		MenuView view = Skins.current().menuView();
		MenuView.Model model = model();
		double x = canvas().x(event.x());
		double y = canvas().y(event.y());
		if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
			if (view.stage() && clickStage(x, y)) {
				return true;
			}
			MenuView.Entry entry = view.hit(model, uiWidth(), uiHeight(), x, y);
			if (entry != null) {
				open(entry.kind());
				return true;
			}
			if (view.hitClose(model, uiWidth(), uiHeight(), x, y)) {
				onClose();
				return true;
			}
		}
		int quick = view.hitQuick(model, uiWidth(), uiHeight(), x, y);
		List<Module> quickModules = quickModules();
		if (quick >= 0 && quick < quickModules.size()) {
			Module module = quickModules.get(quick);
			if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT && hasSettings(module)) {
				minecraft.setScreen(new ModSettingsScreen(modules, module, this));
			} else if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
				modules.toggle(module);
			}
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}

	/** Klick auf Figur, Plätze oder Schließen im breiten Fenster. */
	private boolean clickStage(double x, double y) {
		if (SalamiWindow.inside(FigureStage.CLOSE, x, y)) {
			onClose();
			return true;
		}
		if (FigureStage.hitClear(query, x, y)) {
			query = "";
			return true;
		}
		if (stage.pressed(x, y) || notes.clicked(font, NOTE, x, y)
			|| OutfitBar.clicked(x, y, notes, () -> minecraft.setScreen(new CosmeticsScreen(this, CosmeticsScreen.Tab.OUTFITS)))) {
			return true;
		}
		if (WornSlots.hitAction(x, y)) {
			WornSlots.takeAllOff(notes);
			return true;
		}
		WornSlots.Slot slot = WornSlots.hit(x, y);
		if (slot != null && !WornSlots.takeOff(slot, notes)) {
			minecraft.setScreen(new CosmeticsScreen(this, slot.tab()));
		}
		return slot != null;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		return stage.dragged(dragX / canvas().scale()) || super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		stage.released();
		return super.mouseReleased(event);
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		if (!isTyping() || !event.isAllowedChatCharacter()) {
			return super.charTyped(event);
		}
		if (query.length() < 32) {
			query += event.codepointAsString();
		}
		return true;
	}

	@Override
	public void removed() {
		FigureIcons.clear();
		super.removed();
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		// Die Menü-Taste schließt das Menü wieder (wie in allen Salami-Bildschirmen)
		if (closeOnMenuKey(minecraft, event, !query.isEmpty())) {
			return true;
		}
		if (!query.isEmpty()) {
			switch (event.key()) {
				case InputConstants.KEY_BACKSPACE -> query = query.substring(0, query.length() - 1);
				case InputConstants.KEY_ESCAPE -> query = "";
				case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> openFirst();
				default -> {
					return super.keyPressed(event);
				}
			}
			return true;
		}
		if (event.key() == InputConstants.KEY_RETURN || event.key() == InputConstants.KEY_NUMPADENTER) {
			open(MenuView.Kind.MODS);
			return true;
		}
		return super.keyPressed(event);
	}
}
