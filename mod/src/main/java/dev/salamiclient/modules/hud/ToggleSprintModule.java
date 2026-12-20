package dev.salamiclient.modules.hud;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.HudModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ModeSetting;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;

/**
 * Toggle Sprint: Sprint-Taste einmal drücken statt halten (Vanilla-Umschalten) oder
 * immer sprinten, sobald du vorwärts läufst. Zeigt optional den Zustand an.
 */
public final class ToggleSprintModule extends HudModule {
	public enum Mode {
		TOGGLE,
		ALWAYS
	}

	private final ModeSetting<Mode> mode = add(new ModeSetting<>("mode", Mode.TOGGLE));
	private final BoolSetting showText = add(new BoolSetting("show_text", true));

	/**
	 * Vanilla-Option „Sprinten: Umschalten“, wie sie vor dem Modul stand. Gespeichert und nicht nur im
	 * Speicher gemerkt: Minecraft schreibt den vom Modul gesetzten Wert in die options.txt, nach einem
	 * Neustart hielte das Modul ihn sonst für deinen eigenen.
	 */
	private final BoolSetting optionSaved = add(new BoolSetting("vanilla_option_saved", false));
	private final BoolSetting optionBefore = add(new BoolSetting("vanilla_option_before", false));
	private boolean forcedDown;

	public ToggleSprintModule() {
		super("toggle_sprint", Category.MISC, false, 0.005, 0.95);
		optionSaved.hide();
		optionBefore.hide();
	}

	@Override
	public void onTick() {
		var options = mc().options;
		if (mode.get() == Mode.TOGGLE) {
			releaseForced();
			forceOption(true);
		} else {
			// Mit „Umschalten“ würde jedes setDown(true) die Taste kippen statt halten: der Sprint flackerte
			forceOption(false);
			boolean moving = options.keyUp.isDown() && !options.keyShift.isDown();
			if (moving) {
				options.keySprint.setDown(true);
				forcedDown = true;
			} else {
				releaseForced();
			}
		}
		updateText();
	}

	@Override
	protected void onDisable() {
		releaseForced();
		restoreOption();
	}

	private void releaseForced() {
		if (forcedDown) {
			mc().options.keySprint.setDown(false);
			forcedDown = false;
		}
	}

	private void forceOption(boolean wanted) {
		var option = mc().options.toggleSprint();
		if (!optionSaved.isOn()) {
			optionBefore.set(option.get());
			optionSaved.set(true);
		}
		if (option.get() != wanted) {
			option.set(wanted);
			if (!wanted) {
				// eine umgeschaltete Taste bliebe sonst „gedrückt“, bis man sie einmal antippt
				mc().options.keySprint.setDown(false);
			}
		}
	}

	private void restoreOption() {
		if (optionSaved.isOn()) {
			var option = mc().options.toggleSprint();
			boolean before = optionBefore.isOn();
			if (option.get() != before) {
				option.set(before);
				if (!before) {
					mc().options.keySprint.setDown(false);
				}
			}
			optionSaved.set(false);
		}
	}

	/** Anzeigetext, einmal pro Tick berechnet (siehe {@link #updateText()}). */
	private String text = "";
	private int width = 40;

	private void updateText() {
		var player = mc().player;
		if (player == null || !player.isSprinting()) {
			text = "";
		} else {
			String key = mode.get() == Mode.ALWAYS || mc().options.keySprint.isDown()
				? "salami.module.toggle_sprint.label.toggled"
				: "salami.module.toggle_sprint.label.held";
			text = I18n.get(key);
		}
		width = Math.max(10, mc().font.width(text) - 1);
	}

	@Override
	public boolean hasContent() {
		return showText.isOn() && !text.isEmpty();
	}

	@Override
	public int width() {
		return width;
	}

	@Override
	public int height() {
		return 8;
	}

	@Override
	protected void render(GuiGraphics graphics, DeltaTracker delta) {
		GuiDraw.text(graphics, mc().font, text, 0, 0, textColor(), shadow());
	}
}
