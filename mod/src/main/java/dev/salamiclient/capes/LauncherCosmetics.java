package dev.salamiclient.capes;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Hüte, Buddys, Gürtel und Flügel aus dem Launcher, live – wie {@link LauncherCapes} fürs Cape. Im Cape-Ordner des
 * Launchers ({@code -Dsalami.capes.dir}) steht in {@code cosmetics.json}, was der Spieler trägt
 * (siehe {@code salami_capes.rs}, {@code Worn}). Beide Seiten schreiben die Datei: Rüstet man im
 * Launcher etwas aus, gilt es im Spiel nach etwa einer Sekunde; wählt man im Cosmetics-Menü des
 * Spiels, steht es danach im Launcher. Mehrere Teile einer Art stehen in {@code hats}, {@code belts} und
 * {@code buddies}; {@code hat}, {@code belt}, {@code buddy} und {@code place} nennen das erste. Fehlt eine
 * Liste (älterer Launcher), gilt das einzelne Feld. Ein älterer Launcher kennt {@code belt} oder
 * {@code wings} nicht und schreibt die Datei ohne das Feld – dann bleiben Gürtel und Flügel, wie sie sind.
 */
public final class LauncherCosmetics {
	private static final String FILE = "cosmetics.json";
	private static final int CHECK_TICKS = 20;
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{1,24}");

	/** Hüte, Buddys, Platz des ersten, Gürtel und Flügel (beide {@code null}: die Datei sagt dazu nichts). */
	private record Worn(List<String> hats, List<BuddyModule.Choice> buddies, String place, @Nullable List<String> belts, @Nullable String wings) {}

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
				Worn wanted = new Worn(fromFile.hats, fromFile.buddies, fromFile.place,
					fromFile.belts == null ? belts.selectedIds() : fromFile.belts, fromFile.wings == null ? wings.selectedId() : fromFile.wings);
				boolean missing = fromFile.belts == null && !wanted.belts.isEmpty() || fromFile.wings == null && !wanted.wings.isEmpty();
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
		Worn inGame = new Worn(hats.selectedIds(), buddies.choices(), buddies.place().name().toLowerCase(Locale.ROOT),
			belts.selectedIds(), wings.selectedId());
		if (!inGame.equals(synced) && validOrEmpty(inGame.wings)) {
			if (write(file, inGame)) {
				synced = inGame;
				modified = lastModified(file);
			}
		}
	}

	private static void apply(Worn worn, HatsModule hats, BuddyModule buddies, BeltsModule belts, WingsModule wings) {
		SalamiClient client = SalamiClient.get();
		hats.select(worn.hats);
		BuddyModule.Place place = BuddyModule.placeOf(worn.place);
		if (place != null) {
			buddies.setPlace(place); // bleibt auch ohne Buddy eingestellt
		}
		buddies.select(worn.buddies);
		// ausrüsten heißt auch: man sieht es – das Modul dazu geht an
		if (!worn.hats.isEmpty() && !hats.isEnabled()) {
			client.modules().setEnabled(hats, true);
		}
		if (!worn.buddies.isEmpty() && !buddies.isEnabled()) {
			client.modules().setEnabled(buddies, true);
		}
		if (worn.belts != null) {
			belts.select(worn.belts);
			if (!worn.belts.isEmpty() && !belts.isEnabled()) {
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
			String place = text(json, "place", "shoulder");
			String wings = text(json, "wings", null);
			List<String> hats = ids(json, "hats", "hat", HatsModule.MAX);
			List<String> belts = json.has("belts") || json.has("belt") ? ids(json, "belts", "belt", BeltsModule.MAX) : null;
			List<BuddyModule.Choice> buddies = buddies(json, place);
			return wings == null || validOrEmpty(wings)
				? new Worn(hats, buddies, buddies.isEmpty() ? place : buddies.get(0).placeName(), belts, wings) : null;
		} catch (IOException | RuntimeException e) {
			// fehlt oder gerade halb geschrieben: beim nächsten Mal
			return null;
		}
	}

	/** Eine Liste von ids oder, wenn sie fehlt, das einzelne Feld. Wirft bei allem, was der Launcher nicht schreibt. */
	private static List<String> ids(JsonObject json, String list, String single, int max) {
		List<String> ids = new ArrayList<>();
		if (json.has(list)) {
			for (JsonElement id : json.getAsJsonArray(list)) {
				ids.add(valid(id.getAsString()));
			}
		} else if (!text(json, single, "").isEmpty()) {
			ids.add(valid(text(json, single, "")));
		}
		if (ids.size() > max || Set.copyOf(ids).size() != ids.size()) {
			throw new IllegalArgumentException(list + ": zu viele oder doppelte Teile");
		}
		return ids;
	}

	private static List<BuddyModule.Choice> buddies(JsonObject json, String place) {
		List<BuddyModule.Choice> buddies = new ArrayList<>();
		if (json.has("buddies")) {
			for (JsonElement raw : json.getAsJsonArray("buddies")) {
				buddies.add(buddy(raw.getAsJsonObject().get("id").getAsString(), raw.getAsJsonObject().get("place").getAsString()));
			}
		} else if (!text(json, "buddy", "").isEmpty()) {
			buddies.add(buddy(text(json, "buddy", ""), place));
		}
		if (buddies.size() > BuddyModule.MAX
			|| buddies.stream().map(BuddyModule.Choice::id).distinct().count() != buddies.size()
			|| buddies.stream().map(BuddyModule.Choice::place).distinct().count() != buddies.size()) {
			throw new IllegalArgumentException("buddies: zu viele oder doppelte");
		}
		return buddies;
	}

	private static BuddyModule.Choice buddy(String id, String placeName) {
		BuddyModule.Place place = BuddyModule.placeOf(placeName);
		if (place == null) {
			throw new IllegalArgumentException("buddies: Platz unbekannt");
		}
		return new BuddyModule.Choice(valid(id), place);
	}

	private static String valid(String id) {
		if (!ID.matcher(id).matches()) {
			throw new IllegalArgumentException("ungültiger Name");
		}
		return id;
	}

	private static boolean validOrEmpty(String id) {
		return id.isEmpty() || ID.matcher(id).matches();
	}

	private static String first(List<String> ids) {
		return ids.isEmpty() ? "" : ids.get(0);
	}

	private static JsonArray array(List<String> ids) {
		JsonArray array = new JsonArray();
		ids.forEach(array::add);
		return array;
	}

	private static @Nullable String text(JsonObject json, String key, @Nullable String fallback) {
		return json.has(key) && json.get(key).isJsonPrimitive() ? json.get(key).getAsString() : fallback;
	}

	private static boolean write(Path file, Worn worn) {
		JsonObject json = new JsonObject();
		json.addProperty("hat", first(worn.hats));
		json.addProperty("buddy", worn.buddies.isEmpty() ? "" : worn.buddies.get(0).id());
		json.addProperty("place", worn.place);
		json.addProperty("belt", first(worn.belts));
		json.addProperty("wings", worn.wings);
		json.add("hats", array(worn.hats));
		json.add("belts", array(worn.belts));
		JsonArray buddies = new JsonArray();
		for (BuddyModule.Choice choice : worn.buddies) {
			JsonObject buddy = new JsonObject();
			buddy.addProperty("id", choice.id());
			buddy.addProperty("place", choice.placeName());
			buddies.add(buddy);
		}
		json.add("buddies", buddies);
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
