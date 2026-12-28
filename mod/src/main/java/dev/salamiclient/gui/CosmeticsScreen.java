package dev.salamiclient.gui;

import dev.salamiclient.render.Textures;
import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.FigureStage;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.gui.figure.WornSlots;
import dev.salamiclient.gui.skin.ModIcons;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.capes.AnimatedCapes;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.capes.ShieldTextures;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.BundleCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.core.ClientAsset;
import net.minecraft.client.KeyMapping;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

/**
 * Cosmetics: Reiter „Capes“, „Hüte“, „Gürtel“, „Flügel“, „Buddys“, „Mini Me“ und „Emotes“. Ein Klick auf ein Cape legt es an (mit
 * dem Launcher: dieselbe Auswahl wie dort), „Hochladen“ fügt ein eigenes PNG hinzu und legt es
 * gleich an. Eigene Bilder sehen andere Salami-Spieler erst nach der Freigabe durch einen Admin.
 *
 * <p>Hüte, Gürtel, Flügel, Buddys, Emotes und die offiziellen Capes kommen als Listen vom Salami-Server
 * ({@link dev.salamiclient.cosmetics.Catalogs}) – kommt dort etwas dazu, baut sich das Menü neu auf.
 * Was der Spieler noch nicht verdient hat ({@link Rewards}), steht hinten und trägt ein Schloss; ein Klick
 * darauf sagt, woher es kommt.
 */
public final class CosmeticsScreen extends Screen {
	private static final String FAVORITES = "cosmeticFavorites";
	private static final int CARD = 0xFF3B2724;
	private static final int CARD_HI = 0xFF4A332F;
	private static final int WORN = 0xFFB52B27;
	private static final int WORN_HI = 0xFFC2322D;
	private static final int DIM = 0xFFCDB3A4;
	private static final int BUNDLE = 0xFFE0A894;
	private static final int HEART = 0xFFFF6B5F;
	private static final int ERROR_ON_CREAM = 0xFFA8201C;
	/** Inhalt rechts neben der Bühne: linke und rechte Kante. */
	private static final int LEFT = FigureStage.LEFT;
	private static final int RIGHT = FigureStage.RIGHT;
	private static final int TAB_Y = 33;
	private static final int TAB_H = 18;
	private static final int FILTER_Y = 57;
	private static final int FILTER_H = 13;
	private static final int GRID_Y = 75;
	private static final int COLUMNS = 4;
	private static final int ROWS = 2;
	private static final int CARD_H = 94;
	private static final int GAP = 5;
	private static final int[] BAR = {LEFT, 277, RIGHT, 299};
	/** So lange steht eine Meldung in der unteren Leiste. */
	private static final long NOTICE_MS = 7_000L;
	/** Breite der festen Cape-Bilder in der Jar (Peperoni, Schneidebrett). */
	private static final int STATIC_SIZE = 256;

	/**
	 * Eine Kachel: {@code key} wie in {@link #current()}. Eigene Capes haben eine feste Vorschau
	 * ({@code texture}), mitgelieferte ({@code builtin}) holen sie jedes Bild neu – sie sind gemalt
	 * und animiert.
	 */
	private record Card(String key, String label, @Nullable Identifier texture, int textureWidth, CapesModule.@Nullable Cape builtin) {
		Card(String key, String label, @Nullable Identifier texture, int textureWidth) {
			this(key, label, texture, textureWidth, null);
		}
	}

	/** Reiter des Menüs. */
	public enum Tab {
		CAPES("salami.cosmetics.tab.capes"),
		HATS("salami.cosmetics.tab.hats"),
		BELTS("salami.cosmetics.tab.belts"),
		WINGS("salami.cosmetics.tab.wings"),
		SHIELDS("salami.cosmetics.tab.shields"),
		BUDDIES("salami.cosmetics.tab.buddies"),
		MINIME("salami.cosmetics.tab.minime"),
		EMOTES("salami.cosmetics.tab.emotes");

		final String key;

		Tab(String key) {
			this.key = key;
		}
	}

	private enum Filter {
		ALL, FAVORITES, MINE, LOCKED;

		String label() {
			return I18n.get("salami.cosmetics.filter." + name().toLowerCase(Locale.ROOT));
		}
	}

	private final Screen parent;
	private Tab tab;
	/** Eingabe im Namensfeld (Mini Me) und ob es gerade die Tastatur hat. */
	private String nameBuffer = "";
	private boolean nameFocused;
	private SalamiWindow.Canvas canvas = new SalamiWindow.Canvas(1F, 0F, 0F, FigureStage.W, FigureStage.H);
	private final FigureStage stage = new FigureStage();
	private final Anim anim = new Anim();
	private Filter filter = Filter.ALL;
	private String query = "";
	private boolean searchFocused;
	/** Im Reiter Emotes: ein Klick legt ins Rad, statt das Emote vorzuspielen. */
	private boolean editingWheel;
	private long noticeAt;
	/** Erste sichtbare Kartenreihe – es wird immer um ganze Reihen gescrollt, nichts ist halb abgeschnitten. */
	private int scrollRow;
	private final List<Card> cards = new ArrayList<>();
	/** Für eigene Capes registrierte Vorschau-Texturen – beim Schließen wieder freigeben. */
	private final List<Identifier> previews = new ArrayList<>();
	private @Nullable Component notice;
	private boolean noticeError;
	/** Angelegtes Cape ({@link #current()}), höchstens einmal pro Sekunde neu gelesen – es steht in einer Datei. */
	private Set<String> currentKeys = Set.of();
	/** Im Reiter Buddys gewählter Platz für den nächsten Klick; {@code null}: ein freier. */
	private BuddyModule.@Nullable Place nextPlace;
	/** Stand der Kataloge (Emotes, Hüte, Gürtel, Flügel, offizielle Capes), mit dem die Kacheln gebaut wurden. */
	private int emoteRevision;
	private int hatRevision;
	private int beltRevision;
	private int wingsRevision;
	private int shieldRevision;
	private int buddyRevision;
	private int capeRevision;
	/** Stand der Belohnungen: danach richtet sich, welche Kacheln hinten stehen. */
	private int rewardRevision;
	private long currentReadAt;

	public CosmeticsScreen(@Nullable Screen parent) {
		this(parent, Tab.CAPES);
	}

	public CosmeticsScreen(@Nullable Screen parent, Tab tab) {
		super(Component.translatable("salami.cosmetics.title"));
		this.parent = parent;
		this.tab = tab;
		stage.face(fromBehind(tab));
	}

	/** Capes und Flügel sieht man nur von hinten. */
	private static boolean fromBehind(Tab tab) {
		return tab == Tab.CAPES || tab == Tab.WINGS;
	}

	@Override
	protected void init() {
		canvas = FigureStage.canvas(width, height);
		reload();
		currentReadAt = 0;
		Rewards.refresh(true); // gerade eine Special Quest abgeholt? Dann ist sie hier gleich frei
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	// ------------------------------------------------------------------ Daten

	private void reload() {
		releasePreviews();
		cards.clear();
		rewardRevision = Rewards.revision();
		if (tab == Tab.MINIME) {
			MiniMeModule mini = MiniMeModule.instance();
			if (!nameFocused) { // init() läuft auch beim Ändern der Fenstergröße: Getipptes behalten
				nameBuffer = mini == null ? "" : mini.name();
			}
			for (MiniMeModule.Place place : MiniMeModule.Place.values()) {
				String id = place.name().toLowerCase(Locale.ROOT);
				cards.add(new Card("minime:" + id, I18n.get("salami.module.minime.setting.place." + id), null, 0));
			}
			return;
		}
		if (tab == Tab.HATS) {
			// Bilder zeichnet FigureIcons aus dem Modell – die Liste kommt vom Server und kann wachsen
			hatRevision = HatCatalog.revision();
			buddyRevision = BuddyCatalog.revision();
			cards.add(new Card("hat:none", I18n.get("salami.cosmetics.hat.none"), null, 0));
			for (Hat hat : HatCatalog.all()) {
				if (BuddyCatalog.isBuddy(hat.id())) {
					continue; // steht im Reiter Buddys (als Hut nur noch für ältere Versionen im Katalog)
				}
				cards.add(new Card("hat:" + hat.id(), hat.displayName(), null, 0));
			}
			lockedLast();
			return;
		}
		if (tab == Tab.BELTS) {
			// auch hier: Symbole aus dem Modell, die Liste kommt vom Server
			beltRevision = BeltCatalog.revision();
			cards.add(new Card("belt:none", I18n.get("salami.cosmetics.belt.none"), null, 0));
			for (Belt belt : BeltCatalog.all()) {
				cards.add(new Card("belt:" + belt.id(), belt.displayName(), null, 0));
			}
			lockedLast();
			return;
		}
		if (tab == Tab.WINGS) {
			// Symbole auch hier aus dem Modell, vom Rücken her gesehen
			wingsRevision = WingsCatalog.revision();
			cards.add(new Card("wings:none", I18n.get("salami.cosmetics.wings.none"), null, 0));
			for (Wings wings : WingsCatalog.all()) {
				cards.add(new Card("wings:" + wings.id(), wings.displayName(), null, 0));
			}
			lockedLast();
			return;
		}
		if (tab == Tab.SHIELDS) {
			shieldRevision = ShieldCatalog.revision();
			cards.add(new Card("shield:none", I18n.get("salami.cosmetics.shield.none"), null, 0));
			for (ShieldCatalog.Shield shield : ShieldCatalog.available()) {
				cards.add(new Card("shield:" + shield.id(), shield.displayName(), null, 0));
			}
			lockedLast();
			return;
		}
		if (tab == Tab.BUDDIES) {
			// Bilder zeichnet FigureIcons aus dem Modell – die Liste kommt vom Server und kann wachsen
			buddyRevision = BuddyCatalog.revision();
			cards.add(new Card("buddy:none", I18n.get("salami.cosmetics.buddy.none"), null, 0));
			for (Hat buddy : BuddyCatalog.all()) {
				cards.add(new Card("buddy:" + buddy.id(), buddy.displayName(), null, 0));
			}
			lockedLast();
			return;
		}
		if (tab == Tab.EMOTES) {
			// Bilder zeichnet FigureIcons aus der Haltung – die Liste kommt vom Server und kann wachsen
			emoteRevision = EmoteCatalog.revision();
			for (Emote emote : EmoteCatalog.all()) {
				cards.add(new Card("emote:" + emote.id(), emote.displayName(), null, 0));
			}
			return;
		}
		cards.add(new Card("none", I18n.get("salami.cosmetics.none"), null, 0));
		for (CapesModule.Cape builtin : CapesModule.Cape.values()) {
			if (builtin == CapesModule.Cape.LAUNCHER || builtin == CapesModule.Cape.CUSTOM || builtin == CapesModule.Cape.NONE) {
				continue;
			}
			String name = builtin.name().toLowerCase(Locale.ROOT);
			cards.add(new Card("builtin:" + name, I18n.get("salami.module.capes.setting.cape." + name), null, 0, builtin));
		}
		// offizielle Capes vom Server: die Vorschau lädt OfficialCapes, sobald die Kachel zu sehen ist
		capeRevision = OfficialCapes.revision();
		for (OfficialCapes.Cape official : OfficialCapes.all()) {
			cards.add(new Card("official:" + official.id(), official.displayName(), null, 0));
		}
		Path dir = CapeLibrary.launcherDir();
		if (dir != null) {
			for (CapeLibrary.OwnCape own : CapeLibrary.ownCapes(dir)) {
				if (OfficialCapes.byOwnId(own.id()) != null) {
					continue; // angelegtes offizielles Cape: steht schon oben
				}
				addOwn("own:" + own.id(), own.name(), own.png());
			}
		} else if (Files.isRegularFile(CapesModule.customCapeFile())) {
			addOwn("custom", I18n.get("salami.module.capes.setting.cape.custom"), CapesModule.customCapeFile());
		}
		cards.add(new Card("upload", I18n.get("salami.cosmetics.upload"), null, 0));
	}

	/** Erst, was der Spieler tragen kann, dann das Gesperrte – sonst bleibt die Reihenfolge des Katalogs. */
	private void lockedLast() {
		cards.sort(Comparator.comparing(card -> locked(card.key())));
	}

	/** Vorschau eines eigenen Capes laden (kaputte Bilder bekommen eine leere Kachel). */
	private void addOwn(String key, String label, Path png) {
		Identifier id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "cosmetics/preview_" + previews.size());
		NativeImage image = null;
		try (InputStream in = Files.newInputStream(png)) {
			byte[] data = in.readNBytes(CapeLibrary.MAX_FILE_BYTES + 1);
			if (data.length <= CapeLibrary.MAX_FILE_BYTES) {
				image = NativeImage.read(data);
			}
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.debug("Cape-Vorschau nicht lesbar: {}", e.toString());
		}
		if (image == null || !CapesModule.validCapeSize(image.getWidth(), image.getHeight())) {
			if (image != null) {
				image.close();
			}
			cards.add(new Card(key, label, null, 0));
			return;
		}
		int width = image.getWidth();
		Textures.register(id, () -> "salami cosmetics preview", image);
		previews.add(id);
		cards.add(new Card(key, label, id, width));
	}

	private void releasePreviews() {
		for (Identifier id : previews) {
			Textures.release(id);
		}
		previews.clear();
	}

	/** Alles, was in diesem Reiter gerade angelegt ist, als Kachel-Schlüssel. */
	private Set<String> current() {
		List<String> worn = switch (tab) {
			case HATS -> HatsModule.sharedHats().stream().map(id -> "hat:" + id).toList();
			case BELTS -> BeltsModule.sharedBelts().stream().map(id -> "belt:" + id).toList();
			case BUDDIES -> BuddyModule.ownAll().stream().map(wish -> "buddy:" + wish.buddy().id()).toList();
			default -> List.of(currentSingle());
		};
		return worn.isEmpty() ? Set.of(switch (tab) {
			case HATS -> "hat:none";
			case BELTS -> "belt:none";
			default -> "buddy:none";
		}) : Set.copyOf(worn);
	}

	/** Wo es nur eines zugleich gibt: das Angelegte als Kachel-Schlüssel. */
	private String currentSingle() {
		if (tab == Tab.WINGS) {
			WingsModule module = WingsModule.instance();
			Wings wings = module == null || !module.isEnabled() ? null : module.worn();
			return wings == null ? "wings:none" : "wings:" + wings.id();
		}
		if (tab == Tab.SHIELDS) {
			ShieldsModule shields = ShieldsModule.instance();
			ShieldCatalog.Shield shield = shields == null || !shields.isEnabled() ? null : shields.worn();
			return shield == null ? "shield:none" : "shield:" + shield.id();
		}
		if (tab == Tab.MINIME) {
			MiniMeModule mini = MiniMeModule.instance();
			return mini == null || !mini.isEnabled() ? "minime:none" : "minime:" + mini.place().name().toLowerCase(Locale.ROOT);
		}
		if (tab == Tab.EMOTES) {
			return "";
		}
		CapesModule module = CapesModule.instance();
		if (module == null || !module.isEnabled()) {
			return "none";
		}
		return switch (module.mode()) {
			case LAUNCHER -> {
				Path dir = CapeLibrary.launcherDir();
				if (dir == null) {
					String fromStart = System.getProperty("salami.cape");
					yield fromStart == null || fromStart.isBlank() ? "builtin:neon" : fromStart.equals("none") ? "none"
						: fromStart.startsWith("builtin:") ? dev.salamiclient.capes.art.CapeDesigns.currentSelection(fromStart) : "launcher";
				}
				String selected = CapeLibrary.selected(dir);
				OfficialCapes.Cape official = OfficialCapes.byOwnId(selected);
				yield selected == null ? "none" : selected.startsWith("builtin:") ? selected
					: official != null ? "official:" + official.id() : "own:" + selected;
			}
			case CUSTOM -> "custom";
			case NONE -> "none";
			default -> "builtin:" + module.mode().name().toLowerCase(Locale.ROOT);
		};
	}

	/** Platz des Mini Me wählen ({@code minime:follow} …); ohne gültigen Namen geht es nicht. */
	private void chooseMiniMe(String key) {
		MiniMeModule mini = MiniMeModule.instance();
		if (mini == null) {
			return;
		}
		MiniMeModule.Place place = MiniMeModule.Place.valueOf(key.substring("minime:".length()).toUpperCase(Locale.ROOT));
		applyName();
		if (place != MiniMeModule.Place.NONE && !MiniMeSkins.NAME.matcher(mini.name()).matches()) {
			setNotice(Component.translatable("salami.cosmetics.minime.need_name"), true);
			nameFocused = true;
			return;
		}
		if (!mini.isEnabled()) {
			SalamiClient.get().modules().setEnabled(mini, true);
		}
		mini.setPlace(place);
		setNotice(Component.translatable(place == MiniMeModule.Place.NONE ? "salami.cosmetics.minime.removed" : "salami.cosmetics.minime.placed",
			I18n.get("salami.module.minime.setting.place." + place.name().toLowerCase(Locale.ROOT)), perspectiveKey()), false);
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Namen aus dem Feld übernehmen (lädt den Skin). */
	private void applyName() {
		MiniMeModule mini = MiniMeModule.instance();
		String name = nameBuffer.trim();
		if (mini == null || name.equals(mini.name())) {
			return;
		}
		if (!name.isEmpty() && !MiniMeSkins.NAME.matcher(name).matches()) {
			setNotice(Component.translatable("salami.cosmetics.minime.bad_name"), true);
			return;
		}
		mini.setName(name);
		SalamiClient.get().config().markDirty();
		if (!name.isEmpty()) {
			MiniMeSkins.state(name); // Laden anstoßen
			setNotice(Component.translatable("salami.cosmetics.minime.name_set", name), false);
		}
	}

	/** Für {@link SalamiClient#isTyping}: Suche oder Namensfeld hat die Tastatur. */
	public boolean isTyping() {
		return tab == Tab.MINIME && nameFocused || searchFocused;
	}

	/** Buddy dazu mitnehmen ({@code buddy:drone_buddy}), beim zweiten Klick wegpacken, oder alle ({@code buddy:none}). */
	private void chooseBuddy(String key) {
		BuddyModule buddies = BuddyModule.instance();
		if (buddies == null || refused(key)) {
			return;
		}
		if (!buddies.isEnabled()) {
			SalamiClient.get().modules().setEnabled(buddies, true);
		}
		Hat buddy = BuddyCatalog.get(key.substring("buddy:".length()));
		BuddyModule.Wish worn = BuddyModule.ownAll().stream().filter(wish -> wish.buddy() == buddy).findFirst().orElse(null);
		if (buddy == null) {
			buddies.choose(null);
			setNotice(Component.translatable("salami.cosmetics.buddy.removed"), false);
		} else if (worn != null && (nextPlace == null || nextPlace == worn.place())) {
			buddies.takeOff(buddy.id());
			setNotice(Component.translatable("salami.cosmetics.taken_off", buddy.displayName()), false);
		} else {
			BuddyModule.Place place = nextPlace();
			buddies.putOn(buddy.id(), place);
			setNotice(Component.translatable("salami.cosmetics.buddy.equipped", buddy.displayName(), placeLabel(place), perspectiveKey()), false);
		}
		nextPlace = null;
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Wo der nächste Buddy hin soll (die Zeile über den Kacheln); einen schon dabeigehabten setzt der nächste Klick um. */
	private void chooseBuddyPlace(BuddyModule.Place place) {
		BuddyModule buddies = BuddyModule.instance();
		if (buddies == null) {
			return;
		}
		nextPlace = place;
		if (buddies.choices().isEmpty()) {
			buddies.setPlace(place);
			SalamiClient.get().config().markDirty();
		}
		setNotice(Component.translatable("salami.cosmetics.buddy.place_set", placeLabel(place)), false);
	}

	/** Wohin der nächste angeklickte Buddy kommt: der gewählte Platz, sonst ein freier. */
	private BuddyModule.Place nextPlace() {
		BuddyModule buddies = BuddyModule.instance();
		return nextPlace != null || buddies == null ? nextPlace : buddies.nextPlace();
	}

	private static String placeLabel(BuddyModule.Place place) {
		return I18n.get("salami.module.buddy.setting.place." + place.name().toLowerCase(Locale.ROOT));
	}

	/** Hut dazu aufsetzen ({@code hat:beanie}), beim zweiten Klick abnehmen, oder alle ({@code hat:none}). */
	private void chooseHat(String key) {
		HatsModule hats = HatsModule.instance();
		if (hats == null || refused(key)) {
			return;
		}
		if (!hats.isEnabled()) {
			SalamiClient.get().modules().setEnabled(hats, true);
		}
		Hat hat = HatCatalog.get(key.substring("hat:".length()));
		boolean worn = hat != null && hats.wornAll().contains(hat);
		if (hat == null) {
			hats.choose(null);
		} else if (worn) {
			hats.takeOff(hat.id());
		} else {
			hats.putOn(hat);
		}
		setNotice(hat == null ? Component.translatable("salami.cosmetics.hat.removed")
			: worn ? Component.translatable("salami.cosmetics.taken_off", hat.displayName())
			: Component.translatable("salami.cosmetics.hat.equipped", hat.displayName(), perspectiveKey()), false);
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Teil am Körper dazu anlegen ({@code belt:katana}), beim zweiten Klick ablegen, oder alle ({@code belt:none}). */
	private void chooseBelt(String key) {
		BeltsModule belts = BeltsModule.instance();
		if (belts == null || refused(key)) {
			return;
		}
		if (!belts.isEnabled()) {
			SalamiClient.get().modules().setEnabled(belts, true);
		}
		Belt belt = BeltCatalog.get(key.substring("belt:".length()));
		boolean worn = belt != null && belts.wornAll().contains(belt);
		if (belt == null) {
			belts.choose(null);
		} else if (worn) {
			belts.takeOff(belt.id());
		} else {
			belts.putOn(belt);
		}
		setNotice(belt == null ? Component.translatable("salami.cosmetics.belt.removed")
			: worn ? Component.translatable("salami.cosmetics.taken_off", belt.displayName())
			: Component.translatable("salami.cosmetics.belt.equipped", belt.displayName(), perspectiveKey()), false);
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Flügel anlegen ({@code wings:cloud_wings}) oder abnehmen ({@code wings:none}). */
	private void chooseWings(String key) {
		WingsModule module = WingsModule.instance();
		if (module == null || refused(key)) {
			return;
		}
		if (!module.isEnabled()) {
			SalamiClient.get().modules().setEnabled(module, true);
		}
		Wings wings = WingsCatalog.get(key.substring("wings:".length()));
		module.choose(wings == null ? null : wings.id());
		setNotice(wings == null ? Component.translatable("salami.cosmetics.wings.removed")
			: Component.translatable("salami.cosmetics.wings.equipped", wings.displayName(), perspectiveKey()), false);
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Schild wählen ({@code shield:frost}) oder wieder das normale nehmen ({@code shield:none}). */
	private void chooseShield(String key) {
		ShieldsModule shields = ShieldsModule.instance();
		if (shields == null || refused(key)) {
			return;
		}
		if (!shields.isEnabled()) {
			SalamiClient.get().modules().setEnabled(shields, true);
		}
		ShieldCatalog.Shield shield = ShieldCatalog.get(key.substring("shield:".length()));
		shields.choose(shield == null ? null : shield.id());
		setNotice(shield == null ? Component.translatable("salami.cosmetics.shield.removed")
			: Component.translatable("salami.cosmetics.shield.equipped", shield.displayName()), false);
		currentReadAt = 0;
		SalamiClient.get().config().markDirty();
	}

	/** Emote abspielen: Menü schließen, damit du es siehst. */
	private void playEmote(String key) {
		Emote emote = EmoteCatalog.get(key.substring("emote:".length()));
		EmotesModule module = EmotesModule.instance();
		if (emote == null || module == null || refused(key)) {
			return;
		}
		if (minecraft.player == null) {
			setNotice(Component.translatable("salami.cosmetics.emote.in_world"), true);
			return;
		}
		if (!module.isEnabled()) {
			SalamiClient.get().modules().setEnabled(module, true);
		}
		minecraft.setScreen(null);
		Emotes.play(emote);
	}

	/** Belohnung, die diese Kachel braucht ({@code builtin:neon}, {@code hat:kabuto}, {@code emote:merry_christmas}), sonst {@code null}. */
	private static @Nullable String reward(String key) {
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("builtin:")) {
			return Rewards.capeReward(id);
		}
		if (key.startsWith("hat:")) {
			Hat hat = HatCatalog.get(id);
			return hat == null ? null : hat.reward();
		}
		if (key.startsWith("belt:")) {
			Belt belt = BeltCatalog.get(id);
			return belt == null ? null : belt.reward();
		}
		if (key.startsWith("wings:")) {
			Wings wings = WingsCatalog.get(id);
			return wings == null ? null : wings.reward();
		}
		if (key.startsWith("shield:")) {
			ShieldCatalog.Shield shield = ShieldCatalog.get(id);
			return shield == null ? null : shield.reward();
		}
		if (key.startsWith("buddy:")) {
			Hat buddy = BuddyCatalog.get(id);
			return buddy == null ? null : buddy.reward();
		}
		if (key.startsWith("emote:")) {
			Emote emote = EmoteCatalog.get(id);
			return emote == null ? null : emote.reward();
		}
		return null;
	}

	/** Braucht die Kachel eine Belohnung, die noch nicht abgeholt ist? */
	private static boolean locked(String key) {
		return !Rewards.has(reward(key));
	}

	/** Gesperrt: zieht es der Figur im Menü zur Probe an und sagt, woher es das Teil gibt. */
	private boolean refused(String key) {
		String reward = reward(key);
		if (Rewards.has(reward)) {
			MenuFigure.takeOffTried();
			return false;
		}
		Rewards.refresh(true); // vielleicht gerade abgeholt
		if (key.equals(MenuFigure.tried())) {
			MenuFigure.takeOffTried();
			notice = null;
			return true;
		}
		tryOn(key);
		setNotice(BundleCatalog.lockedHint(reward), true);
		return true;
	}

	private static void tryOn(String key) {
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("hat:")) {
			MenuFigure.tryHat(key, HatCatalog.get(id));
		} else if (key.startsWith("belt:")) {
			MenuFigure.tryBelt(key, BeltCatalog.get(id));
		} else if (key.startsWith("wings:")) {
			MenuFigure.tryWings(key, WingsCatalog.get(id));
		} else if (key.startsWith("buddy:")) {
			MenuFigure.tryBuddy(key, BuddyCatalog.get(id));
		} else if (key.startsWith("builtin:")) {
			MenuFigure.tryCape(key, CapesModule.preview(CapesModule.Cape.valueOf(id.toUpperCase(Locale.ROOT))));
		}
	}

	private void takeAllOff() {
		boolean saved = WornSlots.takeAllOff();
		currentReadAt = 0;
		setNotice(Component.translatable(saved ? "salami.cosmetics.all_off" : "salami.cosmetics.error.save"), !saved);
	}

	/** Emote angeklickt: an der Figur im Menü vorspielen oder, beim Bearbeiten, ins Rad legen bzw. herausnehmen. */
	private void pickEmote(String key) {
		Emote emote = EmoteCatalog.get(key.substring("emote:".length()));
		if (emote == null) {
			return;
		}
		if (editingWheel) {
			if (!EmoteWheel.toggle(emote)) {
				setNotice(Component.translatable("salami.cosmetics.wheel.full"), true);
			}
			return;
		}
		notice = null;
		MenuFigure.showEmote(emote == MenuFigure.shownEmote() ? null : emote);
	}

	/** Cape anlegen. Mit Launcher wird dessen Auswahl geändert, damit beide dasselbe zeigen. */
	private void choose(String key) {
		CapesModule module = CapesModule.instance();
		if (module == null || refused(key)) {
			return;
		}
		if (!module.isEnabled()) {
			SalamiClient.get().modules().setEnabled(module, true);
		}
		Path dir = CapeLibrary.launcherDir();
		try {
			if (dir != null && !key.equals("custom")) {
				String selection = key.equals("none") ? null : key.startsWith("own:") ? key.substring(4) : key;
				CapeLibrary.select(dir, selection);
				module.choose(CapesModule.Cape.LAUNCHER);
			} else {
				module.choose(switch (key) {
					case "none" -> CapesModule.Cape.NONE;
					case "custom" -> CapesModule.Cape.CUSTOM;
					default -> CapesModule.Cape.valueOf(key.substring("builtin:".length()).toUpperCase(Locale.ROOT));
				});
			}
			setNotice(Component.translatable(key.equals("none") ? "salami.cosmetics.removed" : "salami.cosmetics.equipped"), false);
			currentReadAt = 0;
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Cape konnte nicht angelegt werden: {}", e.toString());
			setNotice(Component.translatable("salami.cosmetics.error.save"), true);
		}
		SalamiClient.get().config().markDirty();
	}

	/**
	 * Offizielles Cape anlegen ({@code official:frost}): das Bild vom Server zu den eigenen Capes holen
	 * und auswählen. Der Server kennt das Bild schon, deshalb sehen es alle sofort.
	 */
	private void chooseOfficial(String key) {
		OfficialCapes.Cape cape = OfficialCapes.get(key.substring("official:".length()));
		if (cape == null) {
			return;
		}
		Path dir = CapeLibrary.launcherDir();
		String ownId = OfficialCapes.ownId(cape);
		if (dir != null && CapeLibrary.ownCapes(dir).stream().anyMatch(own -> own.id().equals(ownId))) {
			choose("own:" + ownId); // schon geholt
			return;
		}
		CompletableFuture<byte[]> download = OfficialCapes.download(cape);
		if (download == null) {
			setNotice(Component.translatable("salami.cosmetics.official.error"), true);
			return;
		}
		setNotice(Component.translatable("salami.cosmetics.official.loading", cape.displayName()), false);
		download.whenComplete((png, error) -> minecraft.execute(() -> {
			if (error != null || png == null) {
				SalamiClient.LOG.warn("Offizielles Cape {} nicht geladen: {}", cape.id(), String.valueOf(error));
				setNotice(Component.translatable("salami.cosmetics.official.error"), true);
				return;
			}
			try {
				if (dir != null) {
					CapeLibrary.adoptOfficial(dir, ownId, cape.displayName(), png);
					choose("own:" + ownId);
				} else {
					CapeLibrary.replaceCustom(png);
					choose("custom");
				}
			} catch (CapeLibrary.InvalidCapeException e) {
				setNotice(Component.translatable(e.getMessage()), true);
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.warn("Offizielles Cape konnte nicht gespeichert werden: {}", e.toString());
				setNotice(Component.translatable("salami.cosmetics.error.save"), true);
			}
		}));
	}

	private void upload() {
		FileDialog.open(I18n.get("salami.cosmetics.upload_title"), "PNG", "png", null, file -> {
			Path dir = CapeLibrary.launcherDir();
			try {
				if (dir != null) {
					CapeLibrary.OwnCape added = CapeLibrary.add(dir, file);
					reload();
					choose("own:" + added.id());
				} else {
					CapeLibrary.replaceCustom(file);
					reload();
					choose("custom");
				}
				setNotice(Component.translatable("salami.cosmetics.uploaded"), false);
			} catch (CapeLibrary.InvalidCapeException e) {
				setNotice(Component.translatable(e.getMessage()), true);
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.warn("Cape konnte nicht hochgeladen werden: {}", e.toString());
				setNotice(Component.translatable("salami.cosmetics.error.save"), true);
			}
		});
	}

	private void setNotice(Component text, boolean error) {
		noticeAt = System.currentTimeMillis();
		notice = text;
		noticeError = error;
	}

	// ------------------------------------------------------------------ Layout (UI-Pixel im Fenster)

	/** Reiter, die es gerade gibt: Schilde nur, wenn du mindestens eins wählen kannst. */
	private List<Tab> tabs() {
		List<Tab> tabs = new ArrayList<>(List.of(Tab.values()));
		if (tab != Tab.SHIELDS && ShieldCatalog.available().isEmpty()) {
			tabs.remove(Tab.SHIELDS);
		}
		return tabs;
	}

	/** Reiter nebeneinander über die ganze Breite: {x0, y0, x1, y1}; wer mehr Text hat, bekommt mehr Platz. */
	private int[] tabRect(Tab which) {
		List<Tab> tabs = tabs();
		int gap = 2;
		float text = 0;
		for (Tab t : tabs) {
			text += textWidth(I18n.get(t.key));
		}
		float extra = (RIGHT - LEFT - (tabs.size() - 1) * gap - text) / tabs.size();
		float x = LEFT;
		for (Tab t : tabs) {
			float w = textWidth(I18n.get(t.key)) + extra;
			if (t == which) {
				return new int[] {Math.round(x), TAB_Y, Math.round(x + w), TAB_Y + TAB_H};
			}
			x += w + gap;
		}
		throw new IllegalArgumentException(String.valueOf(which));
	}

	private float textWidth(String text) {
		return Archivo.width(font, Archivo.Face.BOLD, text, 7F);
	}

	private int[] filterRect(Filter which) {
		int x = LEFT;
		for (Filter f : Filter.values()) {
			int w = Math.round(Archivo.width(font, Archivo.Face.TEXT, f.label(), 6.3F)) + (f == Filter.FAVORITES ? 21 : 12);
			if (f == which) {
				return new int[] {x, FILTER_Y, x + w, FILTER_Y + FILTER_H};
			}
			x += w + 3;
		}
		throw new IllegalArgumentException(String.valueOf(which));
	}

	/** Was Suche und Filter übrig lassen. */
	private List<Card> shown() {
		if (tab == Tab.MINIME) {
			return cards;
		}
		String search = query.trim().toLowerCase(Locale.ROOT);
		List<String> favorites = Favorites.list(FAVORITES);
		return cards.stream().filter(card -> {
			boolean item = isItem(card.key());
			if (!search.isEmpty() && (!item || !card.label().toLowerCase(Locale.ROOT).contains(search))) {
				return false;
			}
			return switch (filter) {
				case ALL -> true;
				case FAVORITES -> item && favorites.contains(card.key());
				case MINE -> item && !locked(card.key());
				case LOCKED -> item && locked(card.key());
			};
		}).toList();
	}

	/** Ein richtiges Teil, nicht „Kein Hut“ oder „Hochladen“. */
	private static boolean isItem(String key) {
		return !key.equals("none") && !key.endsWith(":none") && !key.equals("upload") && !key.startsWith("minime:");
	}

	private static int rows(List<Card> shown) {
		return (shown.size() + COLUMNS - 1) / COLUMNS;
	}

	private void clampScroll(List<Card> shown) {
		scrollRow = Math.max(0, Math.min(scrollRow, rows(shown) - ROWS));
	}

	/** Rechteck der Kachel {@code index} oder {@code null}, wenn ihre Reihe gerade nicht zu sehen ist. */
	private int @Nullable [] cardRect(int index) {
		int row = index / COLUMNS - scrollRow;
		if (row < 0 || row >= ROWS) {
			return null;
		}
		float w = (RIGHT - LEFT - (COLUMNS - 1) * GAP) / (float) COLUMNS;
		int x = Math.round(LEFT + index % COLUMNS * (w + GAP));
		int y = GRID_Y + row * (CARD_H + GAP);
		return new int[] {x, y, x + (int) w, y + CARD_H};
	}

	private static int[] heart(int[] card) {
		return new int[] {card[2] - 15, card[1], card[2], card[1] + 15};
	}

	/** Namensfeld im Reiter Mini Me: {x0, y0, x1, y1}. */
	private static int[] nameField() {
		return new int[] {LEFT + 17, FILTER_Y - 1, LEFT + 127, FILTER_Y + 14};
	}

	private int[] nameButton() {
		int[] field = nameField();
		return new int[] {field[2] + 4, field[1], field[2] + 16 + Math.round(textWidth(I18n.get("salami.cosmetics.minime.apply"))), field[3]};
	}

	/** Knopf für einen Platz im Reiter Buddys, rechts in der unteren Leiste. */
	private int[] placeButton(BuddyModule.Place which) {
		int x = BAR[2] - 4;
		BuddyModule.Place[] places = BuddyModule.Place.values();
		for (int i = places.length - 1; i >= 0; i--) {
			int w = Math.round(textWidth(placeLabel(places[i]))) + 12;
			x -= w;
			if (places[i] == which) {
				return new int[] {x, BAR[1] + 4, x + w, BAR[3] - 4};
			}
			x -= 2;
		}
		throw new IllegalArgumentException(String.valueOf(which));
	}

	private int[] playButton() {
		int w = Math.round(textWidth(I18n.get("salami.cosmetics.emote.show"))) + 16;
		return new int[] {BAR[2] - 5 - w, BAR[1] + 4, BAR[2] - 5, BAR[3] - 4};
	}

	private static final int WHEEL_HEAD_Y = 243;

	private String wheelAction() {
		return I18n.get(editingWheel ? "salami.cosmetics.wheel.done" : "salami.cosmetics.wheel.edit");
	}

	private static int[] wheelRect(int index) {
		int x = 8 + Math.round(index % 4 * 38.5F);
		int y = 255 + index / 4 * 23;
		return new int[] {x, y, x + 35, y + 21};
	}

	private static boolean inside(int[] r, double x, double y) {
		return SalamiWindow.inside(r, x, y);
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.extractBackground(graphics, mouseX, mouseY, partialTick);
	*///?} else {
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.renderBackground(graphics, mouseX, mouseY, partialTick);
	//?}
		SalamiWindow.backdrop(graphics, width, height, 1F);
	}

	@Override
	//? if >=26.1 {
	/*public void extractRenderState(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.extractRenderState(g, mouseX, mouseY, partialTick);
	*///?} else {
	public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.render(g, mouseX, mouseY, partialTick);
	//?}
		TextInput.sync(this, isTyping());
		anim.frame();
		canvas = FigureStage.canvas(width, height);
		int mx = (int) Math.floor(canvas.x(mouseX));
		int my = (int) Math.floor(canvas.y(mouseY));
		refresh();
		List<Card> shown = shown();
		clampScroll(shown);

		g.pose().pushMatrix();
		g.pose().translate(canvas.ox(), canvas.oy());
		g.pose().scale(canvas.scale(), canvas.scale());
		stage.draw(g, font, canvas, anim, mx, my);
		if (tab == Tab.EMOTES) {
			renderWheel(g, mx, my);
		} else {
			WornSlots.draw(g, font, mx, my);
		}
		FigureStage.head(g, font, I18n.get("salami.cosmetics.title"), query, I18n.get("salami.cosmetics.search"), searchFocused, mx, my);
		renderTabs(g, mx, my);
		if (tab == Tab.MINIME) {
			renderNameRow(g, mx, my);
		} else {
			renderFilters(g, shown, mx, my);
		}
		for (int i = 0; i < shown.size(); i++) {
			int[] r = cardRect(i);
			if (r != null) {
				renderCard(g, shown.get(i), r, mx, my);
			}
		}
		if (shown.isEmpty()) {
			Archivo.centered(g, font, Archivo.Face.TEXT, I18n.get(filter == Filter.FAVORITES && query.isBlank()
				? "salami.cosmetics.no_favorites" : "salami.cosmetics.nothing_found"), (LEFT + RIGHT) / 2F, GRID_Y + 60, 8F, RIGHT - LEFT - 20, DIM);
		}
		renderScrollbar(g, rows(shown));
		renderBar(g, mx, my);
		g.pose().popMatrix();
	}

	/** Neues vom Server, während das Menü offen ist; dazu einmal pro Sekunde, was angelegt ist. */
	private void refresh() {
		if (tab == Tab.EMOTES && emoteRevision != EmoteCatalog.revision()
			|| tab == Tab.HATS && (hatRevision != HatCatalog.revision() || buddyRevision != BuddyCatalog.revision())
			|| tab == Tab.BELTS && beltRevision != BeltCatalog.revision()
			|| tab == Tab.WINGS && wingsRevision != WingsCatalog.revision()
			|| tab == Tab.SHIELDS && shieldRevision != ShieldCatalog.revision()
			|| tab == Tab.BUDDIES && buddyRevision != BuddyCatalog.revision()
			|| tab == Tab.CAPES && capeRevision != OfficialCapes.revision()
			|| rewardRevision != Rewards.revision()) {
			if (rewardRevision != Rewards.revision()) {
				MenuFigure.takeOffTried();
				if (noticeError) {
					notice = null; // „gesperrt“ stimmt vielleicht nicht mehr
				}
			}
			reload();
		}
		long now = System.currentTimeMillis();
		if (now - currentReadAt > 1_000L) {
			currentKeys = current();
			currentReadAt = now;
		}
		if (notice != null && now - noticeAt > NOTICE_MS) {
			notice = null;
		}
	}

	private void renderTabs(GuiGraphics g, int mx, int my) {
		for (Tab t : tabs()) {
			int[] r = tabRect(t);
			boolean active = t == tab;
			boolean hover = !active && inside(r, mx, my);
			if (active || hover) {
				GuiDraw.rounded(g, r[0], r[1], r[2] - r[0], r[3] - r[1], Schnitt.R_FIELD, active ? 0xFFD2352F : CARD);
			}
			int color = active ? Schnitt.WHITE : hover ? Schnitt.CREAM : 0xFFE2CBBD;
			String label = I18n.get(t.key);
			Archivo.Face face = active ? Archivo.Face.BOLD : Archivo.Face.TEXT;
			float room = r[2] - r[0] - 16;
			float w = Math.min(room, Archivo.width(font, face, label, 7F));
			float x = (r[0] + r[2] - w - 11) / 2F;
			ModIcons.draw(g, "tab_" + t.name().toLowerCase(Locale.ROOT), Math.round(x), r[1] + 5, 8, color);
			Archivo.fitted(g, font, face, label, Math.round(x) + 11, r[1] + TAB_H / 2F, 7F, room, color);
		}
	}

	private void renderFilters(GuiGraphics g, List<Card> shown, int mx, int my) {
		for (Filter f : Filter.values()) {
			int[] r = filterRect(f);
			boolean active = f == filter;
			boolean hover = !active && inside(r, mx, my);
			GuiDraw.rounded(g, r[0], r[1], r[2] - r[0], r[3] - r[1], 6, active ? Schnitt.CREAM : hover ? CARD_HI : CARD);
			int color = active ? 0xFF2A1614 : Schnitt.CREAM;
			int x = r[0] + 6;
			if (f == Filter.FAVORITES) {
				ModIcons.draw(g, "heart", x, r[1] + 3, 7, color);
				x += 9;
			}
			Archivo.fitted(g, font, active ? Archivo.Face.BOLD : Archivo.Face.TEXT, f.label(), x, r[1] + FILTER_H / 2F, 6.3F, r[2] - x - 4, color);
		}
		long items = shown.stream().filter(card -> isItem(card.key())).count();
		Archivo.right(g, font, Archivo.Face.TEXT, I18n.get(items == 1 ? "salami.cosmetics.count_one" : "salami.cosmetics.count", items), RIGHT, FILTER_Y + FILTER_H / 2F, 6.3F, 90, DIM);
	}

	/** Tatsächlich belegte Taste für das Emote-Rad (für Hinweistexte). */
	private static Component emoteKey() {
		KeyMapping key = SalamiClient.get().emoteKey();
		return key.isUnbound() ? Component.translatable("salami.setting.unbound") : key.getTranslatedKeyMessage();
	}

	/** Tatsächlich belegte Taste zum Wechseln der Ansicht (Standard F5). */
	private Component perspectiveKey() {
		KeyMapping key = minecraft.options.keyTogglePerspective;
		return key.isUnbound() ? Component.translatable("salami.setting.unbound") : key.getTranslatedKeyMessage();
	}

	private void renderCard(GuiGraphics g, Card card, int[] r, int mx, int my) {
		String key = card.key();
		int w = r[2] - r[0];
		boolean hover = inside(r, mx, my);
		Emote emote = key.startsWith("emote:") ? EmoteCatalog.get(key.substring("emote:".length())) : null;
		int wheelAt = editingWheel && emote != null ? EmoteWheel.firstPage().indexOf(emote) : -1;
		boolean worn = editingWheel ? wheelAt >= 0 : currentKeys.contains(key) || emote != null && emote == MenuFigure.shownEmote();
		boolean trying = key.equals(MenuFigure.tried());
		boolean locked = locked(key);
		GuiDraw.rounded(g, r[0], r[1], w, CARD_H, Schnitt.R_CARD, worn ? hover ? WORN_HI : WORN : hover || trying ? CARD_HI : CARD);
		renderPicture(g, card, r, locked && !trying ? 0x70FFFFFF : 0xFFFFFFFF);
		if (worn || trying) {
			frame(g, r, worn ? Schnitt.CREAM : BUNDLE);
		}

		String place = worn && key.startsWith("buddy:") ? wornPlace(key.substring("buddy:".length())) : null;
		String badge = key.startsWith("own:") || key.equals("custom") ? I18n.get("salami.cosmetics.own_badge")
			: key.startsWith("official:") ? I18n.get("salami.cosmetics.official_badge")
			: locked ? BundleCatalog.lockedBadge(reward(key)) : place;
		boolean mark = worn || locked;
		int room = w - 10 - (mark ? 13 : 0);
		List<String> lines = badge != null ? List.of(card.label()) : Archivo.twoLines(font, Archivo.Face.BOLD, card.label(), 7F, room);
		float base = r[3] - (badge != null || lines.size() > 1 ? 16.5F : 9F);
		for (String line : lines) {
			Archivo.fitted(g, font, Archivo.Face.BOLD, line, r[0] + 5, base, 7F, badge != null && lines.size() == 1 ? w - 10 : room, Schnitt.CREAM);
			base += 8.5F;
		}
		if (badge != null) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, badge, r[0] + 5, r[3] - 7.5F, 5.7F, room, worn ? Schnitt.CREAM : BUNDLE);
		}
		if (worn) {
			GuiDraw.rounded(g, r[2] - 15, r[3] - 15, 11, 11, 5, Schnitt.CREAM);
			if (wheelAt >= 0) {
				Archivo.centered(g, font, Archivo.Face.BOLD, String.valueOf(wheelAt + 1), r[2] - 9.5F, r[3] - 9.5F, 7F, 10, WORN);
			} else {
				ModIcons.draw(g, "menu_check", r[2] - 13, r[3] - 13, 7, WORN);
			}
		} else if (locked) {
			ModIcons.draw(g, "menu_lock", r[2] - 13, r[3] - 13, 8, DIM);
		}
		if (isItem(key)) {
			boolean loved = Favorites.list(FAVORITES).contains(key);
			boolean over = inside(heart(r), mx, my);
			ModIcons.draw(g, loved ? "heart_filled" : "heart", r[2] - 13, r[1] + 5, 8, loved ? HEART : over ? Schnitt.CREAM : DIM);
		}
	}

	/** Kräftiger Rahmen innen an der Karte. */
	private static void frame(GuiGraphics g, int[] r, int color) {
		GuiDraw.roundedOutline(g, r[0], r[1], r[2] - r[0], r[3] - r[1], Schnitt.R_CARD, color);
		GuiDraw.roundedOutline(g, r[0] + 1, r[1] + 1, r[2] - r[0] - 2, r[3] - r[1] - 2, Schnitt.R_CARD - 1, color);
	}

	/** Bild einer Kachel: das Teil an deiner Figur, ein Cape von vorn, ein Gesicht (Mini Me) oder ein Zeichen. */
	private void renderPicture(GuiGraphics g, Card card, int[] r, int tint) {
		String key = card.key();
		int cx = (r[0] + r[2]) / 2;
		if (key.equals("none") || key.endsWith(":none")) {
			ModIcons.draw(g, "menu_close", cx - 9, r[1] + 30, 18, currentKeys.contains(key) ? Schnitt.CREAM : 0xFF7A5A52);
			return;
		}
		if (key.equals("upload")) {
			ModIcons.draw(g, "menu_plus", cx - 11, r[1] + 28, 22, Schnitt.CREAM);
			return;
		}
		if (key.startsWith("minime:")) {
			renderFace(g, miniMeTexture(), cx - 18, r[1] + 20, 36);
			return;
		}
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("shield:")) {
			ShieldCatalog.Shield shield = ShieldCatalog.get(id);
			Identifier front = shield == null ? null : ShieldTextures.texture(shield, ShieldsModule.animationsOn());
			if (front != null) {
				// Vorderseite des Schildes: im 64x64-Layout bei (1,1), 12x22 Pixel
				int size = ShieldTextures.size(shield);
				int k = size / 64;
				g.blit(GuiDraw.TEXTURED, front, cx - 18, r[1] + 7, k, k, 36, 66, 12 * k, 22 * k, size, size, tint);
			}
			return;
		}
		Identifier figure = figurePicture(key, id);
		if (figure != null) {
			int w = Math.min(r[2] - r[0] - 4, 76);
			int h = w * FigureIcons.H / FigureIcons.W;
			FigureIcons.blit(g, figure, cx - w / 2, r[1] + 3, w, h, tint);
			return;
		}
		if (!key.startsWith("builtin:") && !key.startsWith("official:") && !key.startsWith("own:") && !key.equals("custom")) {
			return; // wird gerade gezeichnet
		}
		Identifier texture = card.texture();
		int size = card.textureWidth();
		OfficialCapes.Cape official = key.startsWith("official:") ? OfficialCapes.get(id) : null;
		if (official != null) {
			texture = OfficialCapes.preview(official);
			size = official.width();
		}
		if (card.builtin() != null) {
			ClientAsset.Texture painted = CapesModule.preview(card.builtin());
			int scale = AnimatedCapes.shownScale(card.builtin().name().toLowerCase(Locale.ROOT));
			texture = painted != null ? painted.texturePath() : null;
			size = scale > 0 ? 64 * scale : STATIC_SIZE;
		}
		if (texture != null) {
			FigureIcons.cape(g, texture, size, cx - 20, r[1] + 7, 40, 64, tint);
		} else {
			boolean loading = card.builtin() != null || official != null; // wird gerade gemalt oder geladen
			Archivo.centered(g, font, Archivo.Face.BOLD, loading ? "…" : "?", cx, r[1] + 38, 12F, 40, loading ? DIM : HEART);
		}
	}

	/** Teil oder Emote an der eigenen Figur; {@code null}, solange es gezeichnet wird oder es kein solches Bild gibt. */
	private static @Nullable Identifier figurePicture(String key, String id) {
		if (key.startsWith("hat:")) {
			Hat hat = HatCatalog.get(id);
			return hat == null ? null : FigureIcons.hat(hat);
		}
		if (key.startsWith("belt:")) {
			Belt belt = BeltCatalog.get(id);
			return belt == null ? null : FigureIcons.belt(belt);
		}
		if (key.startsWith("wings:")) {
			Wings wings = WingsCatalog.get(id);
			return wings == null ? null : FigureIcons.wings(wings);
		}
		if (key.startsWith("buddy:")) {
			Hat buddy = BuddyCatalog.get(id);
			return buddy == null ? null : FigureIcons.buddy(buddy);
		}
		if (key.startsWith("emote:")) {
			Emote emote = EmoteCatalog.get(id);
			return emote == null ? null : FigureIcons.emote(emote);
		}
		return null;
	}

	/** Wo dieser Buddy gerade ist, für die Zeile unter seinem Namen; {@code null}, wenn er nicht dabei ist. */
	private static @Nullable String wornPlace(String id) {
		return BuddyModule.ownAll().stream().filter(wish -> wish.buddy().id().equals(id))
			.map(wish -> placeLabel(wish.place())).findFirst().orElse(null);
	}

	/** Gesicht des Mini-Me-Skins (mit Kopfbedeckungs-Schicht) als Quadrat. */
	private void renderFace(GuiGraphics g, Identifier texture, int x, int y, int size) {
		g.blit(GuiDraw.TEXTURED, texture, x, y, 8f, 8f, size, size, 8, 8, 64, 64);
		g.blit(GuiDraw.TEXTURED, texture, x, y, 40f, 8f, size, size, 8, 8, 64, 64);
	}

	private Identifier miniMeTexture() {
		MiniMeModule mini = MiniMeModule.instance();
		MiniMeSkins.Skin skin = mini == null ? null : MiniMeSkins.get(mini.name());
		return skin != null ? skin.texture() : DefaultPlayerSkin.getDefaultTexture();
	}

	/** Die erste Seite des Emote-Rads unter der Figur. */
	private void renderWheel(GuiGraphics g, int mx, int my) {
		WornSlots.head(g, font, I18n.get("key.salami.emotes"), wheelAction(), WHEEL_HEAD_Y, mx, my);
		List<@Nullable Emote> wheel = EmoteWheel.firstPage();
		for (int i = 0; i < EmoteWheel.SLOTS; i++) {
			int[] r = wheelRect(i);
			Emote emote = i < wheel.size() ? wheel.get(i) : null;
			boolean hover = emote != null && inside(r, mx, my);
			GuiDraw.rounded(g, r[0], r[1], 35, 21, Schnitt.R_FIELD, hover ? FigureStage.RED_DARK_HI : FigureStage.RED_DARK);
			Identifier texture = emote == null ? null : FigureIcons.emote(emote);
			if (texture != null) {
				FigureIcons.blit(g, texture, r[0] + 9, r[1] + 1, 20, 19, 0xFFFFFFFF);
			}
			Archivo.fitted(g, font, Archivo.Face.TEXT, String.valueOf(i + 1), r[0] + 3, r[1] + 6, 5.7F, 8, FigureStage.ON_RED);
		}
	}

	/** Gesicht, Namensfeld, Übernehmen und der Ladezustand des Skins. */
	private void renderNameRow(GuiGraphics g, int mx, int my) {
		int[] field = nameField();
		renderFace(g, miniMeTexture(), LEFT, field[1] + 1, 13);
		Schnitt.box(g, field[0], field[1], field[2] - field[0], field[3] - field[1], Schnitt.R_FIELD, 0xFF140B0A, nameFocused ? Schnitt.CREAM : 0);
		FigureStage.field(g, font, nameBuffer, I18n.get("salami.cosmetics.minime.placeholder"), field[0] + 5, field, nameFocused);
		int[] b = nameButton();
		button(g, b, I18n.get("salami.cosmetics.minime.apply"), inside(b, mx, my));
		MiniMeModule mini = MiniMeModule.instance();
		String name = mini == null ? "" : mini.name();
		if (!name.isEmpty()) {
			MiniMeSkins.State state = MiniMeSkins.state(name);
			String key = switch (state) {
				case LOADING -> "salami.cosmetics.minime.loading";
				case READY -> "salami.cosmetics.minime.ready";
				case NOT_FOUND -> "salami.cosmetics.minime.not_found";
				case UNREACHABLE -> "salami.cosmetics.minime.unreachable";
			};
			boolean bad = state == MiniMeSkins.State.NOT_FOUND || state == MiniMeSkins.State.UNREACHABLE;
			Archivo.fitted(g, font, Archivo.Face.TEXT, I18n.get(key, name), b[2] + 8, (b[1] + b[3]) / 2F, 6.3F, RIGHT - b[2] - 8,
				bad ? Schnitt.WARNING : DIM);
		}
	}

	private void button(GuiGraphics g, int[] r, String label, boolean hover) {
		GuiDraw.rounded(g, r[0], r[1], r[2] - r[0], r[3] - r[1], Schnitt.R_FIELD, hover ? Schnitt.MEAT_HI : 0xFFD2352F);
		Archivo.centered(g, font, Archivo.Face.BOLD, label, (r[0] + r[2]) / 2F, (r[1] + r[3]) / 2F, 7F, r[2] - r[0] - 6, Schnitt.WHITE);
	}

	/** Die helle Leiste unten: Meldung, Emote-Probe, Platz des nächsten Buddys oder das laufende Bundle. */
	private void renderBar(GuiGraphics g, int mx, int my) {
		GuiDraw.rounded(g, BAR[0], BAR[1], BAR[2] - BAR[0], BAR[3] - BAR[1], Schnitt.R_CARD, Schnitt.CREAM);
		int right = BAR[2] - 7;
		if (tab == Tab.BUDDIES) {
			BuddyModule.Place next = nextPlace();
			for (BuddyModule.Place place : BuddyModule.Place.values()) {
				int[] r = placeButton(place);
				right = Math.min(right, r[0] - 6);
				boolean active = next == place;
				if (active || inside(r, mx, my)) {
					GuiDraw.rounded(g, r[0], r[1], r[2] - r[0], r[3] - r[1], Schnitt.R_FIELD, active ? 0xFFD2352F : 0xFFE6D2C1);
				}
				Archivo.centered(g, font, active ? Archivo.Face.BOLD : Archivo.Face.TEXT, placeLabel(place), (r[0] + r[2]) / 2F,
					(r[1] + r[3]) / 2F, 6.7F, r[2] - r[0] - 4, active ? Schnitt.WHITE : Schnitt.ON_CREAM);
			}
			barText(g, notice != null ? notice.getString() : I18n.get("salami.cosmetics.buddy.next"), right, notice != null && noticeError);
			return;
		}
		if (notice != null) {
			barText(g, notice.getString(), right, noticeError);
			return;
		}
		if (tab == Tab.EMOTES && editingWheel) {
			barText(g, I18n.get("salami.cosmetics.wheel.help"), right, false);
			return;
		}
		Emote emote = MenuFigure.shownEmote();
		if (tab == Tab.EMOTES && emote != null) {
			float middle = (BAR[1] + BAR[3]) / 2F;
			boolean locked = !Rewards.has(emote.reward());
			if (!locked) {
				int[] r = playButton();
				button(g, r, I18n.get("salami.cosmetics.emote.show"), inside(r, mx, my));
				right = r[0] - 6;
			}
			float x = BAR[0] + 7 + Archivo.fitted(g, font, Archivo.Face.BOLD, emote.displayName(), BAR[0] + 7, middle, 7F, 110, Schnitt.ON_CREAM) + 6;
			Archivo.fitted(g, font, Archivo.Face.TEXT, locked ? BundleCatalog.lockedHint(emote.reward()).getString()
				: I18n.get("salami.cosmetics.emote.trying"), x, middle, 6.7F, right - x, Schnitt.ON_CREAM);
			return;
		}
		BundleCatalog.Bundle bundle = tab == Tab.HATS || tab == Tab.BELTS || tab == Tab.WINGS ? BundleCatalog.running() : null;
		if (bundle != null && !bundle.items().isEmpty()) {
			float middle = (BAR[1] + BAR[3]) / 2F;
			int total = bundle.items().size();
			int have = (int) bundle.items().stream().filter(item -> Rewards.has(item.reward())).count();
			float x = BAR[0] + 7 + Archivo.fitted(g, font, Archivo.Face.BOLD, bundle.displayName(), BAR[0] + 7, middle, 7F, 100, Schnitt.ON_CREAM) + 7;
			String text = I18n.get("salami.cosmetics.bundle.progress", have, total) + " · " + bundle.remaining().getString();
			float w = Archivo.right(g, font, Archivo.Face.TEXT, text, right, middle, 6.7F, 150, Schnitt.ON_CREAM);
			int barX = Math.round(x);
			int barW = Math.round(right - w - 7) - barX;
			GuiDraw.rounded(g, barX, Math.round(middle) - 2, barW, 5, 2, 0xFFDCC3B0);
			if (have > 0) {
				GuiDraw.rounded(g, barX, Math.round(middle) - 2, Math.max(5, barW * have / total), 5, 2, 0xFFD2352F);
			}
			return;
		}
		barText(g, I18n.get(switch (tab) {
			case HATS -> "salami.cosmetics.hat.info";
			case BELTS -> "salami.cosmetics.belt.info";
			case WINGS -> "salami.cosmetics.wings.info";
			case SHIELDS -> "salami.cosmetics.shield.info";
			case EMOTES -> "salami.cosmetics.emote.info";
			case MINIME -> "salami.cosmetics.minime.info";
			default -> "salami.cosmetics.info";
		}, emoteKey().getString()), right, false);
	}

	/** Text in der hellen Leiste: eine Zeile, längerer in zwei etwas kleineren. */
	private void barText(GuiGraphics g, String text, int right, boolean error) {
		int color = error ? ERROR_ON_CREAM : Schnitt.ON_CREAM;
		int x = BAR[0] + 7;
		int room = right - x;
		float middle = (BAR[1] + BAR[3]) / 2F;
		if (Archivo.width(font, Archivo.Face.TEXT, text, 7F) <= room) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, text, x, middle, 7F, room, color);
			return;
		}
		List<String> lines = Archivo.twoLines(font, Archivo.Face.TEXT, text, 6F, room);
		for (int i = 0; i < lines.size(); i++) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, lines.get(i), x, middle + (i * 2 - lines.size() + 1) * 4F, 6F, room, color);
		}
	}

	/** Schmale Leiste rechts neben den Karten, nur wenn nicht alle Reihen passen. */
	private void renderScrollbar(GuiGraphics g, int rows) {
		if (rows <= ROWS) {
			return;
		}
		int height = ROWS * (CARD_H + GAP) - GAP;
		int thumb = Math.max(14, height * ROWS / rows);
		int offset = (height - thumb) * scrollRow / Math.max(1, rows - ROWS);
		GuiDraw.rounded(g, RIGHT + 4, GRID_Y, 3, height, 1, 0xFF140B0A);
		GuiDraw.rounded(g, RIGHT + 4, GRID_Y + offset, 3, thumb, 1, DIM);
	}

	// ------------------------------------------------------------------ Eingabe

	/** Reiter wechseln; Suche und Filter fangen neu an. */
	private void open(Tab next) {
		if (nameFocused) {
			applyName();
			nameFocused = false;
		}
		tab = next;
		scrollRow = 0;
		notice = null;
		filter = Filter.ALL;
		query = "";
		editingWheel = false;
		MenuFigure.reset();
		stage.face(fromBehind(next));
		reload();
		currentReadAt = 0;
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		double x = canvas.x(event.x());
		double y = canvas.y(event.y());
		if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) {
			return super.mouseClicked(event, doubleClick);
		}
		searchFocused = inside(FigureStage.SEARCH, x, y);
		if (searchFocused) {
			nameFocused = false;
			return true;
		}
		if (inside(FigureStage.CLOSE, x, y)) {
			onClose();
			return true;
		}
		if (stage.pressed(x, y) || clickStage(x, y)) {
			return true;
		}
		if (tab == Tab.MINIME) {
			boolean apply = inside(nameButton(), x, y);
			nameFocused = inside(nameField(), x, y);
			if (apply) {
				applyName();
			}
			if (apply || nameFocused) {
				return true;
			}
		} else {
			for (Filter f : Filter.values()) {
				if (inside(filterRect(f), x, y)) {
					filter = f;
					scrollRow = 0;
					return true;
				}
			}
		}
		for (Tab t : tabs()) {
			if (t != tab && inside(tabRect(t), x, y)) {
				open(t);
				return true;
			}
		}
		if (tab == Tab.BUDDIES) {
			for (BuddyModule.Place place : BuddyModule.Place.values()) {
				if (inside(placeButton(place), x, y)) {
					chooseBuddyPlace(place);
					return true;
				}
			}
		}
		Emote emote = MenuFigure.shownEmote();
		if (tab == Tab.EMOTES && emote != null && notice == null && !editingWheel && Rewards.has(emote.reward()) && inside(playButton(), x, y)) {
			playEmote("emote:" + emote.id());
			return true;
		}
		List<Card> shown = shown();
		for (int i = 0; i < shown.size(); i++) {
			int[] r = cardRect(i);
			if (r != null && inside(r, x, y)) {
				String key = shown.get(i).key();
				if (isItem(key) && inside(heart(r), x, y)) {
					Favorites.toggle(FAVORITES, key);
				} else {
					pick(key);
				}
				return true;
			}
		}
		return super.mouseClicked(event, doubleClick);
	}

	/** Klick unter der Figur: Plätze führen zu ihrem Reiter, das Rad spielt vor oder wird bearbeitet. */
	private boolean clickStage(double x, double y) {
		if (tab != Tab.EMOTES) {
			Tab slot = WornSlots.hit(x, y);
			if (WornSlots.hitTakeOff(font, x, y)) {
				takeAllOff();
			} else if (slot == null) {
				return false;
			} else if (slot != tab) {
				open(slot);
			}
			return true;
		}
		if (inside(WornSlots.action(font, wheelAction(), WHEEL_HEAD_Y), x, y)) {
			editingWheel = !editingWheel;
			notice = null;
			return true;
		}
		List<@Nullable Emote> wheel = EmoteWheel.firstPage();
		for (int i = 0; i < wheel.size(); i++) {
			if (wheel.get(i) != null && inside(wheelRect(i), x, y)) {
				pickEmote("emote:" + wheel.get(i).id());
				return true;
			}
		}
		return false;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		return stage.dragged(dragX / canvas.scale()) || super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		stage.released();
		return super.mouseReleased(event);
	}

	/**
	 * Kachel wählen, als hätte man sie angeklickt: {@code builtin:prism}, {@code official:frost},
	 * {@code own:<id>}, {@code hat:beanie}, {@code belt:katana}, {@code wings:cloud_wings}, {@code shield:frost},
	 * {@code buddy:drone_buddy}, {@code buddyplace:follow}, {@code emote:wave} (spielt es an der Figur vor),
	 * {@code minime:head}, {@code upload} …
	 */
	public void pick(String key) {
		if (key.equals("upload")) {
			upload();
		} else if (key.startsWith("official:")) {
			chooseOfficial(key);
		} else if (key.startsWith("hat:")) {
			chooseHat(key);
		} else if (key.startsWith("belt:")) {
			chooseBelt(key);
		} else if (key.startsWith("wings:")) {
			chooseWings(key);
		} else if (key.startsWith("shield:")) {
			chooseShield(key);
		} else if (key.startsWith("buddyplace:")) {
			chooseBuddyPlace(BuddyModule.Place.valueOf(key.substring("buddyplace:".length()).toUpperCase(Locale.ROOT)));
		} else if (key.startsWith("buddy:")) {
			chooseBuddy(key);
		} else if (key.startsWith("emote:")) {
			pickEmote(key);
		} else if (key.startsWith("minime:")) {
			chooseMiniMe(key);
		} else {
			choose(key);
		}
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (SalamiMenuScreen.closeOnMenuKey(minecraft, event, isTyping())) {
			return true;
		}
		if (!isTyping()) {
			return super.keyPressed(event);
		}
		switch (event.key()) {
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> {
				if (nameFocused) {
					applyName();
				}
				nameFocused = false;
				searchFocused = false;
			}
			case InputConstants.KEY_ESCAPE -> {
				nameFocused = false;
				searchFocused = false;
				query = "";
			}
			case InputConstants.KEY_BACKSPACE -> {
				if (searchFocused && !query.isEmpty()) {
					query = query.substring(0, query.length() - 1);
				} else if (nameFocused && !nameBuffer.isEmpty()) {
					nameBuffer = nameBuffer.substring(0, nameBuffer.length() - 1);
				}
			}
			default -> {
				// Zeichen kommen über charTyped
			}
		}
		return true;
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		if (!isTyping()) {
			return super.charTyped(event);
		}
		String typed = event.codepointAsString();
		if (searchFocused) {
			if (event.isAllowedChatCharacter() && query.length() < 32) {
				query += typed;
				scrollRow = 0;
			}
		} else if (typed.matches("[A-Za-z0-9_]") && nameBuffer.length() < 16) {
			// Minecraft-Namen: nur Buchstaben, Ziffern, _ und höchstens 16 Zeichen
			nameBuffer += typed;
		}
		return true;
	}

	@Override
	public void removed() {
		if (nameFocused) {
			applyName();
		}
		releasePreviews();
		MenuFigure.reset();
		FigureIcons.clear();
		super.removed();
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		if (scrollY != 0) {
			scrollRow -= (int) Math.signum(scrollY);
			clampScroll(shown());
		}
		return true;
	}
}
