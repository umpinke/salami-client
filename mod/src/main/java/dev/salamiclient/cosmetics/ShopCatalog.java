package dev.salamiclient.cosmetics;

import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

/**
 * Preise im Punkte-Shop ({@code GET /v1/shop/catalog}, Format in {@code server/capes/shop.mjs}). Gekauft wird im Launcher
 * oder in der Salami-App; das Spiel nennt bei einem gesperrten Teil nur den Preis. Ohne Verbindung ist die Liste leer.
 */
public final class ShopCatalog {
	private static final int MAX = 200;
	private static final float MAX_PRICE = 1_000_000f;
	private static final RemoteCatalog<Offer> CATALOG = new RemoteCatalog<>("shop", "Shop-Teil", MAX, null, true, ShopCatalog::parse, Offer::reward);

	/** Ein Angebot: Belohnung und Preis in Salami-Punkten. */
	public record Offer(String reward, int price) {}

	private ShopCatalog() {}

	private static Offer parse(JsonObject json) {
		String reward = CatalogEntry.reward(json, "shop");
		if (reward == null) {
			throw new IllegalArgumentException("Angebot ohne reward");
		}
		return new Offer(reward, Math.round(CatalogEntry.number(json.get("price"), 1f, MAX_PRICE, reward + ": price")));
	}

	/** Preis der Belohnung in Punkten; 0, wenn sie nicht im Shop steht oder die Liste fehlt. */
	public static int price(@Nullable String reward) {
		Offer offer = CATALOG.get(reward);
		return offer == null ? 0 : offer.price();
	}

	public static int revision() {
		return CATALOG.revision();
	}

	public static boolean applyRemote(JsonObject root) {
		return CATALOG.applyRemote(root);
	}

	public static void clearRemote() {
		CATALOG.clearRemote();
	}

	public static void refreshSoon() {
		CATALOG.refreshSoon();
	}

	public static void tick(Minecraft mc) {
		CATALOG.tick(mc);
	}
}
