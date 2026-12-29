package dev.salamiclient.capes;

import dev.salamiclient.render.Textures;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.art.CapeDesigns;
import dev.salamiclient.cosmetics.Catalogs;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.util.Chat;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.util.PngInfo;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Salami Capes für alle: zeigt die Capes anderer Salami-Spieler und teilt das eigene
 * über den Cape-Server ({@link CapeServer}). Mitgelieferte Capes sehen andere sofort,
 * eigene Bilder erst, nachdem ein Admin sie auf der Prüf-Webseite freigegeben hat – und
 * der Spieler selbst auch erst dann ({@link #ownApproved}).
 *
 * <p>Wechselt jemand sein Cape (oder gibt ein Admin eines frei), meldet der Server das
 * sofort über eine Live-Verbindung; ohne sie wird regelmäßig neu gefragt.
 *
 * <p>Alles hier läuft auf dem Client-Thread; Netzwerk passiert im Hintergrund und die
 * Ergebnisse kommen per {@code Minecraft#execute} zurück.
 */
public final class SharedCapes {
	/** So lange gilt das Cape eines Mitspielers, danach wird neu gefragt – mit Live-Verbindung nur zur Sicherheit. */
	private static final long REFRESH_LIVE_MS = 30 * 60_000L;
	/** Ohne Live-Verbindung (Server alt oder Proxy blockt sie): so oft neu fragen. */
	private static final long REFRESH_POLL_MS = 60_000L;
	/** Kommt so lange nichts (der Server schickt alle 20 s ein Lebenszeichen), gilt die Verbindung als tot. */
	private static final long STREAM_SILENCE_MS = 60_000L;
	private static final long STREAM_RETRY_MIN_MS = 5_000L;
	private static final long STREAM_RETRY_MAX_MS = 60_000L;
	private static final long LOOKUP_INTERVAL_MS = 1_000L;
	private static final long LOOKUP_RETRY_MS = 60_000L;
	private static final long IMAGE_RETRY_MS = 5 * 60_000L;
	/** Erst teilen, wenn die Auswahl kurz stabil ist (Durchklicken in der ClickGUI). */
	private static final long PUBLISH_DELAY_MS = 1_000L;
	private static final long PUBLISH_RETRY_MIN_MS = 60_000L;
	private static final long PUBLISH_RETRY_MAX_MS = 30 * 60_000L;
	private static final int LOOKUP_BATCH = 100;
	private static final int MAX_PLAYERS = 5_000;
	private static final int MAX_IMAGES = 128;
	private static final Pattern CAPE_ID = Pattern.compile("[0-9a-f]{64}");
	/** Gametests: Freigabe auch in der Entwicklungsumgebung verlangen. */
	public static final String REQUIRE_APPROVAL_PROPERTY = "salami.capes.requireApproval";

	private record Entry(CapeServer.@Nullable Remote remote, long fetchedAt) {}

	private static final class Image {
		@Nullable ClientAsset.Texture texture;
		@Nullable Identifier id;
		boolean loading;
		long retryAt;
	}

	private static boolean initialized;
	private static @Nullable String serverProperty;
	private static @Nullable CapeServer server;

	// --- Capes der Mitspieler
	private static final Map<UUID, Entry> players = new HashMap<>();
	private static final Map<String, Image> images = new HashMap<>();
	private static final Set<UUID> queue = new LinkedHashSet<>();
	private static final Set<UUID> inFlight = new HashSet<>();
	private static long nextLookupAt;
	/** Wird beim Leeren erhöht, damit späte Antworten aus der alten Welt verworfen werden. */
	private static int generation;

	// --- Live-Verbindung
	private static CapeServer.@Nullable EventStream stream;
	private static boolean streamOpen;
	private static long streamRetryAt;
	private static long streamRetryMs = STREAM_RETRY_MIN_MS;

	// --- eigenes Cape
	private static @Nullable String publishedKey;
	private static @Nullable String wantedKey;
	private static long publishAt;
	private static long publishRetryMs = PUBLISH_RETRY_MIN_MS;
	private static boolean publishing;
	private static @Nullable String loggedFailure;
	/** Cape-ID des zuletzt geteilten eigenen Bildes ({@code null} = kein eigenes Bild). */
	private static @Nullable String ownId;
	/**
	 * Prüfstatus dazu: {@code approved}, {@code pending}, {@code rejected} oder {@code null} =
	 * unbekannt. Wird live nachgeführt (Freigabe, Sperre, Verstecken nach Meldungen).
	 */
	private static volatile @Nullable String ownStatus;
	/** Schlüssel des eigenen Bildes, das der Server abgelehnt hat. */
	private static volatile @Nullable String refusedKey;
	/** Schlüssel ({@link CapeShare#key()}) des Bildes, zu dem {@link #ownStatus} gehört. */
	private static volatile @Nullable String ownKey;

	private SharedCapes() {}

	/** Nur auf dem Client-Thread. Die Adresse wird bei Änderung neu gelesen (Gametests setzen sie zur Laufzeit). */
	private static @Nullable CapeServer server() {
		String property = System.getProperty(CapeServer.URL_PROPERTY);
		if (!initialized || !Objects.equals(property, serverProperty)) {
			if (initialized) {
				clear(Minecraft.getInstance());
			}
			initialized = true;
			serverProperty = property;
			// Anderer Server: dort neu teilen, der alte Prüfstatus gilt nicht mehr
			publishedKey = null;
			wantedKey = null;
			forgetOwn();
			server = CapeServer.fromProperty();
			if (server != null) {
				SalamiClient.LOG.info("Salami Capes werden mit anderen Salami-Spielern geteilt");
			}
		}
		return server;
	}

	/** Verbindung zum Cape-Server (auch für Emotes, {@link EmoteSync}) oder {@code null}. Nur auf dem Client-Thread. */
	static @Nullable CapeServer currentServer() {
		return server();
	}

	/**
	 * Cape eines anderen Spielers oder {@code null} (unbekannt, keins oder noch nicht geladen).
	 * {@code builtin} liefert die Textur zu einem mitgelieferten Cape ({@code "salami"} …).
	 */
	public static ClientAsset.@Nullable Texture capeOf(UUID player, Function<String, ClientAsset.@Nullable Texture> builtin) {
		if (!Minecraft.getInstance().isSameThread()) {
			return null;
		}
		CapeServer cs = server();
		Entry entry = entry(cs, player);
		if (entry == null || entry.remote() == null) {
			return null;
		}
		long now = System.currentTimeMillis();
		if (entry.remote().builtin() != null) {
			return builtin.apply(entry.remote().builtin());
		}
		String id = entry.remote().id();
		return id != null && CAPE_ID.matcher(id).matches() ? CapeAnimations.animate(id, image(cs, id, now)) : null;
	}

	/**
	 * Ob ein anderer Spieler ein Salami-Cape trägt, auch wenn dessen Bild noch lädt. Ein mitgeliefertes, das
	 * dieses Spiel nicht kennt, zählt nicht.
	 */
	public static boolean wearsCape(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return false;
		}
		Entry entry = entry(server(), player);
		if (entry == null || entry.remote() == null) {
			return false;
		}
		String builtin = entry.remote().builtin();
		return builtin != null ? AnimatedCapes.has(CapeDesigns.current(builtin)) : entry.remote().id() != null;
	}

	/**
	 * Hüte eines anderen Salami-Spielers ({@code "beanie"} …) – vom Cape-Server,
	 * zusammen mit dem Cape abgefragt. Nur im Render-Thread aufrufen.
	 */
	public static List<String> hatsOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return List.of();
		}
		Entry entry = entry(server(), player);
		return entry == null || entry.remote() == null ? List.of() : entry.remote().hats();
	}

	/** Der erste Hut eines anderen Salami-Spielers oder {@code null} – wie {@link #hatsOf}. */
	public static @Nullable String hatOf(UUID player) {
		List<String> hats = hatsOf(player);
		return hats.isEmpty() ? null : hats.get(0);
	}

	/** Was ein anderer Salami-Spieler am Körper trägt ({@code "katana"} …) – wie {@link #hatsOf}. */
	public static List<String> beltsOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return List.of();
		}
		Entry entry = entry(server(), player);
		return entry == null || entry.remote() == null ? List.of() : entry.remote().belts();
	}

	/** Das erste Teil am Körper eines anderen Salami-Spielers oder {@code null} – wie {@link #beltsOf}. */
	public static @Nullable String beltOf(UUID player) {
		List<String> belts = beltsOf(player);
		return belts.isEmpty() ? null : belts.get(0);
	}

	/** Flügel eines anderen Salami-Spielers ({@code "cloud_wings"}) oder {@code null} – wie {@link #hatOf}. */
	public static @Nullable String wingsOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return null;
		}
		Entry entry = entry(server(), player);
		return entry == null || entry.remote() == null ? null : entry.remote().wings();
	}

	/** Schild eines anderen Salami-Spielers oder {@code null} – wie {@link #hatOf}. */
	public static @Nullable String shieldOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return null;
		}
		Entry entry = entry(server(), player);
		return entry == null || entry.remote() == null ? null : entry.remote().shield();
	}

	/** Mini Me eines anderen Spielers: Name des Skins und Platz ({@code hand}, {@code follow} …). */
	public record SharedMiniMe(String name, String place) {}

	/** Mini Me eines anderen Salami-Spielers oder {@code null}. Nur im Render-/Client-Thread aufrufen. */
	public static @Nullable SharedMiniMe miniMeOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return null;
		}
		Entry entry = entry(server(), player);
		if (entry == null || entry.remote() == null || entry.remote().miniMeName() == null || entry.remote().miniMePlace() == null) {
			return null;
		}
		return new SharedMiniMe(entry.remote().miniMeName(), entry.remote().miniMePlace());
	}

	/** Buddy eines anderen Spielers: Name im Katalog und Platz ({@code hand}, {@code follow} …). */
	public record SharedBuddy(String id, String place) {}

	/** Buddys eines anderen Salami-Spielers. Nur im Render-/Client-Thread aufrufen. */
	public static List<SharedBuddy> buddiesOf(UUID player) {
		if (!Minecraft.getInstance().isSameThread()) {
			return List.of();
		}
		Entry entry = entry(server(), player);
		return entry == null || entry.remote() == null ? List.of() : entry.remote().buddies();
	}

	/** Bekannter Stand eines Spielers; ist er unbekannt oder veraltet, wird er (neu) abgefragt. */
	private static @Nullable Entry entry(@Nullable CapeServer cs, UUID player) {
		// Nur echte Accounts (UUID v4) – Offline-Spieler und NPCs nie anfragen
		if (cs == null || player.version() != 4) {
			return null;
		}
		long now = System.currentTimeMillis();
		Entry entry = players.get(player);
		if ((entry == null || now - entry.fetchedAt() > refreshMs()) && !inFlight.contains(player)) {
			queue.add(player);
		}
		return entry;
	}

	/**
	 * Darf der Spieler sein eigenes Bild selbst tragen? Erst, wenn ein Admin es freigegeben hat –
	 * bis dahin zeigt das Spiel es auch bei ihm nicht. War es schon einmal freigegeben, gilt das weiter,
	 * bis der Server etwas anderes sagt ({@link ApprovedCapes}).
	 * In der Entwicklungsumgebung (kein echter Account, keine Prüfung möglich) gilt das nicht.
	 */
	public static boolean ownApproved(CapeShare share) {
		if (share.png() == null) {
			return true;
		}
		if (FabricLoader.getInstance().isDevelopmentEnvironment() && !Boolean.getBoolean(REQUIRE_APPROVAL_PROPERTY)) {
			return true;
		}
		return ownApprovedId(share) != null;
	}

	/** Der Server hat dieses eigene Bild abgelehnt: Darauf zu warten lohnt sich nicht. */
	public static boolean ownRefused(CapeShare share) {
		return share.key().equals(refusedKey);
	}

	/**
	 * Bild-ID des eigenen, freigegebenen Capes auf dem Server – oder {@code null}, solange es nicht
	 * geteilt oder nicht freigegeben ist. Daran hängt eine Animation ({@link CapeAnimations}).
	 */
	public static @Nullable String ownApprovedId(CapeShare share) {
		if (share.png() == null || ownRefused(share)) {
			return null;
		}
		if (share.key().equals(ownKey)) {
			return "approved".equals(ownStatus) ? ownId : null;
		}
		return ApprovedCapes.id(share);
	}

	private static void forgetOwn() {
		ownId = null;
		ownKey = null;
		ownStatus = null;
		refusedKey = null;
	}

	/** Urteil des Servers über das eigene Bild auch für den nächsten Spielstart merken. */
	private static void judged(CapeShare share, @Nullable String approvedId, boolean refused) {
		refusedKey = refused ? share.key() : null;
		if (approvedId != null) {
			ApprovedCapes.remember(share, approvedId);
		} else {
			ApprovedCapes.forget(share);
		}
	}

	/** Jeden Client-Tick: Mitspieler-Capes abfragen und das eigene Cape teilen. */
	public static void tick(Minecraft mc) {
		CapeServer cs = server();
		if (cs == null) {
			return;
		}
		if (mc.level == null || mc.player == null) {
			if (!players.isEmpty() || !images.isEmpty() || !queue.isEmpty()) {
				clear(mc);
			}
			return;
		}
		long now = System.currentTimeMillis();
		live(cs, mc, now);
		lookup(cs, mc, now);
		publish(cs, mc, now);
	}

	private static long refreshMs() {
		return streamOpen ? REFRESH_LIVE_MS : REFRESH_POLL_MS;
	}

	// ------------------------------------------------------------------ Live-Verbindung

	private static void live(CapeServer cs, Minecraft mc, long now) {
		if (stream != null) {
			if (now - stream.lastSeen > STREAM_SILENCE_MS) {
				stream.close(); // meldet sich über onEnd zurück
			}
			return;
		}
		if (now < streamRetryAt) {
			return;
		}
		CapeServer.EventStream opened = new CapeServer.EventStream();
		stream = opened;
		cs.events(opened,
			(uuid, remote) -> mc.execute(() -> {
				if (stream == opened) {
					onEvent(mc, uuid, remote);
				}
			}),
			(uuid, emote) -> mc.execute(() -> {
				if (stream == opened) {
					Emotes.onRemote(uuid, emote);
				}
			}),
			kind -> mc.execute(() -> Catalogs.refreshSoon(kind)),
			() -> mc.execute(() -> {
				if (stream == opened) {
					streamOpen = true;
					streamRetryMs = STREAM_RETRY_MIN_MS;
					// Neues (Emotes, Hüte, Capes), das während einer Unterbrechung dazukam
					Catalogs.refreshSoon(null);
					// Was während einer Unterbrechung passiert ist, kam nicht an: alles einmal neu fragen
					players.replaceAll((uuid, entry) -> new Entry(entry.remote(), 0));
				}
			}),
			error -> mc.execute(() -> {
				if (stream == opened) {
					stream = null;
					streamOpen = false;
					streamRetryAt = System.currentTimeMillis() + streamRetryMs;
					streamRetryMs = Math.min(streamRetryMs * 2, STREAM_RETRY_MAX_MS);
					if (error != null) {
						SalamiClient.LOG.debug("Cape-Live-Verbindung getrennt: {}", CapeServer.unwrap(error).getMessage());
					}
				}
			}));
	}

	private static void onEvent(Minecraft mc, UUID player, CapeServer.@Nullable Remote remote) {
		if (player.equals(mc.getUser().getProfileId())) {
			// Eigenes Bild: Freigabe (oder Sperre/Verstecken) gilt sofort auch für einen selbst
			if (ownId != null) {
				boolean visible = remote != null && ownId.equals(remote.id());
				if (visible && !"approved".equals(ownStatus)) {
					ownStatus = "approved";
					Chat.success("salami.capes.shared.approved");
				} else if (!visible && "approved".equals(ownStatus)) {
					ownStatus = null;
				}
			}
			return;
		}
		// Nur Spieler, die man schon kennt (sonst wüchse die Liste mit jedem Salami-Spieler)
		if (players.containsKey(player)) {
			players.put(player, new Entry(remote, System.currentTimeMillis()));
		}
	}

	// ------------------------------------------------------------------ Mitspieler

	private static void lookup(CapeServer cs, Minecraft mc, long now) {
		if (!inFlight.isEmpty() || queue.isEmpty() || now < nextLookupAt) {
			return;
		}
		List<UUID> batch = new ArrayList<>(Math.min(queue.size(), LOOKUP_BATCH));
		for (Iterator<UUID> it = queue.iterator(); it.hasNext() && batch.size() < LOOKUP_BATCH; ) {
			batch.add(it.next());
			it.remove();
		}
		inFlight.addAll(batch);
		int gen = generation;
		cs.lookup(batch).whenComplete((result, error) -> mc.execute(() -> {
			if (gen != generation) {
				return;
			}
			inFlight.clear();
			long done = System.currentTimeMillis();
			if (error != null) {
				// Server nicht erreichbar: altes Ergebnis behalten, in einer Minute erneut fragen
				for (UUID uuid : batch) {
					players.compute(uuid, (key, old) -> new Entry(old == null ? null : old.remote(), done - refreshMs() + LOOKUP_RETRY_MS));
				}
				nextLookupAt = done + LOOKUP_RETRY_MS;
				SalamiClient.LOG.debug("Cape-Abfrage fehlgeschlagen: {}", CapeServer.unwrap(error).getMessage());
				return;
			}
			if (players.size() > MAX_PLAYERS) {
				players.clear();
			}
			for (UUID uuid : batch) {
				players.put(uuid, new Entry(result.get(uuid), done));
			}
			nextLookupAt = done + LOOKUP_INTERVAL_MS;
		}));
	}

	private static ClientAsset.@Nullable Texture image(CapeServer cs, String id, long now) {
		Image image = images.get(id);
		if (image == null) {
			if (images.size() >= MAX_IMAGES) {
				return null;
			}
			image = new Image();
			images.put(id, image);
		}
		if (image.texture == null && !image.loading && now >= image.retryAt) {
			download(cs, id, image);
		}
		return image.texture;
	}

	private static void download(CapeServer cs, String id, Image image) {
		image.loading = true;
		int gen = generation;
		Minecraft mc = Minecraft.getInstance();
		// Dekodieren im Hintergrund (bis 2048 × 1024 px), auf dem Spiel-Thread nur noch hochladen
		cs.image(id).thenApplyAsync(SharedCapes::decode, CapeAnimations.DECODER).whenComplete((decoded, error) -> mc.execute(() -> {
			if (gen != generation) {
				if (decoded != null) {
					decoded.close();
				}
				return;
			}
			image.loading = false;
			if (error != null) {
				image.retryAt = System.currentTimeMillis() + IMAGE_RETRY_MS;
				SalamiClient.LOG.debug("Cape {} konnte nicht geladen werden: {}", id, CapeServer.unwrap(error).getMessage());
				return;
			}
			if (decoded == null) {
				image.retryAt = Long.MAX_VALUE; // kaputtes Bild nicht immer wieder laden
				return;
			}
			Identifier texture = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "cape/shared/" + id);
			Textures.register(texture, () -> "salami shared cape", decoded); // gehört jetzt der Textur
			image.id = texture;
			image.texture = new ClientAsset.ResourceTexture(texture, texture);
		}));
	}

	/** Cape-Bild prüfen und dekodieren (beliebiger Thread); {@code null}, wenn es kein gültiges Cape ist. */
	static @Nullable NativeImage decode(byte[] data) {
		NativeImage image = null;
		try {
			// Maße aus dem PNG-Kopf prüfen, bevor das Bild dekodiert wird
			PngInfo info = PngInfo.fromBytes(data);
			if (!CapesModule.validCapeSize(info.width(), info.height())) {
				return null;
			}
			image = NativeImage.read(data);
			if (!CapesModule.validCapeSize(image.getWidth(), image.getHeight())) {
				image.close();
				return null;
			}
			return image;
		} catch (Exception e) {
			if (image != null) {
				image.close();
			}
			SalamiClient.LOG.warn("Geteiltes Cape ist kein gültiges Bild: {}", e.toString());
			return null;
		}
	}

	static boolean register(Minecraft mc, Identifier texture, byte[] data) {
		NativeImage image = decode(data);
		if (image == null) {
			return false;
		}
		Textures.register(texture, () -> "salami shared cape", image); // gehört jetzt der Textur
		return true;
	}

	private static void clear(Minecraft mc) {
		generation++;
		if (stream != null) {
			stream.close();
			stream = null;
		}
		streamOpen = false;
		streamRetryAt = 0;
		streamRetryMs = STREAM_RETRY_MIN_MS;
		for (Image image : images.values()) {
			if (image.id != null) {
				Textures.release(image.id);
			}
		}
		images.clear();
		players.clear();
		queue.clear();
		inFlight.clear();
		nextLookupAt = 0;
	}

	// ------------------------------------------------------------------ eigenes Cape

	/**
	 * Was andere an dir sehen sollen, wie es der Cape-Server bekommt. Mehrere Teile einer Art stehen in Listen
	 * ({@code hats}, {@code belts}, {@code buddies}); die einzelnen Felder daneben ({@code hat}, {@code belt},
	 * {@code buddy}) nennen das erste – mehr kennen ältere Server und Spiele nicht.
	 */
	public static JsonObject worn() {
		JsonObject worn = new JsonObject();
		addText(worn, "hat", HatsModule.sharedHat());
		addText(worn, "belt", BeltsModule.sharedBelt());
		addText(worn, "wings", WingsModule.sharedWings());
		addText(worn, "shield", ShieldsModule.sharedShield());
		MiniMeModule.Wish mini = MiniMeModule.own();
		if (mini != null) {
			JsonObject miniMe = new JsonObject();
			miniMe.addProperty("name", mini.name());
			miniMe.addProperty("place", mini.place().name().toLowerCase(Locale.ROOT));
			worn.add("minime", miniMe);
		}
		JsonArray hats = new JsonArray();
		HatsModule.sharedHats().forEach(hats::add);
		worn.add("hats", hats);
		JsonArray belts = new JsonArray();
		BeltsModule.sharedBelts().forEach(belts::add);
		worn.add("belts", belts);
		JsonArray buddies = new JsonArray();
		for (BuddyModule.Wish wish : BuddyModule.ownAll()) {
			JsonObject buddy = new JsonObject();
			buddy.addProperty("id", wish.buddy().id());
			buddy.addProperty("place", wish.place().name().toLowerCase(Locale.ROOT));
			buddies.add(buddy);
		}
		if (!buddies.isEmpty()) {
			worn.add("buddy", buddies.get(0));
		}
		worn.add("buddies", buddies);
		return worn;
	}

	private static void addText(JsonObject json, String key, @Nullable String value) {
		if (value != null) {
			json.addProperty(key, value);
		}
	}

	private static void publish(CapeServer cs, Minecraft mc, long now) {
		// Ohne echten Account (Entwicklungsumgebung) gibt es keine Mojang-Anmeldung
		CapeShare wanted = mc.isOfflineDeveloperMode() ? null : CapesModule.sharedState();
		if (wanted == null || publishing) {
			return;
		}
		// Die Cosmetics werden mit dem Cape geteilt; der Schlüssel umfasst alles.
		// Nicht verdiente Teile fehlen darin – nach dem Abholen ändert sich der Schlüssel, und es wird neu geteilt
		JsonObject worn = worn();
		if (Rewards.waiting()) {
			return; // gleich steht fest, ob ein Teil mit Belohnung dabei ist – nicht erst ohne es melden
		}
		String key = wanted.key() + "|" + worn;
		if (key.equals(publishedKey)) {
			wantedKey = null;
			return;
		}
		if (!key.equals(wantedKey)) {
			wantedKey = key;
			publishAt = Math.max(publishAt, now + PUBLISH_DELAY_MS);
			return;
		}
		if (now < publishAt) {
			return;
		}
		publishing = true;
		cs.publish(mc.getUser(), mc.services().sessionService(), wanted, worn).whenComplete((result, error) -> mc.execute(() -> {
			publishing = false;
			if (error == null) {
				publishedKey = key;
				publishRetryMs = PUBLISH_RETRY_MIN_MS;
				if (wanted.png() != null && result.id() != null) {
					ownId = result.id();
					ownKey = wanted.key();
					ownStatus = result.status();
					judged(wanted, "approved".equals(result.status()) ? result.id() : null, "rejected".equals(result.status()));
				} else {
					forgetOwn();
				}
				announce(wanted, result);
				return;
			}
			Throwable cause = CapeServer.unwrap(error);
			if (cause instanceof CapeServer.ServerException server && server.permanent()) {
				// Bild ungültig: nicht endlos neu versuchen
				publishedKey = key;
				forgetOwn();
				if (wanted.png() != null) {
					judged(wanted, null, true);
					Chat.warn("salami.capes.shared.failed", server.getMessage());
				} else {
					// mitgeliefertes Cape, das der Cape-Server (noch) nicht kennt: du trägst es trotzdem
					SalamiClient.LOG.warn("Cape {} konnte nicht geteilt werden: {}", wanted.key(), server.getMessage());
				}
				return;
			}
			if (!key.equals(loggedFailure)) {
				loggedFailure = key;
				SalamiClient.LOG.warn("Cape konnte nicht geteilt werden: {}", cause.getMessage());
			}
			publishAt = System.currentTimeMillis() + publishRetryMs;
			publishRetryMs = Math.min(publishRetryMs * 2, PUBLISH_RETRY_MAX_MS);
		}));
	}

	private static void announce(CapeShare share, CapeServer.Published result) {
		if (share.png() == null) {
			return;
		}
		switch (result.status()) {
			case "pending" -> Chat.info("salami.capes.shared.pending");
			case "rejected" -> {
				if (result.reason() != null && !result.reason().isBlank()) {
					Chat.warn("salami.capes.shared.rejected", result.reason());
				} else {
					Chat.warn("salami.capes.shared.rejected_no_reason");
				}
			}
			default -> {
				// freigegeben: nichts zu melden
			}
		}
	}
}
