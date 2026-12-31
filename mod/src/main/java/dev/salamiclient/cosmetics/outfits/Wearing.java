package dev.salamiclient.cosmetics.outfits;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.art.CapeDesigns;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.module.Module;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.WingsModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.function.Consumer;

/**
 * Was der Spieler gerade trägt, über alle Cosmetics-Module hinweg: ablesen ({@link #now}) und auf einmal anlegen
 * ({@link #put}). Gesperrtes und Fehlendes legt es nie an. Nur im Client-Thread.
 */
public final class Wearing {
	/** So lange gilt eine gelesene Cape-Auswahl – sie steht in einer Datei, die auch der Launcher schreibt. */
	private static final long CAPE_MS = 1_000L;
	private static String cape = "";
	private static long capeReadAt;
	/** Zählt hoch, wenn eine neue Cape-Wahl eine noch ladende überholt. */
	private static int capeChoice;

	private Wearing() {}

	/** Die Cape-Auswahl neu lesen. */
	public static void refresh() {
		capeReadAt = 0;
	}

	/** Das angelegte Cape als Kachel-Schlüssel ({@code builtin:neon}, {@code official:frost}, {@code own:<id>} …) oder leer. */
	public static String cape() {
		long now = System.currentTimeMillis();
		if (now - capeReadAt > CAPE_MS || now < capeReadAt) {
			cape = readCape();
			capeReadAt = now;
		}
		return cape;
	}

	private static String readCape() {
		CapesModule module = CapesModule.instance();
		if (module == null || !module.isEnabled()) {
			return "";
		}
		return switch (module.mode()) {
			case LAUNCHER -> {
				Path dir = CapeLibrary.launcherDir();
				if (dir == null) {
					String fromStart = System.getProperty("salami.cape");
					yield fromStart == null || fromStart.isBlank() ? "builtin:neon" : fromStart.equals("none") ? ""
						: fromStart.startsWith("builtin:") ? CapeDesigns.currentSelection(fromStart) : "launcher";
				}
				String selected = CapeLibrary.selected(dir);
				OfficialCapes.Cape official = OfficialCapes.byOwnId(selected);
				yield selected == null ? "" : selected.startsWith("builtin:") ? selected
					: official != null ? "official:" + official.id() : "own:" + selected;
			}
			case CUSTOM -> "custom";
			case NONE -> "";
			default -> "builtin:" + module.mode().name().toLowerCase(Locale.ROOT);
		};
	}

	/** Alles, was der Spieler jetzt trägt. */
	public static Look now() {
		WingsModule wings = WingsModule.instance();
		Wings wornWings = wings == null || !wings.isEnabled() ? null : wings.worn();
		String shield = ShieldsModule.sharedShield();
		MiniMeModule.Wish mini = MiniMeModule.own();
		return new Look(cape(), HatsModule.sharedHats(), BeltsModule.sharedBelts(), wornWings == null ? "" : wornWings.id(),
			shield == null ? "" : shield,
			BuddyModule.ownAll().stream().map(wish -> new BuddyModule.Choice(wish.buddy().id(), wish.place())).toList(),
			mini == null ? "" : mini.name(), mini == null ? "" : mini.place().name().toLowerCase(Locale.ROOT));
	}

	// ------------------------------------------------------------------ Was davon geht

	/** Welche Teile der Spieler davon tragen kann, und die Namen der übrigen. */
	public record Split(Look available, List<String> missing, List<String> missingRewards) {}

	/** Trennt, was da und freigeschaltet ist, von dem, was fehlt. */
	public static Split split(Look look) {
		List<String> missing = new ArrayList<>();
		List<String> rewards = new ArrayList<>();
		List<String> hats = new ArrayList<>();
		for (String id : look.hats()) {
			Hat hat = HatCatalog.get(id);
			if (has(hat == null ? null : hat.displayName(), hat == null ? null : hat.reward(), id, missing, rewards)) {
				hats.add(id);
			}
		}
		List<String> belts = new ArrayList<>();
		for (String id : look.belts()) {
			Belt belt = BeltCatalog.get(id);
			if (has(belt == null ? null : belt.displayName(), belt == null ? null : belt.reward(), id, missing, rewards)) {
				belts.add(id);
			}
		}
		Wings wings = WingsCatalog.get(look.wings());
		boolean flies = !look.wings().isEmpty()
			&& has(wings == null ? null : wings.displayName(), wings == null ? null : wings.reward(), look.wings(), missing, rewards);
		ShieldCatalog.Shield shield = ShieldCatalog.get(look.shield());
		boolean shielded = !look.shield().isEmpty() && has(shield == null || shield.exclusive() ? null : shield.displayName(),
			shield == null ? null : shield.reward(), look.shield(), missing, rewards);
		List<BuddyModule.Choice> buddies = new ArrayList<>();
		for (BuddyModule.Choice choice : look.buddies()) {
			Hat buddy = BuddyCatalog.get(choice.id());
			if (has(buddy == null ? null : buddy.displayName(), buddy == null ? null : buddy.reward(), choice.id(), missing, rewards)) {
				buddies.add(choice);
			}
		}
		// ein geholtes offizielles Cape liegt bei den eigenen; offline gespeichert heißt es noch so
		OfficialCapes.Cape adopted = look.cape().startsWith("own:") ? OfficialCapes.byOwnId(look.cape().substring(4)) : null;
		String wanted = adopted == null ? look.cape() : "official:" + adopted.id();
		boolean cape = !wanted.isEmpty() && hasCape(wanted);
		if (!wanted.isEmpty() && !cape) {
			missing.add(I18n.get("salami.cosmetics.kind.capes"));
			rewards.add(wanted.startsWith("builtin:") ? Rewards.capeReward(wanted.substring(8)) : null);
		}
		return new Split(new Look(cape ? wanted : "", hats, belts, flies ? look.wings() : "", shielded ? look.shield() : "", buddies,
			look.miniMe(), look.miniMePlace()), missing, rewards);
	}

	private static boolean has(@Nullable String name, @Nullable String reward, String id, List<String> missing, List<String> rewards) {
		if (name != null && Rewards.has(reward)) {
			return true;
		}
		missing.add(name == null ? id.replace('_', ' ') : name);
		rewards.add(name == null ? null : reward);
		return false;
	}

	private static boolean hasCape(String key) {
		Path dir = CapeLibrary.launcherDir();
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("builtin:")) {
			return Rewards.capeUnlocked(id) && CapeDesigns.byName(id) != null;
		}
		if (key.startsWith("official:")) {
			return OfficialCapes.get(id) != null;
		}
		if (key.startsWith("own:")) {
			return dir != null && CapeLibrary.ownCapes(dir).stream().anyMatch(own -> own.id().equals(id));
		}
		return key.equals("custom") ? Files.isRegularFile(CapesModule.customCapeFile()) : dir == null;
	}

	// ------------------------------------------------------------------ Anlegen

	/**
	 * Genau das tragen, soweit es geht; was fehlt, bleibt weg.
	 *
	 * @param failed bekommt einen Übersetzungsschlüssel, wenn das Cape nicht angelegt werden konnte (auch später)
	 * @return was der Spieler jetzt trägt und was fehlt
	 */
	public static Split put(Look look, Consumer<String> failed) {
		Split split = split(look);
		Look worn = split.available();
		HatsModule hats = HatsModule.instance();
		if (hats != null) {
			on(hats, !worn.hats().isEmpty());
			hats.select(worn.hats());
		}
		BeltsModule belts = BeltsModule.instance();
		if (belts != null) {
			on(belts, !worn.belts().isEmpty());
			belts.select(worn.belts());
		}
		WingsModule wings = WingsModule.instance();
		if (wings != null) {
			on(wings, !worn.wings().isEmpty());
			wings.choose(worn.wings());
		}
		ShieldsModule shields = ShieldsModule.instance();
		if (shields != null) {
			on(shields, !worn.shield().isEmpty());
			shields.choose(worn.shield());
		}
		BuddyModule buddies = BuddyModule.instance();
		if (buddies != null) {
			on(buddies, !worn.buddies().isEmpty());
			buddies.select(worn.buddies());
		}
		MiniMeModule mini = MiniMeModule.instance();
		if (mini != null) {
			MiniMeModule.Place place = MiniMeModule.Place.NONE;
			for (MiniMeModule.Place possible : MiniMeModule.Place.values()) {
				place = possible.name().toLowerCase(Locale.ROOT).equals(worn.miniMePlace()) ? possible : place;
			}
			if (!worn.miniMe().isEmpty() && place != MiniMeModule.Place.NONE) {
				on(mini, true);
				mini.setName(worn.miniMe());
				MiniMeSkins.state(worn.miniMe()); // Skin laden
			}
			mini.setPlace(place);
		}
		if (!worn.cape().equals(cape())) {
			cape(worn.cape(), failed, () -> {});
		}
		SalamiClient.get().config().markDirty();
		return split;
	}

	private static void on(Module module, boolean needed) {
		if (needed && !module.isEnabled()) {
			SalamiClient.get().modules().setEnabled(module, true);
		}
	}

	/**
	 * Cape anlegen; leer legt es ab. Mit Launcher wird dessen Auswahl geändert, damit beide dasselbe zeigen. Ein offizielles
	 * Cape wird beim ersten Mal erst zu den eigenen geholt: Der Server kennt das Bild schon, deshalb sehen es alle sofort.
	 *
	 * @param failed bekommt einen Übersetzungsschlüssel
	 * @param done   läuft, sobald es angelegt ist
	 */
	public static void cape(String key, Consumer<String> failed, Runnable done) {
		int choice = ++capeChoice;
		if (!key.startsWith("official:")) {
			select(key, failed, done);
			return;
		}
		OfficialCapes.Cape cape = OfficialCapes.get(key.substring("official:".length()));
		if (cape == null) {
			failed.accept("salami.cosmetics.official.error");
			return;
		}
		Path dir = CapeLibrary.launcherDir();
		String ownId = OfficialCapes.ownId(cape);
		if (dir != null && CapeLibrary.ownCapes(dir).stream().anyMatch(own -> own.id().equals(ownId))) {
			select("own:" + ownId, failed, done); // schon geholt
			return;
		}
		CompletableFuture<byte[]> download = OfficialCapes.download(cape);
		if (download == null) {
			failed.accept("salami.cosmetics.official.error");
			return;
		}
		download.whenComplete((png, error) -> Minecraft.getInstance().execute(() -> {
			if (error != null || png == null) {
				SalamiClient.LOG.warn("Offizielles Cape {} nicht geladen: {}", cape.id(), String.valueOf(error));
				failed.accept("salami.cosmetics.official.error");
				return;
			}
			try {
				if (dir != null) {
					CapeLibrary.adoptOfficial(dir, ownId, cape.displayName(), png);
				}
				if (choice != capeChoice) {
					return; // inzwischen etwas anderes gewählt
				}
				if (dir != null) {
					select("own:" + ownId, failed, done);
				} else {
					CapeLibrary.replaceCustom(png);
					select("custom", failed, done);
				}
			} catch (CapeLibrary.InvalidCapeException e) {
				failed.accept(e.getMessage());
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.warn("Offizielles Cape konnte nicht gespeichert werden: {}", e.toString());
				failed.accept("salami.cosmetics.error.save");
			}
		}));
	}

	private static void select(String key, Consumer<String> failed, Runnable done) {
		CapesModule module = CapesModule.instance();
		if (module == null) {
			return;
		}
		on(module, !key.isEmpty());
		Path dir = CapeLibrary.launcherDir();
		try {
			if (dir != null && !key.equals("custom")) {
				CapeLibrary.select(dir, key.isEmpty() ? null : key.startsWith("own:") ? key.substring(4) : key);
				module.choose(CapesModule.Cape.LAUNCHER);
			} else {
				module.choose(switch (key) {
					case "" -> CapesModule.Cape.NONE;
					case "custom" -> CapesModule.Cape.CUSTOM;
					case "launcher" -> CapesModule.Cape.LAUNCHER;
					default -> CapesModule.Cape.valueOf(key.substring("builtin:".length()).toUpperCase(Locale.ROOT));
				});
			}
			refresh();
			SalamiClient.get().config().markDirty();
			done.run();
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Cape konnte nicht angelegt werden: {}", e.toString());
			failed.accept("salami.cosmetics.error.save");
		}
	}
}
