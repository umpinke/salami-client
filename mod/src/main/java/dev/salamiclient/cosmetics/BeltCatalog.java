package dev.salamiclient.cosmetics;

import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Alle Gürtel, die es gerade gibt (Cosmetics → Gürtel). Die Liste kommt vom Salami-Server
 * ({@code GET /v1/belts/catalog}), damit neue Gürtel ohne Update bei allen ankommen; ohne Verbindung –
 * oder bei einem älteren Server, der Gürtel noch nicht kennt – gilt die Kopie aus der Mod
 * ({@code assets/salami/belts.json} – beim Bauen aus {@code server/capes/belts.json} genommen).
 */
public final class BeltCatalog {
	/** Wie auf dem Server ({@code MAX_BELTS}). */
	private static final int MAX_BELTS = 128;
	private static final RemoteCatalog<Belt> CATALOG =
		new RemoteCatalog<>("belts", "Gürtel", MAX_BELTS, "/assets/salami/belts.json", false, Belt::parse, Belt::id);

	private BeltCatalog() {}

	/** Alle Gürtel in Anzeige-Reihenfolge. */
	public static List<Belt> all() {
		return CATALOG.all();
	}

	/** Gürtel zu einem Namen ({@code katana}) oder {@code null}, wenn es ihn (noch) nicht gibt. */
	public static @Nullable Belt get(@Nullable String id) {
		return CATALOG.get(id);
	}

	/** Zählt hoch, wenn sich die Liste ändert – das Menü baut sich dann neu auf. */
	public static int revision() {
		return CATALOG.revision();
	}

	/** Katalog vom Server übernehmen (auch für Gametests). */
	public static boolean applyRemote(JsonObject root) {
		return CATALOG.applyRemote(root);
	}

	/** Zurück zu den mitgelieferten Gürteln (Gametests). */
	public static void clearRemote() {
		CATALOG.clearRemote();
	}

	/** Bald neu laden: der Server hat eine Änderung gemeldet oder jemand trägt einen unbekannten Gürtel. */
	public static void refreshSoon() {
		CATALOG.refreshSoon();
	}

	public static void tick(Minecraft mc) {
		CATALOG.tick(mc);
	}
}
