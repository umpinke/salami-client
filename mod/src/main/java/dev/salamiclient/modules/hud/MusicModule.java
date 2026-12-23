package dev.salamiclient.modules.hud;

import dev.salamiclient.gui.MusicScreen;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.HudModule;
import dev.salamiclient.music.Music;
import dev.salamiclient.music.NowPlaying;
import dev.salamiclient.music.SystemMedia;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.ActionSetting;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import dev.salamiclient.setting.Setting;
import dev.salamiclient.util.KeyTrigger;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Musik: zeigt, was gerade läuft (Titel, Interpret, Fortschritt), mit Knöpfen Zurück, Pause/Weiter und Nächster.
 * Die Knöpfe lassen sich bei offenem Chat anklicken; dazu gibt es frei belegbare Tasten. Woher die Musik kommt,
 * steht in {@link Music}: die Medien-App des Spielers, die Vorschau einer importierten Playlist oder eigene
 * Dateien. Der Player ({@link MusicScreen}) geht über „Player öffnen“ oder die Menü-Taste auf.
 */
public final class MusicModule extends HudModule {
	/** Reiter des Players. */
	public enum Tab {
		SYSTEM, PLAYLISTS, FILES
	}

	private static final int WIDTH = 150;
	private static final int BUTTON_W = 16;
	private static final int BUTTON_H = 11;

	private static MusicModule instance;

	private final ActionSetting open = add(new ActionSetting("open", this::openScreen));
	private final NumberSetting volume = add(new NumberSetting("volume", 60, 0, 100, 5).unit("%"));
	private final BoolSetting showProgress = add(new BoolSetting("show_progress", true));
	private final BoolSetting showButtons = add(new BoolSetting("show_buttons", true));
	private final BoolSetting hideWhenSilent = add(new BoolSetting("hide_when_silent", false));
	private final KeybindSetting playKey = add(new KeybindSetting("play_key", KeybindSetting.NONE));
	private final KeybindSetting nextKey = add(new KeybindSetting("next_key", KeybindSetting.NONE));
	private final KeybindSetting previousKey = add(new KeybindSetting("previous_key", KeybindSetting.NONE));
	private final KeybindSetting menuKey = add(new KeybindSetting("menu_key", KeybindSetting.NONE));
	/** Zuletzt offener Reiter des Players (kein Menüpunkt). */
	private final ModeSetting<Tab> tab = add(new ModeSetting<>("tab", Tab.SYSTEM));

	private final KeyTrigger playTrigger = new KeyTrigger(playKey);
	private final KeyTrigger nextTrigger = new KeyTrigger(nextKey);
	private final KeyTrigger previousTrigger = new KeyTrigger(previousKey);
	private final KeyTrigger menuTrigger = new KeyTrigger(menuKey);

	private @Nullable NowPlaying now;
	private String line1 = "";
	private String line2 = "";
	private String shownFor1 = "";
	private String shownFor2 = "";

	public MusicModule() {
		super("music", Category.HUD, false, 0.005, 0.42);
		instance = this;
		tab.hide();
		for (Setting<?> setting : List.of(playKey, nextKey, previousKey, menuKey)) {
			setting.group("music_keys");
		}
		volume.onChange(value -> applyVolume());
	}

	public static @Nullable MusicModule instance() {
		return instance;
	}

	private void applyVolume() {
		Music music = Music.get();
		if (music != null) {
			music.player().setVolume(volume.floatValue() / 100f);
		}
	}

	@Override
	public void afterLoad() {
		applyVolume();
	}

	public NumberSetting volumeSetting() {
		return volume;
	}

	public ModeSetting<Tab> tabSetting() {
		return tab;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	@Override
	public void openScreen() {
		mc().setScreen(new MusicScreen(mc().screen));
	}

	// ------------------------------------------------------------------ Tick

	@Override
	public void onTick() {
		// jede Flanke abfragen, sonst stimmt sie beim nächsten Mal nicht
		boolean play = playTrigger.pressed();
		boolean next = nextTrigger.pressed();
		boolean previous = previousTrigger.pressed();
		boolean menu = menuTrigger.pressed();
		Music music = Music.get();
		if (play) {
			music.toggle();
		} else if (next) {
			music.next();
		} else if (previous) {
			music.previous();
		} else if (menu) {
			openScreen();
		}
		now = music.now();
		String title;
		String detail;
		if (now != null) {
			title = now.title().isEmpty() ? I18n.get("salami.music.unknown_title") : now.title();
			detail = now.artist().isEmpty() ? now.app() : now.app().isEmpty() ? now.artist() : now.artist() + " · " + now.app();
		} else if (music.player().loading()) {
			title = I18n.get("salami.music.loading");
			detail = "";
		} else {
			title = I18n.get("salami.music.nothing");
			detail = I18n.get(emptyHintKey(music.system().support()));
		}
		// nur neu kürzen, wenn sich der Text ändert
		if (!title.equals(shownFor1)) {
			shownFor1 = title;
			line1 = GuiDraw.ellipsize(mc().font, title, WIDTH);
		}
		if (!detail.equals(shownFor2)) {
			shownFor2 = detail;
			line2 = GuiDraw.ellipsize(mc().font, detail, WIDTH);
		}
	}

	/** Hinweis unter „Keine Musik gefunden“, je nachdem was die Mediensteuerung auf diesem Rechner kann. */
	public static String emptyHintKey(SystemMedia.Support support) {
		return switch (support) {
			case KEYS_ONLY -> "salami.music.hint.keys_only";
			case NONE -> "salami.music.hint.unsupported";
			default -> "salami.music.hint.start";
		};
	}

	// ------------------------------------------------------------------ Aussehen

	@Override
	public boolean hasContent() {
		return !(hideWhenSilent.isOn() && now == null);
	}

	@Override
	public int width() {
		return WIDTH;
	}

	@Override
	public int height() {
		return 20 + (showProgress.isOn() ? 6 : 0) + (showButtons.isOn() ? BUTTON_H + 2 : 0);
	}

	private int buttonsY() {
		return 20 + (showProgress.isOn() ? 6 : 0) + 1;
	}

	/** Linke Kante des Knopfs {@code index} (0 = Zurück, 1 = Pause/Weiter, 2 = Nächster). */
	private static int buttonX(int index) {
		return WIDTH / 2 - BUTTON_W * 3 / 2 - 2 + index * (BUTTON_W + 2);
	}

	@Override
	protected void render(GuiGraphics g, DeltaTracker delta) {
		GuiDraw.text(g, mc().font, line1, 0, 0, textColor(), shadow());
		GuiDraw.text(g, mc().font, line2, 0, 10, dimColor(), shadow());
		NowPlaying state = now;
		if (showProgress.isOn()) {
			float progress = state == null ? -1f : state.progress();
			g.fill(0, 21, WIDTH, 23, GuiDraw.fade(textColor(), 0.25f));
			if (progress >= 0f) {
				g.fill(0, 21, Math.round(WIDTH * progress), 23, accentColor());
			}
		}
		if (showButtons.isOn()) {
			int y = buttonsY();
			int hovered = hoveredButton();
			boolean playing = state != null && state.playing();
			for (int i = 0; i < 3; i++) {
				int x = buttonX(i);
				if (i == hovered) {
					GuiDraw.rounded(g, x, y, BUTTON_W, BUTTON_H, 2, GuiDraw.fade(textColor(), 0.22f));
				}
				int color = i == hovered ? accentColor() : textColor();
				int ix = x + (BUTTON_W - 7) / 2;
				int iy = y + 2;
				switch (i) {
					case 0 -> skip(g, ix, iy, false, color);
					case 1 -> {
						// gehört zum HUD: Pixel-Symbol wie die Pfeile daneben, auch wenn das Menü Linien-Symbole hat
						TextFit.plain = true;
						try {
							if (playing) {
								Icons.pause(g, ix, iy, color);
							} else {
								Icons.play(g, ix + 1, iy, color);
							}
						} finally {
							TextFit.plain = false;
						}
					}
					default -> skip(g, ix, iy, true, color);
				}
			}
			if (state != null && state.positionNow() >= 0) {
				String position = NowPlaying.time(state.positionNow());
				GuiDraw.text(g, mc().font, position, 0, y + 2, dimColor(), shadow());
				if (state.lengthMs() > 0) {
					String length = NowPlaying.time(state.lengthMs());
					GuiDraw.text(g, mc().font, length, WIDTH - mc().font.width(length), y + 2, dimColor(), shadow());
				}
			}
		}
	}

	/** „Nächster“ (Dreieck mit Strich) bzw. gespiegelt „Zurück“, 7 × 7. */
	public static void skip(GuiGraphics g, int x, int y, boolean forward, int color) {
		for (int k = 0; k < 4; k++) {
			int column = forward ? x + k : x + 6 - k;
			g.fill(column, y + k, column + 1, y + 7 - k, color);
		}
		int bar = forward ? x + 5 : x;
		g.fill(bar, y, bar + 2, y + 7, color);
	}

	// ------------------------------------------------------------------ Maus (bei offenem Chat)

	/** Mausposition in GUI-Pixeln. */
	private static double[] mouse() {
		Minecraft mc = Minecraft.getInstance();
		var window = mc.getWindow();
		double x = mc.mouseHandler.getScaledXPos(window);
		double y = mc.mouseHandler.getScaledYPos(window);
		return new double[] {x, y};
	}

	/** Knopf unter der GUI-Position (0..2) oder -1. */
	public int buttonAt(double guiX, double guiY) {
		if (!showButtons.isOn() || !hasContent()) {
			return -1;
		}
		var window = Minecraft.getInstance().getWindow();
		float scale = effectiveScale();
		int padding = (boxWidth() - width()) / 2;
		double x = (guiX - screenX(window.getGuiScaledWidth())) / scale - padding;
		double y = (guiY - screenY(window.getGuiScaledHeight())) / scale - padding;
		if (y < buttonsY() || y >= buttonsY() + BUTTON_H) {
			return -1;
		}
		for (int i = 0; i < 3; i++) {
			if (x >= buttonX(i) && x < buttonX(i) + BUTTON_W) {
				return i;
			}
		}
		return -1;
	}

	private int hoveredButton() {
		if (!(mc().screen instanceof ChatScreen)) {
			return -1;
		}
		double[] mouse = mouse();
		return buttonAt(mouse[0], mouse[1]);
	}

	/** Mittelpunkt eines Knopfs in GUI-Pixeln (für Tests). */
	public double[] buttonCenter(int index) {
		var window = Minecraft.getInstance().getWindow();
		float scale = effectiveScale();
		int padding = (boxWidth() - width()) / 2;
		return new double[] {
			screenX(window.getGuiScaledWidth()) + (padding + buttonX(index) + BUTTON_W / 2.0) * scale,
			screenY(window.getGuiScaledHeight()) + (padding + buttonsY() + BUTTON_H / 2.0) * scale};
	}

	/** Führt den Knopf an der GUI-Position aus; {@code false}, wenn dort keiner ist. */
	public boolean click(double guiX, double guiY) {
		int button = buttonAt(guiX, guiY);
		if (button < 0) {
			return false;
		}
		Music music = Music.get();
		switch (button) {
			case 0 -> music.previous();
			case 1 -> music.toggle();
			default -> music.next();
		}
		return true;
	}

	/**
	 * Linksklick bei offenem Chat (aus {@code MouseHandlerMixin}): trifft er einen Knopf des Musik-Elements, wird
	 * er dort verbraucht.
	 */
	public static boolean clickHud() {
		MusicModule module = instance;
		Minecraft mc = Minecraft.getInstance();
		if (module == null || !module.isEnabled() || mc.player == null || !(mc.screen instanceof ChatScreen)) {
			return false;
		}
		if (module.hidesInChat()) {
			return false; // bei offenem Chat nicht gezeichnet: unsichtbare Knöpfe schlucken keine Klicks
		}
		double[] mouse = mouse();
		return module.click(mouse[0], mouse[1]);
	}
}
