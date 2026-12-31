package dev.salamiclient.cosmetics;

import net.minecraft.client.resources.language.I18n;
import org.jetbrains.annotations.Nullable;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * Wie man an ein gesperrtes Teil kommt, in den kurzen Texten des Cosmetics-Menüs. Wie viel Spielzeit oder Punkte der
 * Spieler schon hat, weiß nur der App-Server – hier steht, was insgesamt nötig ist.
 *
 * @param rank   Reihenfolge unter „Gesperrt“: was man gerade erspielen kann (das Kürzeste zuerst), dann der Punkte-Shop
 *               (das Günstigste zuerst), zuletzt, was es gerade nicht gibt
 * @param bundle kurzer Name des Bundles vor {@code brief} oder leer; er darf gekürzt werden
 * @param brief  zweite Zeile der Karte
 * @param hint   woher es kommt, für die Hinweiszeile
 * @param action was dafür zu tun ist, rechts in der Hinweiszeile
 */
public record Unlock(long rank, String bundle, String brief, String hint, String action) {
	private static final long GROUP = 10_000_000L;

	public static Unlock of(@Nullable String reward) {
		BundleCatalog.Offer offer = reward == null ? null : BundleCatalog.offer(reward);
		if (offer != null) {
			return fromBundle(offer);
		}
		if (reward != null && reward.startsWith(BundleCatalog.SHOP)) {
			int price = ShopCatalog.price(reward);
			String points = NumberFormat.getIntegerInstance(Locale.forLanguageTag(I18n.get("salami.unlock.number_locale"))).format(price);
			return price > 0
				? new Unlock(2 * GROUP + price, "", I18n.get("salami.unlock.points", points), I18n.get("salami.unlock.points_hint", points),
					I18n.get("salami.unlock.shop_action"))
				: new Unlock(3 * GROUP - 1, "", I18n.get("salami.cosmetics.locked_badge_shop"), I18n.get("salami.unlock.shop_hint"),
					I18n.get("salami.unlock.shop_action"));
		}
		if (BundleCatalog.XMAS.equals(reward)) {
			return new Unlock(3 * GROUP, "", I18n.get("salami.unlock.quest"), I18n.get("salami.unlock.quest_hint"), I18n.get("salami.unlock.quest_action"));
		}
		return new Unlock(5 * GROUP, "", I18n.get("salami.cosmetics.locked_badge_bundle"), I18n.get("salami.unlock.bundle_hint"), "");
	}

	private static Unlock fromBundle(BundleCatalog.Offer offer) {
		BundleCatalog.Bundle bundle = offer.bundle();
		int minutes = offer.minutes();
		String name = shortName(bundle.displayName());
		String from = I18n.get("salami.unlock.from", bundle.displayName());
		return switch (offer.phase()) {
			case RUNNING -> {
				String time = minutes % 60 == 0 ? I18n.get("salami.unlock.hours", minutes / 60) : minutes < 60 ? I18n.get("salami.unlock.minutes", minutes)
					: I18n.get("salami.unlock.hours", NumberFormat.getInstance(Locale.forLanguageTag(I18n.get("salami.unlock.number_locale"))).format(Math.round(minutes / 6F) / 10D));
				String left = bundle.always() ? "" : " · " + bundle.remaining().getString();
				yield new Unlock(minutes, name, time, from + left, I18n.get("salami.unlock.play", time));
			}
			case CLAIM -> new Unlock(GROUP + minutes, "", I18n.get("salami.unlock.claim"), from, I18n.get("salami.unlock.claim_action",
				BundleCatalog.timeLeft(bundle.claimEndsAt()).getString()));
			case UPCOMING -> new Unlock(3 * GROUP + minutes, name, I18n.get("salami.unlock.from_date", BundleCatalog.date(bundle.startsAt())), from,
				I18n.get("salami.unlock.upcoming", BundleCatalog.date(bundle.startsAt())));
			case OVER -> new Unlock(6 * GROUP, "", I18n.get("salami.unlock.over"), from, I18n.get("salami.unlock.over_action"));
		};
	}

	/** „Salami-Bundle“ → „Salami“, „Weihnachts-Bundle“ → „Xmas“: für die schmale zweite Zeile. */
	static String shortName(String name) {
		String core = name.replaceFirst("(?i)[- ]?bundle$", "").strip();
		return core.isEmpty() ? name : core.regionMatches(true, 0, "Weihnacht", 0, 9) || core.equalsIgnoreCase("Christmas") ? "Xmas" : core;
	}

	/** Kurz für die Suche, wo davor schon die Art steht: „3.000 Punkte“, „15 h“, „Vorbei“. */
	public String briefest() {
		return rank == 6 * GROUP ? I18n.get("salami.unlock.over_short") : brief;
	}
}
