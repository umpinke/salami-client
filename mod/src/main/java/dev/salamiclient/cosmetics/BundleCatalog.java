package dev.salamiclient.cosmetics;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import org.jetbrains.annotations.Nullable;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Bundles: Sets aus Cosmetics, die es nur eine Zeit lang (oder mit {@code always} immer) zu verdienen gibt. Verdient (Spielzeit) und
 * abgeholt werden sie im Launcher (Shop → Bundles) – das Spiel braucht die Liste nur, um bei einem
 * gesperrten Teil zu sagen, woher es kommt. Sie kommt vom Salami-Server ({@code GET /v1/bundles/catalog},
 * Format in {@code server/capes/bundles.mjs}); ohne Verbindung ist sie leer.
 */
public final class BundleCatalog {
	/** Wie auf dem Server ({@code MAX_BUNDLES}). */
	private static final int MAX_BUNDLES = 32;
	private static final float MAX_MINUTES = 60_000f;
	private static final long DAY_MS = 24 * 60 * 60_000L;
	/** Belohnung der Weihnachts-Quest: die gibt es nicht aus einem Bundle. */
	static final String XMAS = "xmas2026";
	/** So beginnen die Belohnungen aus dem Punkte-Shop. */
	static final String SHOP = "shop_";
	private static final RemoteCatalog<Bundle> CATALOG =
		new RemoteCatalog<>("bundles", "Bundle", MAX_BUNDLES, null, true, BundleCatalog::parse, Bundle::id);

	/** Eine Etappe: nach so vielen Minuten Spielzeit gibt es die Belohnung. */
	public record Item(String reward, int minutes) {}

	/** Wo ein Bundle gerade steht – in der Reihenfolge, in der es für den Spieler zählt. */
	public enum Phase {
		/** Spielzeit zählt. */
		RUNNING,
		/** Spielzeit zählt nicht mehr, Erspieltes lässt sich noch abholen. */
		CLAIM,
		UPCOMING,
		OVER
	}

	/** Ein Bundle; Zeitpunkte in Millisekunden. {@code always}: ohne Ende, eine Restzeit wird nicht gezeigt. */
	public record Bundle(String id, Map<String, String> names, long startsAt, long endsAt, long claimEndsAt, boolean always, List<Item> items) {
		/** Anzeigename in der Sprache des Spiels, sonst englisch. */
		public String displayName() {
			return CatalogEntry.displayName(names, id);
		}

		public Phase phase(long now) {
			return now < startsAt ? Phase.UPCOMING : now < endsAt ? Phase.RUNNING : now < claimEndsAt ? Phase.CLAIM : Phase.OVER;
		}

		/** Wie lange die Spielzeit noch zählt: „noch 9 Tage“ oder „Immer verfügbar“. */
		public Component remaining() {
			return always ? Component.translatable("salami.cosmetics.bundle.always") : timeLeft(endsAt);
		}
	}

	private record Source(Bundle bundle, Item item, Phase phase) {}

	private BundleCatalog() {}

	private static Bundle parse(JsonObject json) {
		String id = CatalogEntry.id(json);
		Map<String, String> names = CatalogEntry.names(json, id);
		long startsAt = time(json, "startsAt", id);
		long endsAt = time(json, "endsAt", id);
		long claimEndsAt = time(json, "claimEndsAt", id);
		boolean always = json.has("always") && json.get("always").isJsonPrimitive() && json.get("always").getAsBoolean();
		List<Item> items = new ArrayList<>();
		// "more": weitere Teile großer Bundles; ältere Launcher lesen nur die ersten 12 in "items"
		for (String key : List.of("items", "more")) {
			if (!json.has(key)) {
				continue;
			}
			for (JsonElement element : json.getAsJsonArray(key)) {
				JsonObject item = element.getAsJsonObject();
				String reward = CatalogEntry.reward(item, id);
				if (reward == null) {
					throw new IllegalArgumentException(id + ": Teil ohne reward");
				}
				items.add(new Item(reward, Math.round(CatalogEntry.number(item.get("minutes"), 1f, MAX_MINUTES, id + ": minutes"))));
			}
		}
		if (items.isEmpty()) {
			throw new IllegalArgumentException(id + ": items fehlt");
		}
		items.sort(Comparator.comparingInt(Item::minutes));
		return new Bundle(id, names, startsAt, endsAt, claimEndsAt, always, List.copyOf(items));
	}

	private static long time(JsonObject json, String key, String id) {
		String raw = CatalogEntry.string(json, key);
		if (raw == null) {
			throw new IllegalArgumentException(id + ": " + key + " fehlt");
		}
		return Instant.parse(raw).toEpochMilli();
	}

	/** Das Bundle, das gerade läuft, oder {@code null}. Eins auf Zeit geht vor: das ohne Ende läuft nicht weg. */
	public static @Nullable Bundle running() {
		long now = System.currentTimeMillis();
		Bundle always = null;
		for (Bundle bundle : CATALOG.all()) {
			if (bundle.phase(now) == Phase.RUNNING) {
				if (!bundle.always()) {
					return bundle;
				}
				always = always == null ? bundle : always;
			}
		}
		return always;
	}

	/** Woher es die Belohnung gibt; stünde sie in mehreren Bundles, zählt das nächstliegende. */
	private static @Nullable Source source(String reward) {
		long now = System.currentTimeMillis();
		Source best = null;
		for (Bundle bundle : CATALOG.all()) {
			for (Item item : bundle.items()) {
				if (item.reward().equals(reward)) {
					Phase phase = bundle.phase(now);
					if (best == null || phase.compareTo(best.phase()) < 0) {
						best = new Source(bundle, item, phase);
					}
				}
			}
		}
		return best;
	}

	/** Aus welchem Bundle es eine Belohnung gibt, nach wie viel Spielzeit und wo das Bundle gerade steht. */
	public record Offer(Bundle bundle, int minutes, Phase phase) {}

	/** {@code null}, wenn die Belohnung in keinem Bundle steht. */
	public static @Nullable Offer offer(String reward) {
		Source source = source(reward);
		return source == null ? null : new Offer(source.bundle(), source.item().minutes(), source.phase());
	}

	/** Warum etwas mit dieser Belohnung noch gesperrt ist und wie man daran kommt. */
	public static Component lockedHint(String reward) {
		Source source = source(reward);
		if (source == null) {
			return Component.translatable(reward.equals(XMAS) ? "salami.cosmetics.locked"
				: reward.startsWith(SHOP) ? "salami.cosmetics.locked_shop" : "salami.cosmetics.locked_bundle");
		}
		String name = source.bundle().displayName();
		return switch (source.phase()) {
			case RUNNING -> Component.translatable("salami.cosmetics.bundle.open", name, playtime(source.item().minutes()),
				source.bundle().remaining());
			case CLAIM -> Component.translatable("salami.cosmetics.bundle.claim", name, timeLeft(source.bundle().claimEndsAt()));
			case UPCOMING -> Component.translatable("salami.cosmetics.bundle.upcoming", name, date(source.bundle().startsAt()));
			case OVER -> Component.translatable("salami.cosmetics.bundle.over", name);
		};
	}

	/** Kennzeichen auf der Kachel: der Name des Bundles, sonst „Quest-Belohnung“ bzw. „Gesperrt“. */
	public static String lockedBadge(String reward) {
		Source source = source(reward);
		return source != null ? source.bundle().displayName()
			: I18n.get(reward.equals(XMAS) ? "salami.cosmetics.locked_badge"
				: reward.startsWith(SHOP) ? "salami.cosmetics.locked_badge_shop" : "salami.cosmetics.locked_badge_bundle");
	}

	/** „noch 9 Tage“, am letzten Tag „letzter Tag“. */
	public static Component timeLeft(long until) {
		long days = (until - System.currentTimeMillis()) / DAY_MS;
		return days < 1 ? Component.translatable("salami.cosmetics.bundle.last_day")
			: counted("salami.cosmetics.bundle.days", (int) days);
	}

	private static Component playtime(int minutes) {
		return minutes % 60 == 0 ? counted("salami.cosmetics.bundle.hours", minutes / 60)
			: counted("salami.cosmetics.bundle.minutes", minutes);
	}

	/** Einzahl steht unter {@code <key>_one}. */
	private static Component counted(String key, int count) {
		return count == 1 ? Component.translatable(key + "_one") : Component.translatable(key, count);
	}

	static String date(long at) {
		return DateTimeFormatter.ofPattern(I18n.get("salami.cosmetics.bundle.date"), Locale.ENGLISH)
			.withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(at));
	}

	/** Zählt hoch, wenn sich die Liste ändert. */
	public static int revision() {
		return CATALOG.revision();
	}

	/** Alle Bundles (leer ohne Server). */
	public static List<Bundle> all() {
		return CATALOG.all();
	}

	/** Katalog vom Server übernehmen (auch für Gametests). */
	public static boolean applyRemote(JsonObject root) {
		return CATALOG.applyRemote(root);
	}

	/** Zurück zur leeren Liste (Gametests). */
	public static void clearRemote() {
		CATALOG.clearRemote();
	}

	/** Bald neu laden: der Server hat eine Änderung gemeldet. */
	public static void refreshSoon() {
		CATALOG.refreshSoon();
	}

	public static void tick(Minecraft mc) {
		CATALOG.tick(mc);
	}
}
