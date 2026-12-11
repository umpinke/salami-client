package dev.salamiclient.module;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.Setting;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Basisklasse aller Salami-Module.
 *
 * <p>Ein Modul wird ausschließlich über den {@link ModuleManager} an- und
 * ausgeschaltet. Nur aktive Module bekommen
 * {@link #onTick()} und {@link #onHud} – deaktivierte Module kosten keine Leistung.
 */
public abstract class Module {
	private final String id;
	private final Category category;
	private final boolean enabledByDefault;
	private final List<Setting<?>> settings = new ArrayList<>();
	private List<Setting<?>> ordered;
	private boolean enabled;
	private Runnable changeHook = () -> {};

	/** Jedes Modul kann per eigener Taste umgeschaltet werden. */
	public final KeybindSetting keybind;

	protected Module(String id, Category category) {
		this(id, category, false);
	}

	protected Module(String id, Category category, boolean enabledByDefault) {
		this.id = id;
		this.category = category;
		this.enabledByDefault = enabledByDefault;
		this.keybind = add(new KeybindSetting("keybind", KeybindSetting.NONE));
	}

	/** Registriert eine Einstellung (Reihenfolge = Anzeige in der ClickGUI). */
	protected final <S extends Setting<?>> S add(S setting) {
		settings.add(setting);
		ordered = null;
		setting.bind(translationKey(), () -> changeHook.run());
		return setting;
	}

	protected static Minecraft mc() {
		return Minecraft.getInstance();
	}

	/** Schaltet das Modul regulär über den ModuleManager aus (z. B. wenn ein Makro fertig ist). */
	protected final void disable() {
		SalamiClient.get().modules().setEnabled(this, false);
	}

	// --- Lebenszyklus (von Unterklassen überschreibbar) ---

	protected void onEnable() {}

	protected void onDisable() {}

	/** Pro Client-Tick, nur wenn aktiv und eine Welt geladen ist. */
	public void onTick() {}

	/** HUD-Zeichnen, nur wenn aktiv. */
	public void onHud(GuiGraphics graphics, DeltaTracker delta) {}

	/**
	 * Läuft, nachdem die Einstellungen aus einer Config oder einem Profil gelesen wurden: hier übersetzt ein
	 * Modul alte Einstellungen in neue (die alten IDs bleiben in der Datei gültig).
	 */
	public void afterLoad() {}

	/** Zeigt das Einstellungsfenster oben eine Vorschau ({@link #renderPreview})? */
	public boolean hasPreview() {
		return false;
	}

	/** Vorschau im Einstellungsfenster: in den Kasten {@code x, y, width, height} zeichnen. */
	public void renderPreview(GuiGraphics graphics, int x, int y, int width, int height) {}

	// --- Zustand ---

	public final boolean isEnabled() {
		return enabled;
	}

	/** Nur für den ModuleManager – Module selbst nutzen {@code ModuleManager#setEnabled}. */
	final void applyEnabled(boolean value) {
		if (enabled == value) {
			return;
		}
		enabled = value;
		if (value) {
			onEnable();
		} else {
			onDisable();
		}
	}

	/**
	 * Modul mit eigenem Menü (z. B. Freunde-Chat): die ClickGUI zeigt neben dem Namen einen
	 * Knopf, der {@link #openScreen()} aufruft.
	 */
	public boolean hasScreen() {
		return false;
	}

	/** Öffnet das eigene Menü (nur bei {@link #hasScreen()}). */
	public void openScreen() {}

	final void bindChangeHook(Runnable hook) {
		this.changeHook = hook;
	}

	public final String id() {
		return id;
	}

	public final Category category() {
		return category;
	}

	public final boolean enabledByDefault() {
		return enabledByDefault;
	}

	/** Einstellungen in Anzeige-Reihenfolge: erst die des Moduls, dann die Darstellung. */
	public final List<Setting<?>> settings() {
		if (ordered == null) {
			List<Setting<?>> list = new ArrayList<>(settings.size());
			settings.stream().filter(s -> !s.isAppearance()).forEach(list::add);
			settings.stream().filter(Setting::isAppearance).forEach(list::add);
			ordered = Collections.unmodifiableList(list);
		}
		return ordered;
	}

	public final String translationKey() {
		return "salami.module." + id;
	}

	public final String descriptionKey() {
		return translationKey() + ".desc";
	}

	/**
	 * Beschreibung für Tooltips und das Mods-Menü oder {@code null}. Module, deren Text eine Taste nennt,
	 * überschreiben das und setzen die tatsächlich belegte Taste ein.
	 */
	public Component description() {
		return Language.getInstance().has(descriptionKey()) ? Component.translatable(descriptionKey()) : null;
	}

	/** Beschreibung mit Argumenten (z. B. dem Namen einer Taste) oder {@code null}. */
	protected final Component description(Object... args) {
		return Language.getInstance().has(descriptionKey()) ? Component.translatable(descriptionKey(), args) : null;
	}
}
