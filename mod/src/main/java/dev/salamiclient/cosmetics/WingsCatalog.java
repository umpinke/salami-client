package dev.salamiclient.cosmetics;

import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Alle Flügel, die es gerade gibt (Cosmetics → Flügel). Die Liste kommt vom Salami-Server
 * ({@code GET /v1/wings/catalog}), damit neue Flügel ohne Update bei allen ankommen; ohne Verbindung –
 * oder bei einem älteren Server, der Flügel noch nicht kennt – gilt die Kopie aus der Mod
 * ({@code assets/salami/wings.json} – beim Bauen aus {@code server/capes/wings.json} genommen).
 */
public final class WingsCatalog {
	/** Wie auf dem Server ({@code MAX_WINGS}). */
	private static final int MAX_WINGS = 128;
	private static final RemoteCatalog<Wings> CATALOG =
		new RemoteCatalog<>("wings", "Flügel", MAX_WINGS, "/assets/salami/wings.json", false, Wings::parse, Wings::id);

	private WingsCatalog() {}

	/** Alle Flügel in Anzeige-Reihenfolge. */
	public static List<Wings> all() {
		return CATALOG.all();
	}

	/** Flügel zu einem Namen ({@code cloud_wings}) oder {@code null}, wenn es sie (noch) nicht gibt. */
	public static @Nullable Wings get(@Nullable String id) {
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

	/** Zurück zu den mitgelieferten Flügeln (Gametests). */
	public static void clearRemote() {
		CATALOG.clearRemote();
	}

	/** Bald neu laden: der Server hat eine Änderung gemeldet oder jemand trägt unbekannte Flügel. */
	public static void refreshSoon() {
		CATALOG.refreshSoon();
	}

	public static void tick(Minecraft mc) {
		CATALOG.tick(mc);
	}
}
