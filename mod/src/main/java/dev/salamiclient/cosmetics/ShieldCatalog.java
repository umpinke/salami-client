package dev.salamiclient.cosmetics;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.util.List;
import java.util.Map;

/**
 * Alle Schilde (Cosmetics → Schilde): Bilder, die beim Träger statt des normalen Schildes zu sehen sind. Liste
 * und Bilder kommen vom Salami-Server ({@code GET /v1/shields/catalog}, Format in {@code server/capes/shields.mjs}),
 * ein neues Schild braucht kein Update. Ohne Verbindung – oder bei einem älteren Server – gibt es keine.
 */
public final class ShieldCatalog {
	/** Animation: Zahl der Bilder, Dauer eines Bildes und Stand des Streifens. */
	public record Anim(int frames, int ms, String version) {}

	/**
	 * Ein Schild. {@code version} ist der Stand seines Bildes; {@code exclusive} heißt, es gehört anderen –
	 * es wird an ihnen gezeichnet, steht aber nicht in deinem Menü.
	 */
	public record Shield(String id, Map<String, String> names, String version, boolean glow, boolean exclusive,
			@Nullable String reward, @Nullable Anim anim) {
		/** Anzeigename in der Sprache des Spiels, sonst englisch. */
		public String displayName() {
			return CatalogEntry.displayName(names, id);
		}
	}

	/** Wie auf dem Server ({@code MAX_SHIELDS}, {@code MAX_ANIM_FRAMES}). */
	private static final int MAX_SHIELDS = 64;
	private static final int MAX_FRAMES = 64;
	private static final RemoteCatalog<Shield> CATALOG =
		new RemoteCatalog<>("shields", "Schild", MAX_SHIELDS, null, true, ShieldCatalog::parse, Shield::id);

	private ShieldCatalog() {}

	private static Shield parse(JsonObject json) {
		String id = CatalogEntry.id(json);
		if (id.equals("none")) {
			throw new IllegalArgumentException("id \"none\" ist vergeben");
		}
		String version = CatalogEntry.string(json, "v");
		Anim anim = null;
		JsonElement raw = json.get("anim");
		if (raw != null && raw.isJsonObject()) {
			JsonObject values = raw.getAsJsonObject();
			String stripVersion = CatalogEntry.string(values, "v");
			anim = new Anim((int) CatalogEntry.number(values.get("frames"), 2, MAX_FRAMES, id + ": anim.frames"),
				(int) CatalogEntry.number(values.get("ms"), 20, 2000, id + ": anim.ms"), stripVersion == null ? "" : stripVersion);
		}
		return new Shield(id, CatalogEntry.names(json, id), version == null ? "" : version, flag(json, "glow"), flag(json, "exclusive"),
			CatalogEntry.reward(json, id), anim);
	}

	private static boolean flag(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() && value.getAsBoolean();
	}

	/** Alle Schilde in Anzeige-Reihenfolge, auch die, die anderen gehören. */
	public static List<Shield> all() {
		return CATALOG.all();
	}

	/** Was du selbst auswählen kannst (oder dir noch verdienen musst). */
	public static List<Shield> available() {
		return all().stream().filter(shield -> !shield.exclusive()).toList();
	}

	public static @Nullable Shield get(@Nullable String id) {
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

	/** Ohne Schilde (Gametests). */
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
