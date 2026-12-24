package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.ActionSetting;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.DeviceSetting;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import dev.salamiclient.setting.Setting;
import dev.salamiclient.setting.StringListSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Einstellungen eines Moduls aus dem Mods-Menü – als Seitenleiste links: in einer Welt bleibt das Spiel daneben
 * sichtbar, jede Änderung zeigt sich dort sofort. Unter den Einstellungen stehen weitere Mods zum direkten Wechseln.
 *
 * <p>Aufbau: Kopfzeile (Zurück, Name, Modul an/aus), Beschreibung, Live-Vorschau ({@link Module#hasPreview()}),
 * Leiste mit Suche und „Alles zurücksetzen“, darunter die Einstellungen in aufklappbaren Abschnitten
 * („Darstellung“ und {@link Setting#group()}). Geänderte Einstellungen tragen links eine Marke und vor dem
 * Bedienfeld einen Zurücksetzen-Pfeil; der Tooltip nennt den Standard.
 *
 * <p>Maus: Linksklick ändert, Rechtsklick ändert rückwärts bzw. setzt zurück – wie in der ClickGUI. Farben
 * öffnen den {@link ColorPicker}, Klick auf die Zahl eines Reglers lässt sie tippen. Tastatur: ↑/↓ wählt,
 * Enter/Leertaste ändert, ←/→ stellt ein, Entf setzt zurück, Strg+F sucht.
 */
public final class ModSettingsScreen extends Screen {
	private static final int ROW = 18;
	private static final int PAD = 10;
	/** Breite der Seitenleiste. */
	private static final int MIN_W = 190;
	private static final int MAX_W = 260;
	/** Kopf: „Zurück“ und Schalter, darunter der Name – oder alles in einer Zeile ({@link Skin#titleLeft}). */
	private static final int HEADER = 41;
	private static final int HEADER_LEFT = 32;
	private static final String MORE = "@more";
	/** Höhe der Live-Vorschau oben ({@link Module#hasPreview()}). */
	private static final int PREVIEW_H = 52;
	/** Leiste mit Suche und „Alles zurücksetzen“. */
	private static final int TOOLBAR_H = 14;
	private static final int RESET_ICON = 7;
	private static final String APPEARANCE = "@appearance";

	private final ModuleManager modules;
	private final Module module;
	private final Screen parent;
	private final Anim anim = new Anim();
	private float uiScale = 1f;
	/** Angezeigte und angestrebte Bildlauf-Position (weiches Scrollen). */
	private double scroll;
	private double scrollTarget;
	/** Griff der Bildlaufleiste wird gezogen: Abstand der Maus zur Griff-Oberkante, sonst -1. */
	private double scrollGrab = -1;
	private float openProgress;
	/** Aufklapp-Zustand je Abschnitt (0 zu … 1 offen). */
	private final Map<String, Float> sectionOpen = new HashMap<>();
	private final Map<Setting<?>, Float> hoverProgress = new IdentityHashMap<>();
	private NumberSetting draggedSlider;
	private KeybindSetting listeningKeybind;
	private boolean capturedLastKey;
	/** Gerade bearbeitete Text-Einstellung und der noch nicht übernommene Text. */
	private TextSetting editingText;
	/** Gerade bearbeitete Wortliste (als eine Zeile mit Kommas). */
	private StringListSetting editingList;
	/** Zahl, die gerade getippt wird. */
	private NumberSetting editingNumber;
	private String editBuffer = "";
	/** Suche in den Einstellungen. */
	private String query = "";
	private boolean searchFocused;
	/** Offener Farbwähler oder {@code null}. */
	private ColorPicker picker;
	/** Offene Auswahlliste (Modus mit vielen Werten) oder {@code null}. */
	private ModeDropdown dropdown;
	/** Beim nächsten Zeichnen zu dieser Einstellung scrollen ({@link #editText}). */
	private Setting<?> scrollTo;
	/** Tastatur-Auswahl (Index in {@link #focusable}) und ob sie sichtbar ist (nach Tastendruck). */
	private int focus = -1;
	private boolean focusVisible;
	/** „Alles zurücksetzen“ wartet bis dahin auf den zweiten Klick. */
	private long confirmResetUntil;

	/**
	 * Zeile: eine Einstellung oder ({@code setting == null}) eine Abschnitts-Überschrift
	 * bzw. ein weiterer Mod ({@code other}). {@code h} ist die
	 * sichtbare Höhe (kleiner als {@link #ROW}, während ein Abschnitt auf- oder zuklappt).
	 */
	private record Row(Setting<?> setting, String title, String section, int y, int h, int count, Module other) {
		Row(Setting<?> setting, String title, String section, int y, int h, int count) {
			this(setting, title, section, y, h, count, null);
		}

		boolean isHeader() {
			return setting == null && other == null;
		}

		boolean full() {
			return h >= ROW;
		}
	}

	public ModSettingsScreen(ModuleManager modules, Module module, Screen parent) {
		super(Component.translatable(module.translationKey()));
		this.modules = modules;
		this.module = module;
		this.parent = parent;
	}

	@Override
	protected void init() {
		uiScale = SalamiWindow.fitScale(width, height, 300, 200);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	/** {@code true}, wenn der letzte Tastendruck für eine Tastenbelegung verbraucht wurde. */
	public boolean wasCapturingKey() {
		return capturedLastKey || listeningKeybind != null || typing() || (picker != null && picker.isEditingText());
	}

	/** Öffnet den Farbwähler unter der Zeile dieser Farbe (auch für Tests); {@code null}, wenn sie nicht sichtbar ist. */
	public ColorPicker openColorPicker(ColorSetting color) {
		for (Row row : rows()) {
			if (row.setting() == color && row.full()) {
				int[] r = control(row);
				// im Fensterrahmen halten (unter der Zeile, sonst darüber), höchstens bis zum Bildschirmrand
				int[] f = frame();
				int screenW = Math.round(width / uiScale);
				int screenH = Math.round(height / uiScale);
				int[] bounds = {0, Math.max(0, f[1]), screenW, Math.min(screenH, f[3])};
				picker = new ColorPicker(color, r[2], r[1], r[3], bounds);
				return picker;
			}
		}
		return null;
	}

	/** Modus mit vielen Werten oder Galerie: Klick öffnet die Auswahlliste statt weiterzuschalten. */
	private static boolean usesDropdown(ModeSetting<?> mode) {
		return mode.gallery() != null || mode.choices().size() >= ModeDropdown.MIN_VALUES;
	}

	/** Öffnet die Auswahlliste unter dem Bedienfeld (auch für Tests); {@code null}, wenn die Zeile nicht sichtbar ist. */
	public ModeDropdown openDropdown(Setting<?> mode) {
		for (Row row : rows()) {
			if (row.setting() == mode && row.full()) {
				int[] f = frame();
				int[] bounds = {f[0], Math.max(0, f[1]), f[2], f[3]};
				dropdown = new ModeDropdown(mode, font, control(row), bounds);
				return dropdown;
			}
		}
		return null;
	}

	/** Offener Farbwähler oder {@code null}. */
	public ColorPicker colorPicker() {
		return picker;
	}

	/** Öffnet das Fenster bei dieser Einstellung: Abschnitt aufklappen und hinscrollen. */
	public void scrollTo(Setting<?> setting) {
		if (setting.group() != null) {
			setSectionOpen(setting.group(), true);
		}
		scrollTo = setting;
	}

	/** Text-Einstellung gleich bearbeiten (aus der Panel-Ansicht); scrollt beim ersten Zeichnen zu ihr. */
	public void editText(TextSetting text) {
		editingText = text;
		editBuffer = text.get();
		scrollTo = text;
	}

	/** Wortliste als eine Zeile bearbeiten (Einträge mit Komma getrennt); scrollt zu ihr. */
	public void editList(StringListSetting list) {
		editingList = list;
		editBuffer = list.joined();
		scrollTo = list;
	}

	/** Suchtext setzen (auch für Tests). */
	public void search(String text) {
		query = text == null ? "" : text;
		scroll = scrollTarget = 0;
	}

	/** Abschnitt auf- oder zuklappen (auch für Tests); {@code id} wie in {@link Setting#group(String)}. */
	public void setSectionOpen(String id, boolean open) {
		String key = sectionKey(id);
		SectionState.setCollapsed(key, !open);
	}

	/** „Alles zurücksetzen“ anklicken (Tests; zweimal = bestätigt). */
	public void resetAllForTest() {
		pressResetAll();
	}

	/** Anzahl der gerade sichtbaren Einstellungen (Tests: Suche, Abschnitte). */
	public int visibleSettingsForTest() {
		int n = 0;
		for (Row row : rows()) {
			if (row.setting() != null && row.full()) {
				n++;
			}
		}
		return n;
	}

	private boolean editing() {
		return editingText != null || editingList != null || editingNumber != null;
	}

	private boolean typing() {
		return editing() || searchFocused;
	}

	private int editMaxLength() {
		return editingText != null ? editingText.maxLength() : editingList != null ? editingList.maxJoinedLength() : 12;
	}

	private void commitText() {
		if (editingText != null) {
			editingText.set(editBuffer);
			editingText = null;
		}
		if (editingList != null) {
			editingList.setJoined(editBuffer);
			editingList = null;
		}
		if (editingNumber != null) {
			editingNumber.parse(editBuffer);
			editingNumber = null;
		}
	}

	private void cancelText() {
		editingText = null;
		editingList = null;
		editingNumber = null;
	}

	private String sectionKey(String section) {
		return module.id() + ":" + section;
	}

	private boolean isOpen(String section) {
		return !SectionState.isCollapsed(sectionKey(section));
	}

	private void toggleSection(String section) {
		setSectionOpen(section, !isOpen(section));
	}

	/** Sichtbarer Anteil eines Abschnitts (0..1), weich zwischen auf und zu. */
	private float openness(String section) {
		Float value = sectionOpen.get(section);
		return value == null ? (isOpen(section) ? 1F : 0F) : value;
	}

	private void animateSections() {
		Set<String> seen = new HashSet<>(sectionOpen.keySet());
		for (Setting<?> setting : module.settings()) {
			if (setting.group() != null) {
				seen.add(setting.group());
			}
		}
		seen.add(APPEARANCE);
		seen.add(MORE);
		for (String section : seen) {
			float target = isOpen(section) ? 1F : 0F;
			sectionOpen.put(section, anim.toward(openness(section), target));
		}
	}

	// ------------------------------------------------------------------ Layout

	private int uiW() {
		return Math.round(width / uiScale);
	}

	private int uiH() {
		return Math.round(height / uiScale);
	}

	/** Die Seitenleiste {x0, y0, x1, y1}. */
	private int[] frame() {
		int top = 0;
		return new int[] {0, top, Math.min(uiW(), Math.max(MIN_W, Math.min(MAX_W, uiW() * 36 / 100))), uiH()};
	}

	/** Breite des Bedienfelds rechts in der Zeile: Schalter brauchen wenig, der Name bekommt den Rest. */
	private int controlWidth(Row row) {
		if (row.setting() instanceof BoolSetting) {
			return SalamiWindow.skin().toggleSize()[0];
		}
		int[] c = content();
		return (c[2] - c[0]) * 46 / 100;
	}

	private static boolean titleLeft() {
		return SalamiWindow.skin().titleLeft();
	}

	private static int headerHeight() {
		return titleLeft() ? HEADER_LEFT : HEADER;
	}

	private int[] backButton() {
		int[] f = frame();
		if (titleLeft()) {
			f[1] += 4;
		}
		return SalamiWindow.backButton(font, f);
	}

	/** Rechte Kante der Leiste in GUI-Pixeln. */
	public float sidebarWidth() {
		return frame()[2] * uiScale;
	}

	/** Schalter des Moduls oben rechts samt „An“/„Aus“ davor. */
	private int[] toggle() {
		int[] f = frame();
		int label = Math.max(TextFit.lineWidth(font, I18n.get("salami.on")), TextFit.lineWidth(font, I18n.get("salami.off")));
		int size = SalamiWindow.skin().toggleSize()[0];
		int top = f[1] + (titleLeft() ? 11 : 6);
		return new int[] {f[2] - PAD - size - 4 - label, top, f[2] - PAD, top + Math.max(11, SalamiWindow.skin().toggleSize()[1])};
	}

	private List<String> description() {
		int[] f = frame();
		return descriptionLines(f[2] - f[0] - 2 * PAD);
	}

	/** Wenig Höhe (z. B. Menügröße 150 %): Beschreibung nur einzeilig, Vorschau erst bei genug Platz. */
	private boolean compact() {
		return uiH() < 200;
	}

	/** Zeilen der Beschreibung, höchstens zwei, gekürzt mit „…“ (ganz im Tooltip). */
	private List<String> descriptionLines(int width) {
		Component text = module.description();
		return text == null ? List.of() : TextFit.wrap(font, text.getString(), width, compact() ? 1 : 2);
	}

	/** Beschreibung ist gekürzt (Tooltip über der Zeile zeigt sie ganz). */
	private boolean descriptionCut() {
		List<String> lines = description();
		return !lines.isEmpty() && lines.get(lines.size() - 1).endsWith("…");
	}

	/** Oberkante der Live-Vorschau bzw. der Leiste, wenn es keine gibt. */
	private int belowDescription() {
		int[] f = frame();
		List<String> desc = description();
		return f[1] + headerHeight() + desc.size() * 10 + (desc.isEmpty() ? 0 : 5);
	}

	/**
	 * Höhe der Live-Vorschau: voll, wenn darunter noch mindestens drei Einstellungen Platz haben, sonst
	 * flacher, auf sehr kleinen Flächen gar nicht (0).
	 */
	private int previewHeight() {
		if (!module.hasPreview()) {
			return 0;
		}
		int[] f = frame();
		int desc = description().size();
		int available = f[3] - f[1];
		// unter der Vorschau sollen mindestens 4 Einstellungen sichtbar bleiben, sonst lieber keine Vorschau
		int fixed = headerHeight() + desc * 10 + (desc > 0 ? 5 : 0) + TOOLBAR_H + 6 + PAD + 2 + 4 * ROW + 4;
		int room = available - fixed;
		return room >= PREVIEW_H ? PREVIEW_H : room >= 30 ? 30 : 0;
	}

	/** Kasten der Live-Vorschau {x0, y0, x1, y1} (nur bei {@link Module#hasPreview()}). */
	private int[] previewBox() {
		int[] f = frame();
		int top = belowDescription();
		return new int[] {f[0] + PAD, top, f[2] - PAD, top + previewHeight()};
	}

	/** Leiste über den Einstellungen {x0, y0, x1, y1}. */
	private int[] toolbar() {
		int[] f = frame();
		int top = belowDescription() + (previewHeight() > 0 ? previewHeight() + 4 : 0);
		return new int[] {f[0] + PAD, top, f[2] - PAD, top + TOOLBAR_H};
	}

	private int[] resetAllButton() {
		int[] t = toolbar();
		int w = confirming() ? TextFit.lineWidth(font, I18n.get("salami.settings.reset_confirm")) + 14 + RESET_ICON : TOOLBAR_H + 2;
		return new int[] {t[2] - w, t[1], t[2], t[3]};
	}

	private int[] searchBox() {
		int[] t = toolbar();
		int right = resetAllButton()[0] - 6;
		return new int[] {t[0], t[1], Math.max(t[0] + 40, right), t[3]};
	}

	private boolean confirming() {
		return System.currentTimeMillis() < confirmResetUntil;
	}

	private int[] content() {
		int[] f = frame();
		int top = toolbar()[3] + 6;
		return new int[] {f[0] + PAD, top, f[2] - PAD - 6, f[3] - PAD};
	}

	private List<Row> rows() {
		return layout(content()[1] - (int) Math.round(scroll));
	}

	private boolean matches(Setting<?> setting) {
		if (query.isBlank()) {
			return true;
		}
		String q = query.trim().toLowerCase(Locale.ROOT);
		if (SettingText.label(setting).toLowerCase(Locale.ROOT).contains(q)) {
			return true;
		}
		String desc = SettingText.description(setting);
		return desc != null && !(setting instanceof ColorSetting) && desc.toLowerCase(Locale.ROOT).contains(q);
	}

	/**
	 * Zeilen ab {@code top}: Überschrift „Darstellung“ vor den Darstellungs-Einstellungen (nur wenn davor
	 * schon etwas steht), Überschrift je Abschnitt; Einstellungen in zugeklappten Abschnitten verschwinden
	 * (beim Klappen schrumpfen sie weich). Bei einer Suche bleibt alles offen.
	 */
	private List<Row> layout(int top) {
		boolean searching = !query.isBlank();
		List<Setting<?>> shown = new ArrayList<>();
		for (Setting<?> setting : module.settings()) {
			if (!setting.isHidden() && matches(setting)) {
				shown.add(setting);
			}
		}
		List<Row> rows = new ArrayList<>();
		float y = top;
		boolean inAppearance = false;
		boolean any = false;
		String group = null;
		for (int i = 0; i < shown.size(); i++) {
			Setting<?> setting = shown.get(i);
			if (setting.isAppearance() && !inAppearance && any) {
				inAppearance = true;
				rows.add(new Row(null, I18n.get("salami.mods.appearance"), APPEARANCE, Math.round(y), ROW, countFrom(shown, i, null)));
				y += ROW;
			}
			float outer = inAppearance && !searching ? openness(APPEARANCE) : 1F;
			if (setting.group() != null && !setting.group().equals(group)) {
				int h = Math.round(ROW * outer);
				if (h > 0) {
					rows.add(new Row(null, SettingText.group(module, setting.group()), setting.group(), Math.round(y), h,
						countFrom(shown, i, setting.group())));
				}
				y += ROW * outer;
			}
			group = setting.group();
			any = true;
			float inner = group != null && !searching ? openness(group) : 1F;
			int h = Math.round(ROW * outer * inner);
			if (h > 0) {
				rows.add(new Row(setting, null, group, Math.round(y), h, 0));
			}
			y += ROW * outer * inner;
		}
		List<Module> others = searching ? List.of() : otherModules();
		if (!others.isEmpty()) {
			y += 4;
			rows.add(new Row(null, I18n.get("salami.settings.more_mods"), MORE, Math.round(y), ROW, others.size()));
			y += ROW;
			for (Module other : others) {
				int h = Math.round(ROW * openness(MORE));
				if (h > 0) {
					rows.add(new Row(null, null, MORE, Math.round(y), h, 0, other));
				}
				y += ROW * openness(MORE);
			}
		}
		return rows;
	}

	/** Mods zum direkten Wechseln (nur aus der Mod-Liste): Favoriten, sonst dieselbe Kategorie. */
	private List<Module> otherModules() {
		if (!(parent instanceof ModsScreen)) {
			return List.of();
		}
		List<Module> favorites = new ArrayList<>();
		List<Module> category = new ArrayList<>();
		for (Module other : modules.all()) {
			if (other == module) {
				continue;
			}
			if (Favorites.contains(other.id())) {
				favorites.add(other);
			}
			if (other.category() == module.category()) {
				category.add(other);
			}
		}
		return favorites.isEmpty() ? category : favorites;
	}

	/** Anzahl Einstellungen eines Abschnitts ab {@code start} (für „(5)“ an zugeklappten Abschnitten). */
	private static int countFrom(List<Setting<?>> shown, int start, String group) {
		int n = 0;
		for (int i = start; i < shown.size(); i++) {
			if (group != null && !group.equals(shown.get(i).group())) {
				break;
			}
			n++;
		}
		return n;
	}

	private void scrollToSetting(Setting<?> setting) {
		int[] c = content();
		for (Row row : rows()) {
			if (row.setting() == setting) {
				if (row.y() + ROW > c[3]) {
					scrollTarget += row.y() + ROW - c[3];
				} else if (row.y() < c[1]) {
					scrollTarget -= c[1] - row.y();
				}
				clampScroll();
			}
		}
	}

	private int contentHeight() {
		List<Row> rows = layout(0);
		return rows.isEmpty() ? 0 : rows.get(rows.size() - 1).y() + rows.get(rows.size() - 1).h();
	}

	private int maxScroll() {
		int[] c = content();
		return Math.max(0, contentHeight() - (c[3] - c[1]));
	}

	private void clampScroll() {
		scrollTarget = Math.max(0, Math.min(scrollTarget, maxScroll()));
	}

	/** Bedienfeld rechts in einer Zeile {x0, y0, x1, y1}. */
	private int[] control(Row row) {
		int[] c = content();
		return new int[] {c[2] - controlWidth(row), row.y() + 3, c[2], row.y() + ROW - 3};
	}

	/** Zurücksetzen-Pfeil vor dem Bedienfeld (nur bei geänderten Einstellungen). */
	private int[] resetIcon(Row row) {
		int[] c = content();
		int x = c[2] - controlWidth(row) - RESET_ICON - 7;
		return new int[] {x - 2, row.y() + 3, x + RESET_ICON + 2, row.y() + ROW - 3};
	}

	/** Zahl eines Reglers (Klick: tippen). */
	private int[] numberValue(Row row, NumberSetting number) {
		int[] r = control(row);
		int w = Math.max(TextFit.lineWidth(font, number.display()), 18);
		return new int[] {r[2] - w - 2, r[1], r[2], r[3]};
	}

	private static boolean inside(int[] r, double x, double y) {
		return x >= r[0] && x < r[2] && y >= r[1] && y < r[3];
	}

	/** Zeilen, die sich mit der Tastatur wählen lassen (ganz sichtbar). */
	private List<Row> focusable() {
		List<Row> out = new ArrayList<>();
		for (Row row : rows()) {
			if (row.full()) {
				out.add(row);
			}
		}
		return out;
	}

	private Row focusedRow() {
		List<Row> list = focusable();
		return focus >= 0 && focus < list.size() ? list.get(focus) : null;
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
	*///?} else
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (minecraft.level != null) {
			return; // kein Schleier und keine Unschärfe: neben der Leiste sieht man das Spiel
		}
		//? if >=26.1 {
		/*super.extractBackground(graphics, mouseX, mouseY, partialTick);
		*///?} else
		super.renderBackground(graphics, mouseX, mouseY, partialTick);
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
		anim.frame();
		TextInput.sync(this, (picker != null && picker.isEditingText()) || typing());
		animateSections();
		clampScroll();
		scroll = anim.smooth(scroll, scrollTarget);
		if (scrollTo != null) {
			scrollToSetting(scrollTo);
			scroll = scrollTarget;
			scrollTo = null;
		}
		openProgress = anim.toward(openProgress, 1F);
		Skin skin = SalamiWindow.skin();
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int mx = (int) (mouseX / uiScale);
		int my = (int) (mouseY / uiScale);
		List<FormattedCharSequence> tooltip = null;

		g.pose().pushMatrix();
		g.pose().scale(uiScale, uiScale);
		// Einblenden: die Leiste gleitet von links herein
		g.pose().translate(Math.round((Anim.easeOut(openProgress) - 1F) * 24F), 0);

		int[] f = frame();
		int[] toggle = toggle();
		boolean overPicker = (picker != null && picker.contains(mx, my)) || (dropdown != null && dropdown.contains(mx, my));
		int hx = overPicker ? -1 : mx;
		// über den Bildschirmrand hinaus, damit nur die rechte Kante zu sehen ist; zweimal, damit HUD und Hotbar nicht durchscheinen
		skin.surface(g, Skin.Surface.WINDOW, f[0] - 32, f[1] - 8, f[2] - f[0] + 32, f[3] - f[1] + 16);
		skin.surface(g, Skin.Surface.WINDOW, f[0] - 32, f[1] - 8, f[2] - f[0] + 32, f[3] - f[1] + 16);
		int[] back = backButton();
		SalamiWindow.drawBack(g, font, back, hx, my);
		String title = I18n.get(module.translationKey());
		if (titleLeft()) {
			SalamiWindow.drawLeftTitle(g, font, back, title, toggle[0] - 6);
		} else {
			int titleW = f[2] - f[0] - 2 * PAD;
			float titleScale = skin.headingWidth(font, title, 1.5F) <= titleW ? 1.5F : 1F;
			skin.heading(g, font, title, f[0] + PAD, f[1] + (titleScale > 1F ? 23 : 26), ink.text(), titleScale);
		}
		boolean on = module.isEnabled();
		int size = skin.toggleSize()[0];
		skin.toggle(g, toggle[2] - size, toggle[1], on, Skin.UiState.of(inside(toggle, hx, my)));
		String state = I18n.get(on ? "salami.on" : "salami.off");
		TextFit.line(g, font, state, toggle[2] - size - 4 - TextFit.lineWidth(font, state), toggle[1] + 1, on ? ink.accent() : ink.dim(), false);

		int dy = f[1] + headerHeight();
		for (String line : description()) {
			TextFit.line(g, font, line, f[0] + PAD, dy, ink.dim(), false);
			if (hx >= f[0] + PAD && hx < f[2] - PAD && my >= dy && my < dy + 10 && descriptionCut()) {
				tooltip = font.split(module.description(), 220);
			}
			dy += 10;
		}

		if (previewHeight() > 0) {
			int[] p = previewBox();
			skin.surface(g, Skin.Surface.CARD, p[0], p[1], p[2] - p[0], p[3] - p[1]);
			g.enableScissor(p[0] + 1, p[1] + 1, p[2] - 1, p[3] - 1);
			module.renderPreview(g, p[0] + 1, p[1] + 1, p[2] - p[0] - 2, p[3] - p[1] - 2);
			g.disableScissor();
			String label = I18n.get("salami.settings.preview");
			skin.tag(g, font, p[2] - skin.tagWidth(font, label) - 3, p[1] + 3, label);
		}

		tooltip = renderToolbar(g, skin, ink, hx, my, tooltip);

		int[] c = content();
		Row focused = focusVisible ? focusedRow() : null;
		List<Row> rows = rows();
		g.enableScissor(c[0] - 4, c[1], c[2] + 4, c[3]);
		for (Row row : rows) {
			if (row.y() + row.h() < c[1] || row.y() > c[3]) {
				continue;
			}
			boolean clip = !row.full();
			if (clip) {
				g.enableScissor(c[0] - 4, row.y(), c[2] + 4, row.y() + row.h());
			}
			boolean hovered = !overPicker && scrollGrab < 0 && mx >= c[0] - 4 && mx < c[2] + 4 && my >= row.y() && my < row.y() + row.h()
				&& my >= c[1] && my < c[3];
			if (row.other() != null) {
				renderOther(g, skin, ink, row, c, hovered, mx, my);
			} else if (row.isHeader()) {
				renderHeader(g, skin, ink, row, c, hovered);
			} else {
				List<FormattedCharSequence> tip = renderRow(g, skin, ink, row, c, hovered, overPicker ? -1 : mx, my);
				if (tip != null) {
					tooltip = tip;
				}
			}
			if (row.equals(focused)) {
				GuiDraw.roundedOutline(g, c[0] - 4, row.y(), c[2] - c[0] + 8, ROW, 3, ink.accent());
			}
			if (clip) {
				g.disableScissor();
			}
		}
		if (rows.isEmpty()) {
			String empty = I18n.get(query.isBlank() ? "salami.settings.none" : "salami.settings.no_results");
			TextFit.line(g, font, empty, (c[0] + c[2] - TextFit.lineWidth(font, empty)) / 2, c[1] + 12, ink.dim(), false);
		}
		g.disableScissor();
		renderScrollbar(g, skin, c, mx, my);
		if (dropdown != null) {
			g.nextStratum();
			dropdown.render(g, font, skin, mx, my);
			String tip = dropdown.tooltip(mx, my);
			if (tip != null) {
				tooltip = font.split(Component.literal(tip), 200);
			}
		}
		if (picker != null) {
			g.nextStratum(); // eigene Ebene: nichts aus den Zeilen darunter scheint durch
			picker.render(g, font, mx, my);
			String tip = picker.tooltip(font, mx, my);
			if (tip != null) {
				tooltip = font.split(Component.literal(tip), 200);
			}
		}

		g.pose().popMatrix();
		if (tooltip != null) {
			g.setTooltipForNextFrame(tooltip, mouseX, mouseY);
		}
	}

	private List<FormattedCharSequence> renderToolbar(GuiGraphics g, Skin skin, Skin.Ink ink, int mx, int my, List<FormattedCharSequence> tooltip) {
		Skin.Ink inputInk = skin.ink(Skin.Surface.INPUT);
		int[] s = searchBox();
		skin.input(g, s[0], s[1], s[2] - s[0], s[3] - s[1], searchFocused);
		Icons.search(g, s[0] + 3, s[1] + 2, searchFocused || !query.isEmpty() ? inputInk.text() : inputInk.dim());
		int tx = s[0] + 16;
		if (query.isEmpty() && !searchFocused) {
			TextFit.draw(g, font, I18n.get("salami.settings.search"), tx, s[1] + 3, s[2] - tx - 3, inputInk.dim());
		} else {
			String shown = font.plainSubstrByWidth(query, s[2] - tx - 10, true);
			TextFit.line(g, font, shown, tx, s[1] + 3, inputInk.text(), false);
			if (searchFocused && (System.currentTimeMillis() / 500) % 2 == 0) {
				int cx = tx + TextFit.lineWidth(font, shown);
				g.fill(cx, s[1] + 2, cx + 1, s[3] - 2, inputInk.text());
			}
			if (!query.isEmpty()) {
				Icons.cross(g, s[2] - 9, s[1] + 4, inside(clearSearch(), mx, my) ? inputInk.accent() : inputInk.dim());
			}
		}

		int[] r = resetAllButton();
		boolean any = anyChanged();
		boolean confirm = confirming();
		Skin.ButtonKind kind = confirm ? Skin.ButtonKind.DANGER : Skin.ButtonKind.GHOST;
		Skin.UiState state = Skin.UiState.of(inside(r, mx, my), any || confirm);
		String label = confirm ? I18n.get("salami.settings.reset_confirm") : "";
		skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], "", kind, state);
		int color = skin.buttonInk(kind, state);
		int w = RESET_ICON + (confirm ? 4 + TextFit.lineWidth(font, label) : 0);
		int x = (r[0] + r[2] - w) / 2;
		Icons.reset(g, x, r[1] + (r[3] - r[1] - RESET_ICON) / 2, color);
		TextFit.line(g, font, label, x + RESET_ICON + 4, r[1] + (r[3] - r[1] - 8) / 2 + 1, color, false);
		if (inside(r, mx, my)) {
			tooltip = font.split(Component.translatable(any || confirm ? "salami.settings.reset_module.desc" : "salami.settings.reset_module.none"), 200);
		}
		return tooltip;
	}

	private int[] clearSearch() {
		int[] s = searchBox();
		return new int[] {s[2] - 12, s[1], s[2], s[3]};
	}

	private boolean anyChanged() {
		for (Setting<?> setting : module.settings()) {
			if (!setting.isInternal() && setting.isChanged()) {
				return true;
			}
		}
		return false;
	}

	private int changedIn(String section) {
		int n = 0;
		boolean appearance = APPEARANCE.equals(section);
		for (Setting<?> setting : module.settings()) {
			if (!setting.isHidden() && setting.isChanged() && (appearance ? setting.isAppearance() : section.equals(setting.group()))) {
				n++;
			}
		}
		return n;
	}

	/** Schalter eines weiteren Mods. */
	private int[] otherToggle(Row row) {
		int[] c = content();
		int[] size = SalamiWindow.skin().toggleSize();
		int y = row.y() + (ROW - size[1]) / 2;
		return new int[] {c[2] - size[0], y, c[2], y + size[1]};
	}

	private void renderOther(GuiGraphics g, Skin skin, Skin.Ink ink, Row row, int[] c, boolean hovered, int mx, int my) {
		Module other = row.other();
		int[] t = otherToggle(row);
		skin.row(g, c[0] - 4, row.y(), c[2] - c[0] + 8, ROW, false, Skin.UiState.of(hovered));
		int color = other.isEnabled() || hovered ? ink.text() : ink.dim();
		ModIcons.draw(g, other.id(), c[0] + 1, row.y() + 3, 12, color);
		TextFit.draw(g, font, I18n.get(other.translationKey()), c[0] + 18, row.y() + 5, t[0] - c[0] - 24, color);
		skin.toggle(g, t[0], t[1], other.isEnabled(), Skin.UiState.of(hovered && inside(t, mx, my)));
	}

	private void renderHeader(GuiGraphics g, Skin skin, Skin.Ink ink, Row row, int[] c, boolean hovered) {
		boolean searching = !query.isBlank();
		if (hovered && !searching) {
			skin.row(g, c[0] - 4, row.y(), c[2] - c[0] + 8, ROW, false, Skin.UiState.HOVER);
		}
		boolean open = searching || isOpen(row.section());
		int color = ink.text();
		int x = c[0];
		if (!searching) {
			Icons.chevron(g, x, row.y() + (open ? 8 : 7), open, color);
			x += 9;
		}
		String title = row.title();
		skin.heading(g, font, title, x, row.y() + 5, color, 1f);
		x += skin.headingWidth(font, title, 1f) + 5;
		if (!open) {
			String count = "(" + row.count() + ")";
			TextFit.line(g, font, count, x, row.y() + 5, ink.dim(), false);
			x += TextFit.lineWidth(font, count) + 5;
		}
		int changed = changedIn(row.section());
		if (changed > 0) {
			String mark = I18n.get("salami.settings.changed", changed);
			int mw = TextFit.lineWidth(font, mark);
			TextFit.line(g, font, mark, c[2] - mw, row.y() + 5, ink.dim(), false);
			skin.divider(g, x, row.y() + 9, Math.max(0, c[2] - mw - 6 - x), Skin.Surface.WINDOW);
		} else {
			skin.divider(g, x, row.y() + 9, Math.max(0, c[2] - x), Skin.Surface.WINDOW);
		}
	}

	/** Zeichnet eine Einstellung; liefert den Tooltip, wenn die Maus darüber ist. */
	private List<FormattedCharSequence> renderRow(GuiGraphics g, Skin skin, Skin.Ink ink, Row row, int[] c, boolean hovered, int mx, int my) {
		Setting<?> setting = row.setting();
		float hover = anim.toward(hoverProgress.getOrDefault(setting, 0F), hovered ? 1F : 0F);
		hoverProgress.put(setting, hover);
		boolean active = editingText == setting || editingList == setting || listeningKeybind == setting || editingNumber == setting
			|| (picker != null && picker.setting() == setting);
		skin.row(g, c[0] - 4, row.y(), c[2] - c[0] + 8, ROW, active, Skin.UiState.of(hovered));
		boolean changed = setting.isChanged();
		if (changed) {
			// Marke „geändert“ am linken Rand
			g.fill(c[0] - 3, row.y() + 4, c[0] - 1, row.y() + ROW - 4, ink.accent());
		}
		int shift = Math.round(hover * 2F);
		int[] reset = resetIcon(row);
		int labelRight = (changed ? reset[0] : c[2] - controlWidth(row)) - 6;
		TextFit.draw(g, font, SettingText.label(setting), c[0] + 2 + shift, row.y() + 5, labelRight - c[0] - 2 - shift, ink.text());
		boolean overReset = false;
		if (changed && !(setting instanceof ActionSetting)) {
			overReset = inside(reset, mx, my);
			Icons.reset(g, reset[0] + 2, row.y() + (ROW - RESET_ICON) / 2, overReset ? ink.accent() : GuiDraw.fade(ink.dim(), 0.55F + 0.45F * hover));
		}
		renderControl(g, skin, row, mx, my);
		if (!hovered) {
			return null;
		}
		List<FormattedCharSequence> lines = new ArrayList<>();
		if (overReset) {
			String def = SettingText.defaultValue(setting);
			lines.addAll(font.split(def == null ? Component.translatable("salami.settings.reset_one")
				: Component.translatable("salami.settings.reset_to", def), 220));
			return lines;
		}
		String desc = SettingText.description(setting);
		if (desc != null) {
			lines.addAll(font.split(Component.literal(desc), 220));
		} else if (setting instanceof StringListSetting list && !list.editable()) {
			lines.addAll(font.split(Component.translatable("salami.clickgui.edit_in_config"), 220));
		}
		if (changed) {
			String def = SettingText.defaultValue(setting);
			if (def != null) {
				lines.addAll(font.split(Component.translatable("salami.settings.default", def).withStyle(ChatFormatting.GRAY), 220));
			}
		}
		return lines.isEmpty() ? null : lines;
	}

	private void renderScrollbar(GuiGraphics g, Skin skin, int[] c, int mx, int my) {
		int[] bar = scrollbar();
		if (bar == null) {
			return;
		}
		int x = c[2] + 4;
		boolean over = mx >= x - 2 && mx < x + 5 && my >= c[1] && my < c[3];
		skin.scrollbar(g, x, c[1], 3, c[3] - c[1], bar[0], bar[1], scrollGrab >= 0 ? Skin.UiState.PRESSED : Skin.UiState.of(over));
	}

	/** {Griff-Abstand von oben, Griffhöhe} oder {@code null} ohne Bildlauf. */
	private int[] scrollbar() {
		int[] c = content();
		int total = contentHeight();
		int visible = c[3] - c[1];
		if (total <= visible) {
			return null;
		}
		int thumb = Math.max(14, visible * visible / total);
		int thumbY = (int) Math.round((visible - thumb) * (scroll / (total - visible)));
		return new int[] {Math.max(0, Math.min(visible - thumb, thumbY)), thumb};
	}

	private void renderControl(GuiGraphics g, Skin skin, Row row, int mx, int my) {
		Setting<?> setting = row.setting();
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		Skin.Ink inputInk = skin.ink(Skin.Surface.INPUT);
		int[] r = control(row);
		int h = r[3] - r[1];
		int textY = r[1] + (h - 8) / 2; // gleiche Grundlinie wie der Name links
		boolean hovered = inside(new int[] {r[0], row.y(), r[2], row.y() + ROW}, mx, my);
		Skin.UiState state = Skin.UiState.of(hovered);
		if (setting instanceof BoolSetting bool) {
			int[] size = skin.toggleSize();
			skin.toggle(g, r[2] - size[0], r[1] + (h - size[1]) / 2, bool.isOn(), state);
		} else if (setting instanceof NumberSetting number) {
			int[] v = numberValue(row, number);
			if (editingNumber == number) {
				skin.input(g, v[0] - 4, r[1], v[2] - v[0] + 4, h, true);
				String shown = font.plainSubstrByWidth(editBuffer, v[2] - v[0] - 2, true);
				TextFit.line(g, font, shown, v[0] - 1, textY, inputInk.text(), false);
				if ((System.currentTimeMillis() / 500) % 2 == 0) {
					int cx = v[0] - 1 + TextFit.lineWidth(font, shown);
					g.fill(cx, r[1] + 2, cx + 1, r[3] - 2, inputInk.text());
				}
			} else {
				String value = number.display();
				boolean overValue = inside(v, mx, my);
				TextFit.line(g, font, value, r[2] - TextFit.lineWidth(font, value), textY, overValue ? ink.accent() : ink.text(), false);
				if (overValue) {
					g.fill(r[2] - TextFit.lineWidth(font, value), textY + 9, r[2], textY + 10, GuiDraw.fade(ink.accent(), 0.7F));
				}
			}
			int trackRight = v[0] - 6;
			skin.slider(g, r[0], r[1], trackRight - r[0], h, (float) number.fraction(), draggedSlider == number ? Skin.UiState.PRESSED : state);
		} else if (setting instanceof ModeSetting<?> mode) {
			String value = SettingText.modeLabel(mode);
			int w = Math.min(r[2] - r[0], TextFit.lineWidth(font, value) + 28);
			skin.button(g, font, r[2] - w, r[1], w, h, value, Skin.ButtonKind.SECONDARY, state);
			int arrows = skin.buttonInk(Skin.ButtonKind.SECONDARY, state);
			if (usesDropdown(mode)) {
				// Auswahlliste: Pfeil nach unten statt Durchklicken
				Icons.chevron(g, r[2] - 9, r[1] + h / 2 - 1, true, GuiDraw.fade(arrows, hovered ? 0.9F : 0.6F));
			} else {
				Icons.chevronLeft(g, r[2] - w + 3, r[1] + h / 2 - 2, GuiDraw.fade(arrows, hovered ? 0.9F : 0.6F));
				Icons.chevron(g, r[2] - 9, r[1] + h / 2 - 2, false, GuiDraw.fade(arrows, hovered ? 0.9F : 0.6F));
			}
		} else if (setting instanceof DeviceSetting device) {
			String value = GuiDraw.ellipsize(font, SettingText.deviceLabel(device.get()), r[2] - r[0] - 22);
			int w = Math.min(r[2] - r[0], TextFit.lineWidth(font, value) + 28);
			skin.button(g, font, r[2] - w, r[1], w, h, value, Skin.ButtonKind.SECONDARY, state);
			Icons.chevron(g, r[2] - 9, r[1] + h / 2 - 1, true, GuiDraw.fade(skin.buttonInk(Skin.ButtonKind.SECONDARY, state), hovered ? 0.9F : 0.6F));
		} else if (setting instanceof KeybindSetting keybind) {
			boolean listening = listeningKeybind == keybind;
			String value = listening ? I18n.get("salami.settings.press_key") : keybind.shownName();
			int w = Math.min(r[2] - r[0], Math.max(40, TextFit.lineWidth(font, value) + 10));
			skin.input(g, r[2] - w, r[1], w, h, listening);
			TextFit.line(g, font, value, r[2] - w + (w - TextFit.lineWidth(font, value)) / 2, textY, listening ? inputInk.accent() : keybind.isBound() ? inputInk.text() : inputInk.dim(), false);
		} else if (setting instanceof ColorSetting color) {
			String hex = color.isAnimated()
				? I18n.get("salami.colorpicker.effect." + color.effect().name().toLowerCase(Locale.ROOT))
				: ColorSetting.toHex(color.get());
			TextFit.line(g, font, hex, r[2] - 28 - TextFit.lineWidth(font, hex), textY, hovered ? ink.text() : ink.dim(), false);
			int sx = r[2] - 24;
			if (color.isAnimated()) {
				// Effekt als laufender Streifen
				for (int i = 0; i < 24; i++) {
					g.fill(sx + i, r[1], sx + i + 1, r[3], color.argbAt(i / 48F) | 0xFF000000);
				}
			} else {
				if ((color.get() >>> 24) < 0xFF) {
					g.fill(sx, r[1], r[2], r[3], 0xFFCCCCCC);
					for (int i = 0; i < 24; i += 4) {
						g.fill(sx + i, r[1] + ((i / 4) % 2) * (h / 2), sx + i + 2, r[1] + ((i / 4) % 2) * (h / 2) + h / 2, 0xFF888888);
					}
				}
				g.fill(sx, r[1], r[2], r[3], color.get());
			}
			boolean open = picker != null && picker.setting() == color;
			GuiDraw.outline(g, sx, r[1], 24, h, open ? ink.accent() : hovered ? ink.text() : ink.line());
		} else if (setting instanceof StringListSetting list && list.editable()) {
			boolean editing = editingList == list;
			skin.input(g, r[0], r[1], r[2] - r[0], h, editing);
			String value = editing ? editBuffer : list.joined();
			String shown = font.plainSubstrByWidth(value, r[2] - r[0] - 8, editing);
			TextFit.line(g, font, value.isEmpty() && !editing ? I18n.get("salami.setting.list_empty") : shown, r[0] + 3, textY,
				value.isEmpty() && !editing ? inputInk.dim() : inputInk.text(), false);
			if (editing && (System.currentTimeMillis() / 500) % 2 == 0) {
				int cx = r[0] + 3 + TextFit.lineWidth(font, shown);
				g.fill(cx, r[1] + 2, cx + 1, r[3] - 2, inputInk.text());
			}
		} else if (setting instanceof StringListSetting list) {
			String value = I18n.get("salami.clickgui.entries", list.get().size());
			TextFit.line(g, font, value, r[2] - TextFit.lineWidth(font, value), textY, ink.dim(), false);
		} else if (setting instanceof ActionSetting action) {
			skin.button(g, font, r[0], r[1], r[2] - r[0], h, I18n.get(action.buttonKey()), Skin.ButtonKind.SECONDARY, state);
		} else if (setting instanceof TextSetting text) {
			boolean editing = editingText == text;
			skin.input(g, r[0], r[1], r[2] - r[0], h, editing);
			String value = editing ? editBuffer : text.get();
			String shown = font.plainSubstrByWidth(value, r[2] - r[0] - 8, editing);
			TextFit.line(g, font, shown, r[0] + 3, textY, value.isEmpty() && !editing ? inputInk.dim() : inputInk.text(), false);
			if (editing && (System.currentTimeMillis() / 500) % 2 == 0) {
				int cx = r[0] + 3 + TextFit.lineWidth(font, shown);
				g.fill(cx, r[1] + 2, cx + 1, r[3] - 2, inputInk.text());
			}
		} else {
			String value = String.valueOf(setting.get());
			TextFit.line(g, font, value, r[2] - TextFit.lineWidth(font, value), textY, ink.text(), false);
		}
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		double x = event.x() / uiScale;
		double y = event.y() / uiScale;
		int button = event.button();
		boolean back = button == InputConstants.MOUSE_BUTTON_RIGHT;
		listeningKeybind = null;
		focusVisible = false;
		commitText();
		if (picker != null) {
			if (picker.mouseClicked(font, x, y, button)) {
				return true;
			}
			picker = null; // Klick daneben schließt den Farbwähler
		}
		if (dropdown != null) {
			boolean inList = dropdown.mouseClicked(x, y);
			dropdown = null; // Klick wählt bzw. Klick daneben schließt
			if (inList) {
				return true;
			}
		}

		if (inside(backButton(), x, y)) {
			onClose();
			return true;
		}
		if (inside(toggle(), x, y)) {
			modules.toggle(module);
			return true;
		}
		if (!query.isEmpty() && inside(clearSearch(), x, y)) {
			search("");
			searchFocused = false;
			return true;
		}
		searchFocused = inside(searchBox(), x, y);
		if (searchFocused) {
			return true;
		}
		if (inside(resetAllButton(), x, y)) {
			pressResetAll();
			return true;
		}
		int[] c = content();
		int[] bar = scrollbar();
		if (bar != null && x >= c[2] + 2 && x < c[2] + 10 && y >= c[1] && y < c[3]) {
			double rel = y - c[1];
			if (rel >= bar[0] && rel < bar[0] + bar[1]) {
				scrollGrab = rel - bar[0];
			} else {
				// Klick in die Spur: dorthin springen und weiterziehen
				scrollGrab = bar[1] / 2.0;
				dragScrollbar(y);
			}
			return true;
		}
		if (x < c[0] - 4 || x >= c[2] + 4 || y < c[1] || y >= c[3]) {
			return super.mouseClicked(event, doubleClick);
		}
		for (Row row : rows()) {
			if (y < row.y() || y >= row.y() + row.h() || !row.full()) {
				continue;
			}
			if (row.isHeader()) {
				if (query.isBlank()) {
					toggleSection(row.section());
				}
				return true;
			}
			Setting<?> setting = row.setting();
			if (setting != null && setting.isChanged() && !(setting instanceof ActionSetting) && inside(resetIcon(row), x, y)) {
				setting.resetAll();
				return true;
			}
			activate(row, x, back);
			return true;
		}
		return true;
	}

	private void pressResetAll() {
		if (confirming()) {
			for (Setting<?> setting : module.settings()) {
				if (!setting.isInternal()) {
					setting.resetAll();
				}
			}
			confirmResetUntil = 0;
		} else if (anyChanged()) {
			confirmResetUntil = System.currentTimeMillis() + 3000;
		}
	}

	/** Klick (bzw. Enter) auf eine Einstellung; {@code x} &lt; 0 = von der Tastatur. */
	private void activate(Row row, double x, boolean back) {
		if (row.other() != null) {
			if (!back && x >= otherToggle(row)[0] - 3) {
				modules.toggle(row.other());
			} else {
				minecraft.setScreen(new ModSettingsScreen(modules, row.other(), parent));
			}
			return;
		}
		Setting<?> setting = row.setting();
		if (setting instanceof BoolSetting bool) {
			bool.toggle();
		} else if (setting instanceof NumberSetting number) {
			if (back) {
				number.reset();
			} else if (x < 0 || inside(numberValue(row, number), x, row.y() + ROW / 2.0)) {
				editingNumber = number;
				editBuffer = number.number();
			} else {
				draggedSlider = number;
				updateSlider(row, x);
			}
		} else if (setting instanceof ModeSetting<?> mode) {
			if (!back && x >= 0 && usesDropdown(mode)) {
				openDropdown(mode);
			} else {
				mode.cycle(back ? -1 : 1);
			}
		} else if (setting instanceof DeviceSetting device) {
			if (back) {
				device.reset();
			} else if (x >= 0) {
				openDropdown(device);
			} else {
				device.cycle(1);
			}
		} else if (setting instanceof KeybindSetting keybind) {
			if (back) {
				keybind.set(KeybindSetting.NONE);
			} else {
				listeningKeybind = keybind;
			}
		} else if (setting instanceof ColorSetting color) {
			if (back) {
				color.resetAll();
			} else {
				openColorPicker(color);
			}
		} else if (setting instanceof ActionSetting action) {
			action.run();
		} else if (setting instanceof TextSetting text) {
			if (back) {
				text.reset();
			} else {
				editingText = text;
				editBuffer = text.get();
			}
		} else if (setting instanceof StringListSetting list && list.editable()) {
			if (back) {
				list.reset();
			} else {
				editList(list);
			}
		}
	}

	private void updateSlider(Row row, double mouseX) {
		int[] r = control(row);
		int trackRight = numberValue(row, draggedSlider)[0] - 6;
		draggedSlider.setFraction((mouseX - r[0]) / Math.max(1, trackRight - r[0]));
	}

	private void dragScrollbar(double mouseY) {
		int[] c = content();
		int[] bar = scrollbar();
		if (bar == null) {
			return;
		}
		int visible = c[3] - c[1];
		double fraction = (mouseY - c[1] - scrollGrab) / Math.max(1, visible - bar[1]);
		scrollTarget = Math.max(0, Math.min(1, fraction)) * maxScroll();
		scroll = scrollTarget;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		if (picker != null && picker.isDragging()) {
			picker.mouseDragged(event.x() / uiScale, event.y() / uiScale);
			return true;
		}
		if (scrollGrab >= 0) {
			dragScrollbar(event.y() / uiScale);
			return true;
		}
		if (draggedSlider != null) {
			for (Row row : rows()) {
				if (row.setting() == draggedSlider) {
					updateSlider(row, event.x() / uiScale);
					break;
				}
			}
			return true;
		}
		return super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		if (picker != null && picker.isDragging()) {
			picker.mouseReleased();
			return true;
		}
		if (scrollGrab >= 0) {
			scrollGrab = -1;
			return true;
		}
		if (draggedSlider != null) {
			draggedSlider = null;
			float next = SalamiWindow.fitScale(width, height, 300, 200);
			if (next != uiScale) {
				uiScale = next; // z. B. nach dem Ziehen des Größe-Reglers im Modul „Oberfläche“
			}
			return true;
		}
		return super.mouseReleased(event);
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		if (picker != null && picker.charTyped(event.codepointAsString())) {
			return true;
		}
		if (searchFocused) {
			if (event.isAllowedChatCharacter() && query.length() < 40) {
				search(query + event.codepointAsString());
				focus = -1;
			}
			return true;
		}
		if (editing()) {
			String typed = event.codepointAsString();
			boolean allowed = editingNumber != null ? typed.matches("[0-9.,\\-]") : event.isAllowedChatCharacter();
			if (allowed && editBuffer.length() < editMaxLength()) {
				editBuffer += typed;
			}
			return true;
		}
		return super.charTyped(event);
	}

	@Override
	public void removed() {
		commitText();
		super.removed();
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		if (dropdown != null) {
			if (dropdown.contains(mouseX / uiScale, mouseY / uiScale)) {
				dropdown.mouseScrolled(scrollY);
				return true;
			}
			dropdown = null;
		}
		picker = null; // Farbwähler hängt an seiner Zeile
		scrollTarget -= scrollY * ROW * 2;
		clampScroll();
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		// Menü-Taste schließt alles – nicht, während eine Taste belegt oder Text getippt wird
		boolean typingNow = listeningKeybind != null || typing() || (picker != null && picker.isEditingText());
		if (SalamiMenuScreen.closeOnMenuKey(minecraft, event, typingNow)) {
			return true;
		}
		int key = event.key();
		if (dropdown != null) {
			switch (key) {
				case InputConstants.KEY_ESCAPE, InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER, InputConstants.KEY_SPACE -> dropdown = null;
				case InputConstants.KEY_UP, InputConstants.KEY_LEFT -> dropdown.step(-1);
				case InputConstants.KEY_DOWN, InputConstants.KEY_RIGHT -> dropdown.step(1);
				default -> {
					return super.keyPressed(event);
				}
			}
			return true;
		}
		if (picker != null) {
			capturedLastKey = picker.isEditingText();
			if (picker.keyPressed(key)) {
				return true;
			}
			if (key == InputConstants.KEY_ESCAPE) {
				picker = null;
				return true;
			}
		}
		if (searchFocused) {
			capturedLastKey = true;
			switch (key) {
				case InputConstants.KEY_ESCAPE -> {
					if (query.isEmpty()) {
						searchFocused = false;
					} else {
						search("");
					}
				}
				case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER, InputConstants.KEY_DOWN, InputConstants.KEY_TAB -> {
					searchFocused = false;
					focus = 0;
					focusVisible = true;
				}
				case InputConstants.KEY_BACKSPACE -> {
					if (!query.isEmpty()) {
						search(query.substring(0, query.length() - 1));
					}
				}
				default -> {
				}
			}
			return true;
		}
		if (editing()) {
			capturedLastKey = true;
			switch (key) {
				case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> commitText();
				case InputConstants.KEY_ESCAPE -> cancelText();
				case InputConstants.KEY_BACKSPACE -> {
					if (!editBuffer.isEmpty()) {
						editBuffer = editBuffer.substring(0, editBuffer.length() - 1);
					}
				}
				default -> {
				}
			}
			return true;
		}
		capturedLastKey = listeningKeybind != null;
		if (listeningKeybind != null) {
			if (key == InputConstants.KEY_DELETE || key == InputConstants.KEY_BACKSPACE) {
				listeningKeybind.set(KeybindSetting.NONE);
			} else if (key != InputConstants.KEY_ESCAPE) {
				listeningKeybind.set(key);
			}
			listeningKeybind = null;
			return true;
		}
		if (event.hasControlDown() && key == InputConstants.KEY_F) {
			searchFocused = true;
			return true;
		}
		if (navigate(event)) {
			return true;
		}
		return super.keyPressed(event);
	}

	/** Tastatur: ↑/↓/Tab wählen, Enter/Leertaste ändern, ←/→ einstellen, Entf zurücksetzen. */
	private boolean navigate(KeyEvent event) {
		int key = event.key();
		List<Row> list = focusable();
		if (list.isEmpty()) {
			return false;
		}
		int step = key == InputConstants.KEY_DOWN || (key == InputConstants.KEY_TAB && !event.hasShiftDown()) ? 1
			: key == InputConstants.KEY_UP || key == InputConstants.KEY_TAB ? -1 : 0;
		if (step != 0) {
			focus = !focusVisible || focus < 0 ? (step > 0 ? 0 : list.size() - 1) : Math.floorMod(focus + step, list.size());
			focusVisible = true;
			Row row = list.get(focus);
			int[] c = content();
			if (row.y() < c[1]) {
				scrollTarget -= c[1] - row.y();
			} else if (row.y() + ROW > c[3]) {
				scrollTarget += row.y() + ROW - c[3];
			}
			clampScroll();
			return true;
		}
		Row row = focusVisible ? focusedRow() : null;
		if (row == null) {
			return false;
		}
		switch (key) {
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER, InputConstants.KEY_SPACE -> {
				if (row.isHeader()) {
					toggleSection(row.section());
				} else {
					activate(row, -1, false);
				}
				return true;
			}
			case InputConstants.KEY_LEFT, InputConstants.KEY_RIGHT -> {
				int dir = key == InputConstants.KEY_RIGHT ? 1 : -1;
				if (row.isHeader()) {
					setSectionOpen(row.section(), dir > 0);
				} else if (row.setting() instanceof NumberSetting number) {
					number.set(number.get() + dir * number.step() * (event.hasShiftDown() ? 10 : 1));
				} else if (row.setting() instanceof ModeSetting<?> mode) {
					mode.cycle(dir);
				} else if (row.setting() instanceof DeviceSetting device) {
					device.cycle(dir);
				} else if (row.setting() instanceof BoolSetting bool) {
					bool.set(dir > 0);
				}
				return true;
			}
			case InputConstants.KEY_DELETE, InputConstants.KEY_BACKSPACE -> {
				if (row.setting() != null) {
					row.setting().resetAll();
				}
				return true;
			}
			default -> {
				return false;
			}
		}
	}
}
