package dev.salamiclient.cosmetics;

import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.emotes.EmoteCatalog;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

/**
 * Alle Cosmetics-Kataloge, die vom Salami-Server kommen: Emotes, Hüte, Buddys, Gürtel, Flügel, Schilde, Bundles, Punkte-Shop und
 * offizielle Capes. Neues in einem davon braucht kein Update – der Server meldet die Änderung, das Spiel lädt die Liste neu.
 */
public final class Catalogs {
	private Catalogs() {}

	/** Jeden Client-Tick: lädt Kataloge, wenn es Zeit ist. */
	public static void tick(Minecraft mc) {
		EmoteCatalog.tick(mc);
		HatCatalog.tick(mc);
		BuddyCatalog.tick(mc);
		BeltCatalog.tick(mc);
		WingsCatalog.tick(mc);
		ShieldCatalog.tick(mc);
		BundleCatalog.tick(mc);
		ShopCatalog.tick(mc);
		OfficialCapes.tick(mc);
	}

	/**
	 * Der Server hat eine Änderung gemeldet: {@code emotes}, {@code hats}, {@code buddies}, {@code belts},
	 * {@code wings}, {@code shields}, {@code bundles}, {@code shop} oder {@code capes} – bei {@code null} (unbekannt, oder die Verbindung war unterbrochen) alle neu laden.
	 */
	public static void refreshSoon(@Nullable String kind) {
		if (kind == null || kind.equals("emotes")) {
			EmoteCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("hats")) {
			HatCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("buddies")) {
			BuddyCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("belts")) {
			BeltCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("wings")) {
			WingsCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("shields")) {
			ShieldCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("bundles")) {
			BundleCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("shop")) {
			ShopCatalog.refreshSoon();
		}
		if (kind == null || kind.equals("capes")) {
			OfficialCapes.refreshSoon();
		}
	}
}
