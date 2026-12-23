package dev.salamiclient.capes;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.WingsModule;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Hut, Buddy, Gürtel und Flügel aus dem Launcher, live – wie {@link LauncherCapes} fürs Cape. Im Cape-Ordner des
 * Launchers ({@code -Dsalami.capes.dir}) steht in {@code cosmetics.json}, was der Spieler trägt
 * (siehe {@code salami_capes.rs}, {@code Worn}). Beide Seiten schreiben die Datei: Rüstet man im
 * Launcher etwas aus, gilt es im Spiel nach etwa einer Sekunde; wählt man im Cosmetics-Menü des
 * Spiels, steht es danach im Launcher. Ein älterer Launcher kennt {@code belt} oder
 * {@code wings} nicht und schreibt die Datei ohne das Feld – dann bleiben Gürtel und Flügel, wie sie sind.
 */
public final class LauncherCosmetics {
	private static final String FILE = "cosmetics.json";
	private static final int CHECK_TICKS = 20;
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{0,24}");

	/** Hut, Buddy, Platz, Gürtel und Flügel (beide {@code null}: die Datei sagt dazu nichts). */
	private record Worn(String hat, String buddy, String place, @Nullable String belt, @Nullable String wings) {}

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
		BeltsModule belts = BeltsModule.instance();
		WingsModule wings = WingsModule.instance();
		String configured = System.getProperty(LauncherCapes.DIR_PROPERTY);
		if (hats == null || buddies == null || belts == null || wings == null || configured == null
			|| configured.isBlank()) {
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
			if (fromFile != null) {
				Worn wanted = new Worn(fromFile.hat, fromFile.buddy, fromFile.place,
					fromFile.belt == null ? belts.selectedId() : fromFile.belt, fromFile.wings == null ? wings.selectedId() : fromFile.wings);
				boolean missing = fromFile.belt == null && !wanted.belt.isEmpty() || fromFile.wings == null && !wanted.wings.isEmpty();
				boolean changed = !wanted.equals(synced);
				if (changed) {
					apply(fromFile, hats, buddies, belts, wings);
				}
				// stehen Gürtel oder Flügel, die er trägt, nicht in der Datei, schreibt sie das Spiel gleich dazu
				synced = missing ? null : wanted;
				if (changed) {
					return;
				}
			}
		}
		Worn inGame = new Worn(hats.selectedId(), buddies.selectedId(), buddies.place().name().toLowerCase(Locale.ROOT),
			belts.selectedId(), wings.selectedId());
		if (!inGame.equals(synced) && ID.matcher(inGame.hat).matches() && ID.matcher(inGame.buddy).matches()
			&& ID.matcher(inGame.belt).matches() && ID.matcher(inGame.wings).matches()) {
			if (write(file, inGame)) {
				synced = inGame;
				modified = lastModified(file);
			}
		}
	}

	private static void apply(Worn worn, HatsModule hats, BuddyModule buddies, BeltsModule belts, WingsModule wings) {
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
		if (worn.belt != null) {
			belts.choose(worn.belt);
			if (!worn.belt.isEmpty() && !belts.isEnabled()) {
				client.modules().setEnabled(belts, true);
			}
		}
		if (worn.wings != null) {
			wings.choose(worn.wings);
			if (!worn.wings.isEmpty() && !wings.isEnabled()) {
				client.modules().setEnabled(wings, true);
			}
		}
		// vielleicht gerade erst im Shop abgeholt: gleich nachsehen, nicht erst in einer Minute
		Rewards.refresh(true);
		client.config().markDirty();
	}

	private static @Nullable Worn read(Path file) {
		try {
			JsonObject json = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
			String hat = text(json, "hat", "");
			String buddy = text(json, "buddy", "");
			String place = text(json, "place", "shoulder");
			String belt = text(json, "belt", null);
			String wings = text(json, "wings", null);
			return ID.matcher(hat).matches() && ID.matcher(buddy).matches() && (belt == null || ID.matcher(belt).matches())
				&& (wings == null || ID.matcher(wings).matches()) ? new Worn(hat, buddy, place, belt, wings) : null;
		} catch (IOException | RuntimeException e) {
			// fehlt oder gerade halb geschrieben: beim nächsten Mal
			return null;
		}
	}

	private static @Nullable String text(JsonObject json, String key, @Nullable String fallback) {
		return json.has(key) && json.get(key).isJsonPrimitive() ? json.get(key).getAsString() : fallback;
	}

	private static boolean write(Path file, Worn worn) {
		JsonObject json = new JsonObject();
		json.addProperty("hat", worn.hat);
		json.addProperty("buddy", worn.buddy);
		json.addProperty("place", worn.place);
		json.addProperty("belt", worn.belt);
		json.addProperty("wings", worn.wings);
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
