package dev.salamiclient.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.misc.AutoTextModule;
import dev.salamiclient.setting.Setting;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Set;

/**
 * Speichert Modulzustände, Einstellungen und GUI-Zustand als JSON unter
 * {@code .minecraft/config/salami/config.json}.
 *
 * <p>Änderungen markieren die Config nur als "dirty"; gespeichert wird gebündelt
 * frühestens {@link #SAVE_DELAY_MS} nach der letzten Änderung (und beim Beenden),
 * damit z. B. Slider-Ziehen nicht hunderte Schreibvorgänge auslöst.
 *
 * <p>Über das Configs-Menü lässt sich die Config als Datei exportieren, wieder
 * importieren oder auf Standard zurücksetzen.
 */
public final class ConfigManager {
	private static final int VERSION = 1;
	private static final long SAVE_DELAY_MS = 1500;
	/** Größere Dateien sind kaputt oder manipuliert – sie werden gar nicht erst gelesen. */
	private static final long MAX_FILE_BYTES = 1024 * 1024;
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
	/**
	 * Module, die ein Import nie übernimmt: AutoText sendet Chat-Nachrichten und Befehle im Namen des Spielers,
	 * eine fremde Config könnte damit z. B. eine Lauftaste mit „/pay …“ belegen. Sie behalten beim Import ihre
	 * bisherigen Einstellungen und ihren Zustand.
	 */
	private static final Set<String> NOT_IMPORTED = Set.of(AutoTextModule.ID);

	private final Path file;
	private final ModuleManager modules;
	/** Frei verwendbarer Bereich für GUI-Zustand (Panel-Positionen …). */
	private JsonObject gui = new JsonObject();
	private long dirtySince = -1;
	/** Läuft nach jedem erfolgreichen Speichern (Abgleich mit dem Einstellungs-Profil, siehe SettingsProfiles). */
	private Runnable afterSave = () -> {};

	public ConfigManager(Path directory, ModuleManager modules) {
		this.file = directory.resolve("config.json");
		this.modules = modules;
	}

	public void load() {
		JsonObject root = readRoot();
		applyModules(root, Set.of());
		JsonObject savedGui = object(root, "gui", "gui");
		if (savedGui != null) {
			gui = savedGui;
		}
		dirtySince = -1;
		SalamiClient.LOG.info("Config loaded ({} modules)", modules.all().size());
	}

	/**
	 * Übernimmt Modulzustände und Einstellungen aus {@code root}; was dort fehlt, bleibt unverändert.
	 * Module in {@code skip} bleiben ganz, wie sie sind.
	 */
	private void applyModules(JsonObject root, Set<String> skip) {
		// Typen prüfen statt blind getAsJsonObject()/getAsBoolean(): ein falscher Typ wird
		// übersprungen (Standardwert), statt den Start abstürzen zu lassen.
		JsonObject moduleStates = object(root, "modules", "modules");
		for (Module module : modules.all()) {
			if (skip.contains(module.id())) {
				continue;
			}
			JsonObject state = object(moduleStates, module.id(), "modules." + module.id());
			JsonObject settings = object(state, "settings", module.id() + ".settings");
			if (settings != null) {
				for (Setting<?> setting : module.settings()) {
					try {
						setting.fromJson(settings.get(setting.id()));
					} catch (Exception e) {
						SalamiClient.LOG.warn("Ignoring invalid value for {}.{}", module.id(), setting.id());
					}
				}
				try {
					module.afterLoad();
				} catch (Exception e) {
					SalamiClient.LOG.warn("Could not migrate old settings of {}", module.id(), e);
				}
			}
			JsonElement enabledJson = state != null ? state.get("enabled") : null;
			boolean enabled = module.enabledByDefault();
			if (enabledJson != null && enabledJson.isJsonPrimitive() && enabledJson.getAsJsonPrimitive().isBoolean()) {
				enabled = enabledJson.getAsBoolean();
			} else if (enabledJson != null) {
				SalamiClient.LOG.warn("Ignoring invalid value for {}.enabled", module.id());
			}
			modules.restoreState(module, enabled);
		}
	}

	/** Alle Module auf Standard: Einstellungen (inklusive Tasten) und an/aus. Speichern übernimmt der Aufrufer. */
	public void resetToDefaults() {
		for (Module module : modules.all()) {
			module.settings().forEach(Setting::resetAll);
			modules.restoreState(module, module.enabledByDefault());
		}
	}

	/** Schreibt die aktuelle Config als Kopie nach {@code target}. */
	public void exportTo(Path target) throws IOException {
		Files.writeString(target, GSON.toJson(toJson()), StandardCharsets.UTF_8);
	}

	/** Nach jedem Speichern zusätzlich ausführen (ersetzt den bisherigen Rückruf). */
	public void setAfterSave(Runnable afterSave) {
		this.afterSave = afterSave == null ? () -> {} : afterSave;
	}

	/** Modulzustände und Einstellungen als JSON ({@code {id: {enabled, settings}}}) – für Einstellungs-Profile. */
	public JsonObject modulesJson() {
		return toJson().getAsJsonObject("modules");
	}

	/**
	 * Übernimmt Modulzustände aus einem Einstellungs-Profil wie {@link #importFrom}: erst Standard, dann die Werte;
	 * AutoText bleibt. Module und Einstellungen, die diese Version nicht kennt, werden übergangen.
	 */
	public void applyModulesJson(JsonObject moduleStates) {
		for (Module module : modules.all()) {
			if (!NOT_IMPORTED.contains(module.id())) {
				module.settings().forEach(Setting::resetAll);
			}
		}
		JsonObject root = new JsonObject();
		root.add("modules", moduleStates);
		applyModules(root, NOT_IMPORTED);
	}

	/**
	 * Übernimmt eine exportierte Config: erst alles auf Standard, dann die Werte aus der
	 * Datei. Die Panel-Positionen der ClickGUI bleiben, ebenso AutoText ({@link #NOT_IMPORTED}):
	 * dessen Einträge aus der Datei werden verworfen. Speichern übernimmt der Aufrufer.
	 *
	 * @throws IOException wenn die Datei unlesbar, zu groß oder keine Salami-Config ist
	 *                     (dann bleibt die aktuelle Config unverändert)
	 */
	public void importFrom(Path source) throws IOException {
		if (Files.size(source) > MAX_FILE_BYTES) {
			throw new IOException("File is larger than " + MAX_FILE_BYTES + " bytes");
		}
		JsonElement parsed;
		try {
			parsed = JsonParser.parseString(Files.readString(source, StandardCharsets.UTF_8));
		} catch (JsonParseException e) {
			throw new IOException("Not valid JSON", e);
		}
		if (!parsed.isJsonObject() || !(parsed.getAsJsonObject().get("modules") instanceof JsonObject moduleStates)) {
			throw new IOException("Not a Salami config");
		}
		for (String id : NOT_IMPORTED) {
			if (moduleStates.has(id)) {
				SalamiClient.LOG.warn("Config import: ignoring the settings of module '{}' from the file (it sends chat messages and commands) – your own settings stay", id);
			}
		}
		for (Module module : modules.all()) {
			if (!NOT_IMPORTED.contains(module.id())) {
				module.settings().forEach(Setting::resetAll);
			}
		}
		applyModules(parsed.getAsJsonObject(), NOT_IMPORTED);
		// Nur der Dateiname: der volle Pfad enthält meist den Benutzernamen des Rechners
		SalamiClient.LOG.info("Config imported from {}", source.getFileName());
	}

	/**
	 * Liest die Config-Datei; {@code null} = keine Datei oder unbrauchbar. Unbrauchbare
	 * Dateien (zu groß, kein gültiges JSON-Objekt) werden vor dem nächsten Speichern als
	 * Backup beiseitegelegt, es gelten die Standardwerte.
	 */
	private JsonObject readRoot() {
		if (!Files.exists(file)) {
			return null;
		}
		try {
			long size = Files.size(file);
			if (size > MAX_FILE_BYTES) {
				SalamiClient.LOG.warn("Config {} is too large ({} bytes, max {}) – using defaults (backup kept)", shown(file), size, MAX_FILE_BYTES);
				backupBrokenFile();
				return null;
			}
			JsonElement parsed = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
			if (parsed.isJsonObject()) {
				return parsed.getAsJsonObject();
			}
			SalamiClient.LOG.error("Config {} is not a JSON object – using defaults (backup kept)", shown(file));
		} catch (Exception e) {
			SalamiClient.LOG.error("Config {} is unreadable – using defaults (backup kept)", shown(file), e);
		}
		backupBrokenFile();
		return null;
	}

	/** Pfad fürs Log ohne Benutzerordner ({@code ~\…}) – der enthält den Benutzernamen des Rechners. */
	private static String shown(Path path) {
		String text = path.toAbsolutePath().normalize().toString();
		String home = System.getProperty("user.home");
		if (home != null && !home.isEmpty() && text.regionMatches(true, 0, home, 0, home.length())) {
			return "~" + text.substring(home.length());
		}
		return text;
	}

	/** {@code parent.key} als Objekt; fehlt es oder hat es einen anderen Typ: {@code null}. */
	private static JsonObject object(JsonObject parent, String key, String path) {
		JsonElement value = parent != null ? parent.get(key) : null;
		if (value == null || value.isJsonNull()) {
			return null;
		}
		if (!value.isJsonObject()) {
			SalamiClient.LOG.warn("Ignoring invalid config entry {} (expected an object)", path);
			return null;
		}
		return value.getAsJsonObject();
	}

	public void markDirty() {
		if (dirtySince < 0) {
			dirtySince = System.currentTimeMillis();
		}
	}

	/** Pro Tick aufrufen; speichert verzögert. */
	public void tick() {
		if (dirtySince >= 0 && System.currentTimeMillis() - dirtySince >= SAVE_DELAY_MS) {
			saveNow();
		}
	}

	public JsonObject gui() {
		return gui;
	}

	public void saveNow() {
		JsonObject root = toJson();

		try {
			Files.createDirectories(file.getParent());
			Path tmp = file.resolveSibling("config.json.tmp");
			Files.writeString(tmp, GSON.toJson(root), StandardCharsets.UTF_8);
			try {
				Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
			} catch (AtomicMoveNotSupportedException e) {
				Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
			}
			dirtySince = -1;
		} catch (IOException e) {
			SalamiClient.LOG.error("Could not save config {}", shown(file), e);
			return;
		}
		try {
			afterSave.run();
		} catch (RuntimeException e) {
			SalamiClient.LOG.warn("Settings profile sync failed", e);
		}
	}

	private JsonObject toJson() {
		JsonObject root = new JsonObject();
		root.addProperty("version", VERSION);
		JsonObject moduleStates = new JsonObject();
		for (Module module : modules.all()) {
			JsonObject state = new JsonObject();
			state.addProperty("enabled", module.isEnabled());
			JsonObject settings = new JsonObject();
			for (Setting<?> setting : module.settings()) {
				JsonElement value = setting.toJson();
				settings.add(setting.id(), value);
			}
			state.add("settings", settings);
			moduleStates.add(module.id(), state);
		}
		root.add("modules", moduleStates);
		root.add("gui", gui);
		return root;
	}

	/**
	 * Legt die unbrauchbare Datei als {@code config.broken.json} beiseite, bevor sie beim
	 * nächsten Speichern mit Standardwerten überschrieben wird. Verschieben statt Kopieren:
	 * geht auch bei übergroßen Dateien sofort.
	 */
	private void backupBrokenFile() {
		try {
			Files.move(file, file.resolveSibling("config.broken.json"), StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			// Backup ist best effort
			SalamiClient.LOG.warn("Could not back up broken config {}", shown(file), e);
		}
	}
}
