package dev.salamiclient.cosmetics.outfits;

import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.BiPredicate;

/**
 * Die gespeicherten Outfits im Menü: Liste, das angelegte und was sich seitdem geändert hat. Die Datei liegt im
 * Cape-Ordner des Launchers (für alle Minecraft-Versionen dieselbe), ohne Launcher im Config-Ordner. Welches angelegt ist,
 * steht dagegen in der Config dieses Spielordners, wie Schild und Mini Me auch: In einem Profil mit eigenem Ordner trägt der
 * Spieler ja vielleicht etwas anderes. Nur im Client-Thread.
 */
public final class Outfits {
	private static final long CHECK_MS = 1_000L;
	/** Stelle im freien Teil der Config. */
	private static final String ACTIVE = "outfit";
	private static @Nullable Path dir;
	private static OutfitStore store;
	private static List<Outfit> outfits = List.of();
	private static String stamp = "";
	private static long checkedAt;
	private static boolean unreadable;
	private static final Map<String, Cached> SPLITS = new HashMap<>();

	private record Cached(Outfit outfit, long stamp, Wearing.Split split) {}

	private Outfits() {}

	/** Ordner der Datei. */
	public static Path dir() {
		Path launcher = CapeLibrary.launcherDir();
		return launcher != null ? launcher : FabricLoader.getInstance().getConfigDir().resolve(SalamiClient.MOD_ID);
	}

	private static OutfitStore store() {
		Path wanted = dir();
		if (!wanted.equals(dir)) {
			dir = wanted;
			store = new OutfitStore(wanted);
			stamp = "?";
			checkedAt = 0;
			outfits = List.of();
		}
		return store;
	}

	/** Nach eigenen Änderungen und einmal pro Sekunde: hat jemand in die Datei geschrieben? */
	private static void look(boolean now) {
		OutfitStore file = store();
		long time = System.currentTimeMillis();
		if (!now && time - checkedAt < CHECK_MS && time >= checkedAt) {
			return;
		}
		checkedAt = time;
		String fresh = file.stamp();
		if (now || !fresh.equals(stamp)) {
			try {
				outfits = file.read();
				stamp = fresh;
				unreadable = false;
			} catch (IOException e) {
				// gerade in Arbeit oder kaputt: die alte Liste behalten und gleich noch einmal nachsehen
				stamp = "?";
				if (!unreadable) {
					SalamiClient.LOG.warn("Outfits nicht lesbar: {}", e.toString());
				}
				unreadable = true;
			}
		}
	}

	private static @Nullable String activeId() {
		return SalamiClient.get().config().gui().get(ACTIVE) instanceof JsonPrimitive id ? id.getAsString() : null;
	}

	/** Die Datei sofort neu lesen – für Tests. */
	public static void reload() {
		look(true);
	}

	public static List<Outfit> all() {
		look(false);
		return outfits;
	}

	public static @Nullable Outfit get(@Nullable String id) {
		return all().stream().filter(outfit -> outfit.id().equals(id)).findFirst().orElse(null);
	}

	/** Das zuletzt angelegte Outfit oder {@code null} („Eigener Look“). */
	public static @Nullable Outfit active() {
		return get(activeId());
	}

	/** Was von diesem Outfit gerade geht. */
	public static Wearing.Split split(Outfit outfit) {
		long now = System.currentTimeMillis() / 1000L * 1000L + (Rewards.revision() * 7L + HatCatalog.revision() * 5L + BeltCatalog.revision() * 3L
			+ WingsCatalog.revision() + BuddyCatalog.revision() * 11L + ShieldCatalog.revision() * 13L + OfficialCapes.revision() * 17L) % 1000L;
		Cached known = SPLITS.get(outfit.id());
		if (known == null || known.stamp() != now || known.outfit() != outfit) {
			known = new Cached(outfit, now, Wearing.split(outfit.look()));
			SPLITS.put(outfit.id(), known);
		}
		return known.split();
	}

	/** Was sich seit dem Anlegen geändert hat; ohne Outfit nichts. */
	public static Look.Difference changes() {
		Outfit outfit = active();
		return outfit == null ? new Look.Difference(0, "") : Wearing.now().differenceTo(split(outfit).available());
	}

	// ------------------------------------------------------------------ Anlegen

	/** Alles, um einen Wechsel zurückzunehmen: was zu sehen war ({@code look}) und die ganze Auswahl dahinter. */
	public record Before(Look look, Wearing.Chosen chosen, @Nullable String active) {}

	public static Before before() {
		return new Before(Wearing.now(), Wearing.chosen(), activeId());
	}

	public static void restore(Before before, Consumer<String> failed) {
		Wearing.restore(before.chosen(), failed);
		activate(before.active());
	}

	public static Wearing.Split wear(Outfit outfit, Consumer<String> failed) {
		Wearing.Split split = Wearing.put(outfit.look(), failed);
		activate(outfit.id());
		return split;
	}

	/** Eine Zusammenstellung anlegen, die zu keinem Outfit gehört (Zufall): „Speichern“ überschreibt dann keins. */
	public static void wearLoose(Look look, Consumer<String> failed) {
		Wearing.put(look, failed);
		activate(null);
	}

	private static void activate(@Nullable String id) {
		if (id == null) {
			SalamiClient.get().config().gui().remove(ACTIVE);
		} else {
			SalamiClient.get().config().gui().addProperty(ACTIVE, id);
		}
		SalamiClient.get().config().markDirty();
	}

	/** Das Outfit vor oder hinter dem angelegten, am Ende von vorn; {@code null}, wenn es keins gibt. */
	public static @Nullable Outfit neighbor(int direction) {
		List<Outfit> all = all();
		if (all.isEmpty()) {
			return null;
		}
		int at = all.indexOf(active());
		return all.get(at < 0 ? direction > 0 ? 0 : all.size() - 1 : Math.floorMod(at + direction, all.size()));
	}

	// ------------------------------------------------------------------ Ändern

	/** Speichert, was der Spieler trägt (und gewählt hat, auch wenn es gerade fehlt), als neues Outfit und merkt es sich als angelegt. */
	public static Outfit add() throws IOException {
		look(true);
		Outfit added = store().add(freeName(), Wearing.keepMissing(Wearing.chosen().look(), Wearing.now()));
		look(true);
		activate(added.id());
		return added;
	}

	private static String freeName() {
		for (int number = outfits.size() + 1;; number++) {
			String name = I18n.get("salami.outfits.new_name", number);
			if (outfits.stream().noneMatch(outfit -> outfit.name().equals(name))) {
				return name;
			}
		}
	}

	/** Ein überschriebenes Outfit, wie es vorher war, und welches angelegt war. */
	public record Overwritten(JsonObject entry, @Nullable String active) {}

	/**
	 * Das Outfit mit dem überschreiben, was der Spieler jetzt trägt; Teile, die ihm gerade fehlen, bleiben auf freien Plätzen
	 * erhalten ({@link Wearing#keepMissing}).
	 *
	 * @return für {@link #revert}; {@code null}, wenn es das Outfit nicht mehr gibt
	 */
	public static @Nullable Overwritten overwrite(String id) throws IOException {
		String before = activeId();
		JsonObject old = store().replace(id, stored -> Wearing.keepMissing(stored, Wearing.now()));
		look(true);
		if (old == null) {
			return null;
		}
		activate(id);
		return new Overwritten(old, before);
	}

	/** Überschreiben zurücknehmen; was der Spieler trägt, bleibt. */
	public static void revert(Overwritten overwritten) throws IOException {
		store().revert(overwritten.entry());
		look(true);
		activate(overwritten.active());
	}

	public static boolean rename(String id, String name) throws IOException {
		boolean done = store().rename(id, name);
		look(true);
		return done;
	}

	public static OutfitStore.@Nullable Deleted delete(String id) throws IOException {
		OutfitStore.Deleted deleted = store().delete(id);
		look(true);
		return deleted;
	}

	public static void undelete(OutfitStore.Deleted deleted) throws IOException {
		store().restore(deleted);
		look(true);
	}

	// ------------------------------------------------------------------ Zufall

	private static final double FILLED = 0.6;

	/** Würfelt je Platz ein eigenes Teil (oder keins); das Mini Me bleibt. */
	public static Look random(Random random) {
		List<Hat> hats = new ArrayList<>();
		for (Hat.Slot slot : Hat.Slot.values()) {
			roll(random, hats, HatCatalog.all().stream().filter(hat -> hat.anchor() == Hat.Anchor.HEAD && hat.slot() == slot
				&& Rewards.has(hat.reward()) && !BuddyCatalog.isBuddy(hat.id())).toList(), Hat::clash, HatsModule.MAX);
		}
		List<Belt> belts = new ArrayList<>();
		for (Belt.Slot slot : Belt.Slot.values()) {
			roll(random, belts, BeltCatalog.all().stream().filter(belt -> belt.slot() == slot && Rewards.has(belt.reward())).toList(), Belt::clash,
				BeltsModule.MAX);
		}
		List<BuddyModule.Choice> buddies = new ArrayList<>();
		String buddy = one(random, BuddyCatalog.all().stream().filter(b -> Rewards.has(b.reward())).toList(), Hat::id);
		if (!buddy.isEmpty()) {
			buddies.add(new BuddyModule.Choice(buddy, BuddyModule.Place.values()[random.nextInt(BuddyModule.Place.values().length)]));
		}
		List<String> capes = new ArrayList<>();
		for (String builtin : List.of("neon", "prism")) {
			if (Rewards.capeUnlocked(builtin)) {
				capes.add("builtin:" + builtin);
			}
		}
		Path launcher = CapeLibrary.launcherDir();
		if (launcher != null) {
			for (CapeLibrary.OwnCape own : CapeLibrary.ownCapes(launcher)) {
				OfficialCapes.Cape official = OfficialCapes.byOwnId(own.id());
				capes.add(official == null ? "own:" + own.id() : "official:" + official.id());
			}
		}
		Look now = Wearing.now();
		return new Look(one(random, capes, key -> key), hats.stream().map(Hat::id).toList(), belts.stream().map(Belt::id).toList(),
			one(random, WingsCatalog.all().stream().filter(w -> Rewards.has(w.reward())).toList(), Wings::id),
			one(random, ShieldCatalog.available().stream().filter(s -> Rewards.has(s.reward())).toList(), ShieldCatalog.Shield::id),
			buddies, now.miniMe(), now.miniMePlace());
	}

	private static <T> void roll(Random random, List<T> worn, List<T> choices, BiPredicate<T, T> clash, int max) {
		List<T> free = choices.stream().filter(choice -> worn.stream().noneMatch(other -> clash.test(other, choice))).toList();
		if (!free.isEmpty() && worn.size() < max && random.nextDouble() < FILLED) {
			worn.add(free.get(random.nextInt(free.size())));
		}
	}

	private static <T> String one(Random random, List<T> choices, Function<T, String> id) {
		return choices.isEmpty() || random.nextDouble() >= FILLED ? "" : id.apply(choices.get(random.nextInt(choices.size())));
	}
}
