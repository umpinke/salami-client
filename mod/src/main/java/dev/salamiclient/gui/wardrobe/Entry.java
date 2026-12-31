package dev.salamiclient.gui.wardrobe;

import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.CapePictures;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Unlock;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Outfit;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.cosmetics.outfits.Wearing;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.CosmeticsScreen.Tab;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.CapesModule;
import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Ein Teil in der Garderobe: Kachel-Schlüssel ({@code hat:beanie}, {@code own:<id>}, {@code outfit:<id>} …), Bereich, Name,
 * die Belohnung, die es braucht, und das Teil selbst (Cape: sein Schlüssel).
 */
public record Entry(String key, Tab tab, String name, @Nullable String reward, Object part) {
	public boolean locked() {
		return !Rewards.has(reward);
	}

	public String id() {
		return key.substring(key.indexOf(':') + 1);
	}

	public @Nullable Unlock unlock() {
		return locked() ? Unlock.of(reward) : null;
	}

	// ------------------------------------------------------------------ Bereiche

	/** Alle Teile eines Bereichs in der Reihenfolge des Katalogs; Emotes mit den gesperrten am Ende. */
	public static List<Entry> of(Tab tab) {
		List<Entry> all = new ArrayList<>();
		switch (tab) {
			case OUTFITS -> {
				for (Outfit outfit : Outfits.all()) {
					all.add(new Entry("outfit:" + outfit.id(), tab, outfit.name(), null, outfit));
				}
			}
			case CAPES -> capes(all);
			case HATS -> {
				for (Hat hat : HatCatalog.all()) {
					if (!BuddyCatalog.isBuddy(hat.id())) { // Buddys stehen als Hut nur noch für ältere Versionen im Katalog
						all.add(new Entry("hat:" + hat.id(), tab, hat.displayName(), hat.reward(), hat));
					}
				}
			}
			case BELTS -> {
				for (Belt belt : BeltCatalog.all()) {
					all.add(new Entry("belt:" + belt.id(), tab, belt.displayName(), belt.reward(), belt));
				}
			}
			case WINGS -> {
				for (Wings wings : WingsCatalog.all()) {
					all.add(new Entry("wings:" + wings.id(), tab, wings.displayName(), wings.reward(), wings));
				}
			}
			case SHIELDS -> {
				for (ShieldCatalog.Shield shield : ShieldCatalog.available()) {
					all.add(new Entry("shield:" + shield.id(), tab, shield.displayName(), shield.reward(), shield));
				}
			}
			case BUDDIES -> {
				for (Hat buddy : BuddyCatalog.all()) {
					all.add(new Entry("buddy:" + buddy.id(), tab, buddy.displayName(), buddy.reward(), buddy));
				}
			}
			case EMOTES -> {
				for (Emote emote : EmoteWheel.all()) {
					all.add(new Entry("emote:" + emote.id(), tab, emote.displayName(), emote.reward(), emote));
				}
			}
			case MINIME -> {
				// kein Teil: ein Name und ein Platz
			}
		}
		return all;
	}

	private static void capes(List<Entry> all) {
		Path dir = CapeLibrary.launcherDir();
		if (dir != null) {
			for (CapeLibrary.OwnCape own : CapeLibrary.ownCapes(dir)) {
				if (OfficialCapes.byOwnId(own.id()) == null) { // ein geholtes offizielles steht schon unter Offiziell
					all.add(new Entry("own:" + own.id(), Tab.CAPES, own.name(), null, "own:" + own.id()));
				}
			}
		} else if (Files.isRegularFile(CapesModule.customCapeFile())) {
			all.add(new Entry("custom", Tab.CAPES, I18n.get("salami.module.capes.setting.cape.custom"), null, "custom"));
		}
		for (OfficialCapes.Cape official : OfficialCapes.all()) {
			all.add(new Entry("official:" + official.id(), Tab.CAPES, withoutMaker(official.displayName()), null, "official:" + official.id()));
		}
		for (CapesModule.Cape builtin : CapesModule.Cape.values()) {
			if (builtin != CapesModule.Cape.LAUNCHER && builtin != CapesModule.Cape.CUSTOM && builtin != CapesModule.Cape.NONE) {
				String name = builtin.name().toLowerCase(Locale.ROOT);
				all.add(new Entry("builtin:" + name, Tab.CAPES, I18n.get("salami.module.capes.setting.cape." + name), Rewards.capeReward(name), "builtin:" + name));
			}
		}
	}

	/** „Monster (von ZockerBS)“: Der Zusatz steht auf der Karte in der zweiten Zeile. */
	private static String withoutMaker(String name) {
		int at = name.endsWith(")") ? name.lastIndexOf(" (") : -1;
		return at > 0 ? name.substring(0, at) : name;
	}

	private @Nullable String maker() {
		OfficialCapes.Cape official = key.startsWith("official:") ? OfficialCapes.get(id()) : null;
		if (official == null || official.displayName().equals(name) || official.displayName().length() < name.length() + 4) {
			return null;
		}
		String maker = official.displayName().substring(name.length() + 2, official.displayName().length() - 1);
		return maker.substring(0, 1).toUpperCase(Locale.ROOT) + maker.substring(1);
	}

	/** Eigenes Bild, kein offizielles oder mitgeliefertes Cape. */
	public boolean ownCape() {
		return key.startsWith("own:") || key.equals("custom");
	}

	// ------------------------------------------------------------------ Zustand

	public boolean worn(Look now) {
		return switch (tab) {
			case OUTFITS -> {
				Outfit active = Outfits.active();
				yield active != null && active.id().equals(id());
			}
			case CAPES -> now.cape().equals(key);
			case HATS -> now.hats().contains(id());
			case BELTS -> now.belts().contains(id());
			case WINGS -> now.wings().equals(id());
			case SHIELDS -> now.shield().equals(id());
			case BUDDIES -> now.buddies().stream().anyMatch(choice -> choice.id().equals(id()));
			case MINIME, EMOTES -> false;
		};
	}

	/** Wie viele Teile dieses Bereichs du trägst. */
	public static int count(Tab tab, Look now) {
		return switch (tab) {
			case CAPES -> now.cape().isEmpty() ? 0 : 1;
			case HATS -> now.hats().size();
			case BELTS -> now.belts().size();
			case WINGS -> now.wings().isEmpty() ? 0 : 1;
			case SHIELDS -> now.shield().isEmpty() ? 0 : 1;
			case BUDDIES -> now.buddies().size();
			case MINIME -> now.miniMe().isEmpty() ? 0 : 1;
			case OUTFITS, EMOTES -> 0;
		};
	}

	/** Fehlende Teile eines Outfits. */
	public Wearing.Split split() {
		return Outfits.split((Outfit) part);
	}

	/** Eigenes Cape, das noch geprüft wird. */
	public boolean waiting() {
		return ownCape() && CapePictures.waiting(key);
	}

	// ------------------------------------------------------------------ Texte

	/** Name auf der Karte: Buddys im eigenen Bereich ohne „-Kumpel“. */
	public String shortName(boolean searching) {
		return tab == Tab.BUDDIES && !searching ? CosmeticsScreen.buddyName((Hat) part) : name;
	}

	/** „Hut“, „Flügel“, „Emote“ … */
	public String kind() {
		return I18n.get("salami.cosmetics.kind." + tab.name().toLowerCase(Locale.ROOT));
	}

	/** Zweite Zeile der Karte ohne die Bedingung gesperrter Teile. */
	public String detail(Look now, boolean searching) {
		if (tab == Tab.OUTFITS) {
			int missing = split().missing().size();
			String text = missing == 0 ? OutfitBar.parts(((Outfit) part).look().count())
				: I18n.get(missing == 1 ? "salami.outfits.missing_one" : "salami.outfits.missing_many", missing);
			return searching && missing == 0 ? kind() : text;
		}
		if (ownCape()) {
			boolean refused = CapePictures.refused(key);
			if (refused || CapePictures.waiting(key)) {
				return I18n.get(refused ? "salami.cosmetics.cape.refused" : "salami.cosmetics.cape.waiting");
			}
		}
		if (searching) {
			return kind();
		}
		return switch (tab) {
			case HATS -> I18n.get("salami.cosmetics.slot." + (((Hat) part).anchor() == Hat.Anchor.HEAD ? ((Hat) part).slot() : Hat.Slot.TOP).name().toLowerCase(Locale.ROOT));
			case BELTS -> I18n.get("salami.cosmetics.slot." + ((Belt) part).slot().name().toLowerCase(Locale.ROOT));
			case CAPES -> maker() != null ? maker() : I18n.get(ownCape() ? "salami.cosmetics.own_badge" : "salami.cosmetics.for_all");
			case BUDDIES -> now.buddies().stream().filter(choice -> choice.id().equals(id())).findFirst().map(choice -> place(choice.place()))
				.orElseGet(() -> I18n.get("salami.cosmetics.yours"));
			default -> I18n.get("salami.cosmetics.yours");
		};
	}

	/** Kurzer Name eines Platzes: „Hand“, „Läuft mit“. */
	public static String place(BuddyModule.Place place) {
		return I18n.get("salami.cosmetics.place." + place.name().toLowerCase(Locale.ROOT));
	}

	/** Steht die zweite Zeile in der Warnfarbe? */
	public boolean warns() {
		return tab == Tab.OUTFITS ? !split().missing().isEmpty() : ownCape() && (waiting() || CapePictures.refused(key));
	}

	/** Gleicher Ausdruck wie im Launcher: Groß- und Kleinschreibung egal. */
	public boolean matches(String search) {
		return name.toLowerCase(Locale.ROOT).contains(search) || maker() != null && maker().toLowerCase(Locale.ROOT).contains(search);
	}
}
