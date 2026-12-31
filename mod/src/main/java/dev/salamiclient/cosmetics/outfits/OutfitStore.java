package dev.salamiclient.cosmetics.outfits;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

/**
 * Die Datei {@code outfits.json}: gemeinsam für alle Minecraft-Versionen und für Spiele, die gleichzeitig laufen.
 * Jede Änderung liest den neuesten Stand, ändert nur ihr eigenes Outfit und ersetzt die Datei in einem Schritt; eine
 * Sperrdatei hält zwei Spiele auseinander. Unbekannte Felder bleiben erhalten, eine kaputte Datei wird beiseitegelegt.
 */
public final class OutfitStore {
	public static final int MAX = 24;
	public static final int MAX_NAME = 16;
	private static final String FILE = "outfits.json";
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
	private static final long LOCK_WAIT_MS = 1_000L;
	/** Zwei Sperren derselben Datei im selben Prozess verträgt Java nicht. */
	private static final Object PROCESS = new Object();

	/** Es gibt schon {@link #MAX} Outfits. */
	public static final class FullException extends IOException {
		FullException() {
			super("schon " + MAX + " Outfits");
		}
	}

	private final Path dir;

	public OutfitStore(Path dir) {
		this.dir = dir;
	}

	public Path file() {
		return dir.resolve(FILE);
	}

	/** Zeitpunkt und Größe der Datei: ändert sich, wenn jemand geschrieben hat. */
	public String stamp() {
		try {
			return Files.getLastModifiedTime(file()).toMillis() + ":" + Files.size(file());
		} catch (IOException e) {
			return "";
		}
	}

	/** Inhalt der Datei: die Outfits und das zuletzt angelegte. */
	public record Content(List<Outfit> outfits, @Nullable String active) {}

	/** Liest die Datei; fehlt sie oder ist sie kaputt, gibt es keine Outfits. */
	public Content load() {
		try {
			return content(parse());
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Outfits nicht lesbar: {}", e.toString());
			return new Content(List.of(), null);
		}
	}

	private static Content content(JsonObject root) {
		List<Outfit> outfits = new ArrayList<>();
		for (JsonElement entry : root.getAsJsonArray("outfits")) {
			if (entry.isJsonObject()) {
				JsonObject json = entry.getAsJsonObject();
				String id = text(json, "id");
				String name = clean(text(json, "name"));
				if (!id.isEmpty() && outfits.stream().noneMatch(other -> other.id().equals(id))) {
					outfits.add(new Outfit(id, name.isEmpty() ? "Outfit" : name, Look.read(json)));
				}
			}
		}
		String active = text(root, "active");
		return new Content(List.copyOf(outfits), active.isEmpty() ? null : active);
	}

	private static String text(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() ? value.getAsString() : "";
	}

	/** Name ohne Steuerzeichen und Ränder, höchstens {@link #MAX_NAME} Zeichen. */
	public static String clean(String name) {
		String clean = name.replaceAll("[\\p{Cntrl}§]", "").strip();
		if (clean.codePointCount(0, clean.length()) > MAX_NAME) {
			clean = clean.substring(0, clean.offsetByCodePoints(0, MAX_NAME)).strip();
		}
		return clean;
	}

	/** @throws RuntimeException wenn die Datei da, aber kein gültiges Outfit-JSON ist */
	private JsonObject parse() throws IOException {
		String raw;
		try {
			raw = Files.readString(file());
		} catch (NoSuchFileException e) {
			return empty();
		} catch (java.nio.charset.CharacterCodingException e) {
			throw new IllegalStateException("kein Text", e);
		}
		JsonElement root = JsonParser.parseString(raw);
		if (!root.isJsonObject() || !(root.getAsJsonObject().get("outfits") instanceof JsonArray)) {
			throw new IllegalStateException("keine Liste „outfits“");
		}
		return root.getAsJsonObject();
	}

	private static JsonObject empty() {
		JsonObject root = new JsonObject();
		root.addProperty("version", 1);
		root.add("outfits", new JsonArray());
		return root;
	}

	// ------------------------------------------------------------------ Ändern

	/** Neues Outfit hinten anfügen. */
	public Outfit add(String name, Look look) throws IOException {
		return change(root -> {
			String id = UUID.randomUUID().toString();
			insert(root, root.getAsJsonArray("outfits").size(), entry(id, name, look));
			return new Outfit(id, clean(name), look);
		});
	}

	private static JsonObject entry(String id, String name, Look look) {
		JsonObject json = new JsonObject();
		json.addProperty("id", id);
		json.addProperty("name", clean(name));
		look.write(json);
		json.addProperty("created", Instant.now().toString());
		return json;
	}

	private static void insert(JsonObject root, int index, JsonObject entry) {
		JsonArray list = root.getAsJsonArray("outfits");
		if (list.size() >= MAX) {
			throw new Full();
		}
		JsonArray next = new JsonArray();
		for (int i = 0; i <= list.size(); i++) {
			if (i == index) {
				next.add(entry);
			}
			if (i < list.size()) {
				next.add(list.get(i));
			}
		}
		root.add("outfits", next);
		root.add("active", entry.get("id"));
	}

	/** {@code false}, wenn es das Outfit nicht mehr gibt (ein anderes Spiel hat es gelöscht). */
	public boolean rename(String id, String name) throws IOException {
		return edit(id, json -> json.addProperty("name", clean(name)));
	}

	/** Teile des Outfits ersetzen, Name und unbekannte Felder bleiben. */
	public boolean overwrite(String id, Look look) throws IOException {
		return edit(id, look::write);
	}

	private boolean edit(String id, java.util.function.Consumer<JsonObject> edit) throws IOException {
		return change(root -> {
			int index = indexOf(root, id);
			if (index < 0) {
				return false;
			}
			edit.accept(root.getAsJsonArray("outfits").get(index).getAsJsonObject());
			return true;
		});
	}

	/** Ein gelöschtes Outfit, wie es in der Datei stand, und seine Stelle. */
	public record Deleted(int index, JsonObject entry, boolean active) {}

	/** Löscht das Outfit; {@code null}, wenn es schon weg ist. */
	public @Nullable Deleted delete(String id) throws IOException {
		return change(root -> {
			int index = indexOf(root, id);
			if (index < 0) {
				return null;
			}
			boolean active = id.equals(text(root, "active"));
			if (active) {
				root.remove("active");
			}
			return new Deleted(index, root.getAsJsonArray("outfits").remove(index).getAsJsonObject(), active);
		});
	}

	/** Löschen zurücknehmen. */
	public void restore(Deleted deleted) throws IOException {
		change(root -> {
			if (indexOf(root, text(deleted.entry(), "id")) < 0) {
				JsonElement active = root.get("active");
				insert(root, Math.min(deleted.index(), root.getAsJsonArray("outfits").size()), deleted.entry());
				if (!deleted.active()) {
					root.add("active", active);
				}
			}
			return true;
		});
	}

	/** Merkt sich, welches Outfit angelegt ist; {@code null} = keins. */
	public void activate(@Nullable String id) throws IOException {
		if (java.util.Objects.equals(load().active(), id)) {
			return;
		}
		change(root -> {
			if (id == null) {
				root.remove("active");
			} else {
				root.addProperty("active", id);
			}
			return true;
		});
	}

	private static int indexOf(JsonObject root, String id) {
		JsonArray list = root.getAsJsonArray("outfits");
		for (int i = 0; i < list.size(); i++) {
			if (list.get(i).isJsonObject() && id.equals(text(list.get(i).getAsJsonObject(), "id"))) {
				return i;
			}
		}
		return -1;
	}

	private static final class Full extends RuntimeException {}

	/** Sperren, neuesten Stand lesen, ändern, in einem Schritt ersetzen. */
	private <T> T change(Function<JsonObject, T> edit) throws IOException {
		synchronized (PROCESS) {
			Files.createDirectories(dir);
			try (FileChannel channel = FileChannel.open(dir.resolve(FILE + ".lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE);
				FileLock lock = lock(channel)) {
				JsonObject root;
				try {
					root = parse();
				} catch (RuntimeException broken) {
					setAside();
					root = empty();
				}
				T result = edit.apply(root);
				Path tmp = Files.createTempFile(dir, FILE, ".tmp");
				try {
					Files.writeString(tmp, GSON.toJson(root));
					Files.move(tmp, file(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
				} finally {
					Files.deleteIfExists(tmp);
				}
				return result;
			} catch (Full e) {
				throw new FullException();
			}
		}
	}

	private static FileLock lock(FileChannel channel) throws IOException {
		long until = System.currentTimeMillis() + LOCK_WAIT_MS;
		while (true) {
			FileLock lock = channel.tryLock();
			if (lock != null) {
				return lock;
			}
			if (System.currentTimeMillis() > until) {
				throw new IOException("outfits.json ist gerade gesperrt");
			}
			try {
				Thread.sleep(10L);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new IOException("unterbrochen", e);
			}
		}
	}

	private void setAside() throws IOException {
		Path target = dir.resolve(FILE + ".kaputt-" + System.currentTimeMillis());
		Files.move(file(), target);
		SalamiClient.LOG.warn("outfits.json war beschädigt und liegt jetzt unter {}", target.getFileName());
	}
}
