package dev.salamiclient.capes;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Hut und Buddy aus dem Launcher, live – wie {@link LauncherCapes} fürs Cape. Im Cape-Ordner des
 * Launchers ({@code -Dsalami.capes.dir}) steht in {@code cosmetics.json}, was der Spieler trägt
 * (siehe {@code salami_capes.rs}, {@code Worn}). Beide Seiten schreiben die Datei: Rüstet man im
 * Launcher etwas aus, gilt es im Spiel nach etwa einer Sekunde; wählt man im Cosmetics-Menü des
 * Spiels, steht es danach im Launcher.
 */
public final class LauncherCosmetics {
	private static final String FILE = "cosmetics.json";
	private static final int CHECK_TICKS = 20;
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{0,24}");

	/** Hut, Buddy, Platz. */
	private record Worn(String hat, String buddy, String place) {}

	private static int ticks;
	private static long modified = Long.MIN_VALUE;
	/** Stand, den Datei und Spiel zuletzt gemeinsam hatten. */
	private static @Nullable Worn synced;

	private LauncherCosmetics() {}

	/** Jeden Client-Tick; tut nur einmal in der Sekunde etwas. */
	public static void tick() {
		if (++ticks % CHECK_TICKS != 1) {
			return;
		}
		HatsModule hats = HatsModule.instance();
		BuddyModule buddies = BuddyModule.instance();
		String configured = System.getProperty(LauncherCapes.DIR_PROPERTY);
		if (hats == null || buddies == null || configured == null || configured.isBlank()) {
			return;
		}
		Path file;
		try {
			file = Path.of(configured).resolve(FILE);
		} catch (RuntimeException e) {
			return;
		}
		long now = lastModified(file);
		if (now != modified) {
			modified = now;
			Worn fromFile = read(file);
			if (fromFile != null && !fromFile.equals(synced)) {
				apply(fromFile, hats, buddies);
				synced = fromFile;
				return;
			}
		}
		Worn inGame = new Worn(hats.selectedId(), buddies.selectedId(), buddies.place().name().toLowerCase(Locale.ROOT));
		if (!inGame.equals(synced) && ID.matcher(inGame.hat).matches() && ID.matcher(inGame.buddy).matches()) {
			if (write(file, inGame)) {
				synced = inGame;
				modified = lastModified(file);
			}
		}
	}

	private static void apply(Worn worn, HatsModule hats, BuddyModule buddies) {
		SalamiClient client = SalamiClient.get();
		hats.choose(worn.hat);
		buddies.choose(worn.buddy);
		for (BuddyModule.Place place : BuddyModule.Place.values()) {
			if (place.name().equalsIgnoreCase(worn.place)) {
				buddies.setPlace(place);
			}
		}
		// ausrüsten heißt auch: man sieht es – das Modul dazu geht an
		if (!worn.hat.isEmpty() && !hats.isEnabled()) {
			client.modules().setEnabled(hats, true);
		}
		if (!worn.buddy.isEmpty() && !buddies.isEnabled()) {
			client.modules().setEnabled(buddies, true);
		}
		client.config().markDirty();
	}

	private static @Nullable Worn read(Path file) {
		try {
			JsonObject json = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
			String hat = text(json, "hat", "");
			String buddy = text(json, "buddy", "");
			String place = text(json, "place", "shoulder");
			return ID.matcher(hat).matches() && ID.matcher(buddy).matches() ? new Worn(hat, buddy, place) : null;
		} catch (IOException | RuntimeException e) {
			// fehlt oder gerade halb geschrieben: beim nächsten Mal
			return null;
		}
	}

	private static String text(JsonObject json, String key, String fallback) {
		return json.has(key) && json.get(key).isJsonPrimitive() ? json.get(key).getAsString() : fallback;
	}

	private static boolean write(Path file, Worn worn) {
		JsonObject json = new JsonObject();
		json.addProperty("hat", worn.hat);
		json.addProperty("buddy", worn.buddy);
		json.addProperty("place", worn.place);
		try {
			Path tmp = file.resolveSibling(FILE + ".game.tmp");
			Files.writeString(tmp, json.toString());
			Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
			return true;
		} catch (IOException | RuntimeException e) {
			return false;
		}
	}

	private static long lastModified(Path file) {
		try {
			return Files.getLastModifiedTime(file).toMillis();
		} catch (IOException e) {
			return Long.MIN_VALUE;
		}
	}
}
