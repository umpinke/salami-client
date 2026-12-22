package dev.salamiclient.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Einstellungs-Profile, die in jeder Minecraft-Version und jedem Launcher-Profil gelten.
 *
 * <p>Sie liegen in einem gemeinsamen Ordner, den der Launcher beim Start mitgibt ({@code -Dsalami.profiles.dir},
 * {@code <Launcher>/salami_profiles}); ohne Launcher im Config-Ordner der Instanz. Je Profil eine Datei
 * {@code <id>.json} mit Name, Version, Zeitpunkt, Look und den Modulen. Dazu {@code shared.json}: welches Profil
 * „überall“ gilt und welcher Look im Spiel gewählt wurde.
 *
 * <p>Gilt ein Profil überall, holt jedes Spiel es beim Start (wenn es neuer ist als der letzte Abgleich dieser
 * Instanz) und schreibt jede Änderung zurück. Beim Zurückschreiben bleiben Module und Einstellungen erhalten, die
 * diese Version nicht kennt – eine ältere Version löscht also nichts, was eine neuere gespeichert hat.
 */
public final class SettingsProfiles {
	public static final String DIR_PROPERTY = "salami.profiles.dir";
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
	private static final Pattern ID = Pattern.compile("[a-f0-9]{8,32}");
	private static final long MAX_FILE_BYTES = 1024 * 1024;
	private static final int MAX_PROFILES = 100;
	public static final int MAX_NAME = 32;
	/** Merker in {@code config.gui()}: Zeitpunkt des Profils, das diese Instanz zuletzt übernommen/geschrieben hat. */
	private static final String SYNCED_KEY = "profileSyncedAt";
	private static final String SHARED = "shared.json";

	public record Profile(String id, String name, String mcVersion, long savedAt, String look) {}

	private SettingsProfiles() {}

	/** Der gemeinsame Ordner. */
	public static Path dir() {
		String fromLauncher = System.getProperty(DIR_PROPERTY);
		if (fromLauncher != null && !fromLauncher.isBlank()) {
			try {
				Path p = Path.of(fromLauncher);
				if (p.isAbsolute()) {
					return p;
				}
			} catch (RuntimeException ignored) {
				// ungültiger Pfad: Rückfall unten
			}
		}
		return FabricLoader.getInstance().getConfigDir().resolve(SalamiClient.MOD_ID).resolve("profiles");
	}

	/** Ob die Profile wirklich geteilt sind (Start über den Salami-Launcher). */
	public static boolean shared() {
		String fromLauncher = System.getProperty(DIR_PROPERTY);
		return fromLauncher != null && !fromLauncher.isBlank();
	}

	public static String mcVersion() {
		return FabricLoader.getInstance().getModContainer("minecraft")
			.map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("?");
	}

	// ------------------------------------------------------------------ Lesen

	/** Alle Profile, zuletzt gespeicherte zuerst. Kaputte Dateien werden übergangen. */
	public static List<Profile> list() {
		List<Profile> out = new ArrayList<>();
		Path dir = dir();
		if (!Files.isDirectory(dir)) {
			return out;
		}
		try (DirectoryStream<Path> files = Files.newDirectoryStream(dir, "*.json")) {
			for (Path file : files) {
				String name = file.getFileName().toString();
				String id = name.substring(0, name.length() - 5);
				if (!ID.matcher(id).matches()) {
					continue;
				}
				JsonObject root = read(file);
				if (root != null) {
					out.add(meta(id, root));
				}
				if (out.size() >= MAX_PROFILES) {
					break;
				}
			}
		} catch (IOException e) {
			SalamiClient.LOG.warn("Could not list settings profiles", e);
		}
		out.sort(Comparator.comparingLong(Profile::savedAt).reversed());
		return out;
	}

	private static Profile meta(String id, JsonObject root) {
		return new Profile(id, string(root, "name", "?"), string(root, "mcVersion", "?"), number(root, "savedAt"), string(root, "look", null));
	}

	private static JsonObject read(Path file) {
		try {
			if (!Files.isRegularFile(file) || Files.size(file) > MAX_FILE_BYTES) {
				return null;
			}
			JsonElement parsed = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
			if (parsed.isJsonObject() && parsed.getAsJsonObject().get("modules") instanceof JsonObject) {
				return parsed.getAsJsonObject();
			}
		} catch (Exception e) {
			SalamiClient.LOG.warn("Ignoring unreadable settings profile {}", file.getFileName());
		}
		return null;
	}

	private static Path file(String id) {
		if (id == null || !ID.matcher(id).matches()) {
			throw new IllegalArgumentException("invalid profile id");
		}
		return dir().resolve(id + ".json");
	}

	// ------------------------------------------------------------------ Schreiben

	/** Neues Profil mit den aktuellen Einstellungen. */
	public static Profile create(ConfigManager config, String name) throws IOException {
		byte[] random = new byte[8];
		new SecureRandom().nextBytes(random);
		String id = HexFormat.of().formatHex(random);
		return write(config, id, cleanName(name));
	}

	/** Profil mit den aktuellen Einstellungen überschreiben (Name bleibt). */
	public static Profile overwrite(ConfigManager config, String id) throws IOException {
		JsonObject old = read(file(id));
		return write(config, id, old != null ? string(old, "name", "?") : "?");
	}

	private static Profile write(ConfigManager config, String id, String name) throws IOException {
		Path target = file(id);
		JsonObject old = read(target);
		JsonObject root = new JsonObject();
		root.addProperty("version", 1);
		root.addProperty("name", name);
		root.addProperty("mcVersion", mcVersion());
		root.addProperty("savedAt", System.currentTimeMillis());
		String look = dev.salamiclient.gui.LookChoice.chosen(config);
		if (look != null) {
			root.addProperty("look", look);
		} else if (old != null && old.has("look")) {
			root.add("look", old.get("look"));
		}
		root.add("modules", merge(old != null ? old.getAsJsonObject("modules") : null, config.modulesJson()));
		atomicWrite(target, GSON.toJson(root));
		return meta(id, root);
	}

	/** Neue Modulwerte über die alten legen; was diese Version nicht kennt, bleibt stehen. */
	private static JsonObject merge(JsonObject old, JsonObject current) {
		if (old == null) {
			return current;
		}
		JsonObject out = old.deepCopy();
		for (Map.Entry<String, JsonElement> e : current.entrySet()) {
			JsonObject now = e.getValue().getAsJsonObject();
			if (out.get(e.getKey()) instanceof JsonObject before && before.get("settings") instanceof JsonObject beforeSettings
				&& now.get("settings") instanceof JsonObject nowSettings) {
				JsonObject settings = beforeSettings.deepCopy();
				nowSettings.entrySet().forEach(s -> settings.add(s.getKey(), s.getValue()));
				JsonObject merged = now.deepCopy();
				merged.add("settings", settings);
				out.add(e.getKey(), merged);
			} else {
				out.add(e.getKey(), now);
			}
		}
		return out;
	}

	public static void rename(String id, String name) throws IOException {
		Path target = file(id);
		JsonObject root = read(target);
		if (root == null) {
			throw new IOException("profile missing");
		}
		root.addProperty("name", cleanName(name));
		atomicWrite(target, GSON.toJson(root));
	}

	public static void delete(String id) throws IOException {
		Files.deleteIfExists(file(id));
		if (id.equals(activeId())) {
			setActive(null);
		}
	}

	/** Profil übernehmen: Module, Einstellungen und Look. Speichern übernimmt der Aufrufer. */
	public static void load(ConfigManager config, String id) throws IOException {
		JsonObject root = read(file(id));
		if (root == null) {
			throw new IOException("profile missing or broken");
		}
		apply(config, root);
	}

	// ------------------------------------------------------------------ Teilen

	/**
	 * Was nur einen selbst angeht: geht beim Teilen nicht mit, und wer ein geteiltes Profil holt, behält hier seine
	 * eigenen Werte. Leere Menge = das ganze Modul (AutoText schreibt Nachrichten, Freunde entscheidet, ob man online ist).
	 */
	private static final Map<String, java.util.Set<String>> PRIVATE = Map.of(
		"auto_text", java.util.Set.of(),
		"friends", java.util.Set.of(),
		"chat_tweaks", java.util.Set.of("highlight_words", "hide_words"),
		"streamer_mode", java.util.Set.of("alias"));

	/** Inhalt eines Profils zum Teilen, ohne {@link #PRIVATE}. */
	public static JsonObject exportForShare(String id) throws IOException {
		JsonObject root = read(file(id));
		if (root == null) {
			throw new IOException("profile missing or broken");
		}
		JsonObject modules = root.getAsJsonObject("modules").deepCopy();
		PRIVATE.forEach((module, settings) -> {
			if (settings.isEmpty()) {
				modules.remove(module);
			} else if (modules.get(module) instanceof JsonObject state && state.get("settings") instanceof JsonObject values) {
				settings.forEach(values::remove);
			}
		});
		JsonObject out = new JsonObject();
		out.addProperty("mcVersion", string(root, "mcVersion", "?"));
		if (root.has("look")) {
			out.add("look", root.get("look"));
		}
		out.add("modules", modules);
		return out;
	}

	/**
	 * Legt ein geteiltes Profil als neues eigenes ab – es gilt erst, wenn man es lädt. Übernommen werden nur Module,
	 * Version und Look; {@link #PRIVATE} kommt aus den eigenen aktuellen Einstellungen.
	 */
	public static Profile importShared(ConfigManager config, String name, JsonObject data) throws IOException {
		if (!(data.get("modules") instanceof JsonObject shared)) {
			throw new IOException("not a settings profile");
		}
		JsonObject modules = new JsonObject();
		shared.entrySet().forEach(e -> {
			if (e.getValue().isJsonObject()) {
				modules.add(e.getKey(), e.getValue().deepCopy());
			}
		});
		JsonObject own = config.modulesJson();
		PRIVATE.forEach((module, settings) -> {
			JsonObject mine = own.get(module) instanceof JsonObject m ? m : null;
			if (settings.isEmpty()) {
				modules.remove(module);
				if (mine != null) {
					modules.add(module, mine.deepCopy());
				}
				return;
			}
			if (modules.get(module) instanceof JsonObject state && state.get("settings") instanceof JsonObject values) {
				for (String setting : settings) {
					values.remove(setting);
					if (mine != null && mine.get("settings") instanceof JsonObject mineValues && mineValues.has(setting)) {
						values.add(setting, mineValues.get(setting).deepCopy());
					}
				}
			}
		});
		byte[] random = new byte[8];
		new SecureRandom().nextBytes(random);
		String id = HexFormat.of().formatHex(random);
		JsonObject root = new JsonObject();
		root.addProperty("version", 1);
		root.addProperty("name", cleanName(name));
		root.addProperty("mcVersion", cleanName(string(data, "mcVersion", "?")));
		root.addProperty("savedAt", System.currentTimeMillis());
		String look = string(data, "look", null);
		if (look != null && dev.salamiclient.gui.skin.Skins.exists(look)) {
			root.addProperty("look", look);
		}
		root.add("modules", modules);
		atomicWrite(file(id), GSON.toJson(root));
		return meta(id, root);
	}

	private static void apply(ConfigManager config, JsonObject root) {
		config.applyModulesJson(root.getAsJsonObject("modules"));
		String look = string(root, "look", null);
		if (look != null && dev.salamiclient.gui.skin.Skins.exists(look)) {
			dev.salamiclient.gui.LookChoice.choose(config, look);
		}
		config.gui().addProperty(SYNCED_KEY, number(root, "savedAt"));
		config.markDirty();
	}

	static String cleanName(String name) {
		StringBuilder b = new StringBuilder();
		(name == null ? "" : name.strip()).codePoints()
			.filter(c -> c >= 32 && c != 127 && c != 0xA7)
			.limit(MAX_NAME)
			.forEach(b::appendCodePoint);
		return b.isEmpty() ? "Profil" : b.toString();
	}

	private static void atomicWrite(Path target, String text) throws IOException {
		Files.createDirectories(target.getParent());
		Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
		Files.writeString(tmp, text, StandardCharsets.UTF_8);
		try {
			Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		} catch (AtomicMoveNotSupportedException e) {
			Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
		}
	}

	// ------------------------------------------------------------------ überall aktiv + Look

	private static JsonObject sharedJson() {
		Path file = dir().resolve(SHARED);
		try {
			if (Files.isRegularFile(file) && Files.size(file) < 16 * 1024
				&& JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8)) instanceof JsonObject o) {
				return o;
			}
		} catch (Exception e) {
			SalamiClient.LOG.warn("Ignoring unreadable {}", SHARED);
		}
		return new JsonObject();
	}

	private static void writeShared(JsonObject shared) {
		try {
			atomicWrite(dir().resolve(SHARED), GSON.toJson(shared));
		} catch (IOException e) {
			SalamiClient.LOG.warn("Could not write {}", SHARED, e);
		}
	}

	/** Das Profil, das überall gilt, oder {@code null}. */
	public static String activeId() {
		String id = string(sharedJson(), "active", null);
		return id != null && ID.matcher(id).matches() && Files.isRegularFile(dir().resolve(id + ".json")) ? id : null;
	}

	public static void setActive(String id) {
		JsonObject shared = sharedJson();
		if (id == null) {
			shared.remove("active");
		} else {
			file(id);
			shared.addProperty("active", id);
		}
		writeShared(shared);
	}

	/** Look, der in irgendeinem Spiel zuletzt gewählt wurde. */
	public static String sharedLook() {
		return string(sharedJson(), "look", null);
	}

	public static void setSharedLook(String look) {
		JsonObject shared = sharedJson();
		shared.addProperty("look", look);
		writeShared(shared);
	}

	/** Stand der gemeinsamen Look-Wahl (siehe {@code LookChoice#GENERATION}); 0 = von vor „Anschnitt“. */
	public static int sharedLookGeneration() {
		JsonObject shared = sharedJson();
		return shared.has("lookGeneration") && shared.get("lookGeneration").isJsonPrimitive() ? shared.get("lookGeneration").getAsInt() : 0;
	}

	public static void setSharedLookGeneration(int generation) {
		JsonObject shared = sharedJson();
		shared.addProperty("lookGeneration", generation);
		writeShared(shared);
	}

	// ------------------------------------------------------------------ Abgleich

	/**
	 * Beim Start: gilt ein Profil überall und ist es neuer als das, was diese Instanz zuletzt hatte, wird es
	 * übernommen. Danach schreibt jedes Speichern der Config ins Profil zurück.
	 */
	public static void startSync(ConfigManager config) {
		String id = activeId();
		if (id != null) {
			JsonObject root = read(file(id));
			long synced = config.gui().get(SYNCED_KEY) instanceof JsonElement e && e.isJsonPrimitive() ? e.getAsLong() : 0L;
			if (root != null && number(root, "savedAt") > synced) {
				apply(config, root);
				config.saveNow();
				SalamiClient.LOG.info("Settings profile '{}' applied", string(root, "name", "?"));
			}
		}
		config.setAfterSave(() -> {
			String active = activeId();
			if (active == null) {
				return;
			}
			try {
				Profile p = overwrite(config, active);
				// nur im Speicher merken; das nächste Speichern schreibt es mit
				config.gui().addProperty(SYNCED_KEY, p.savedAt());
			} catch (IOException e) {
				SalamiClient.LOG.warn("Could not write settings profile", e);
			}
		});
	}

	private static String string(JsonObject o, String key, String fallback) {
		JsonElement e = o != null ? o.get(key) : null;
		return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isString() ? e.getAsString() : fallback;
	}

	private static long number(JsonObject o, String key) {
		JsonElement e = o != null ? o.get(key) : null;
		return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber() ? e.getAsLong() : 0L;
	}
}
