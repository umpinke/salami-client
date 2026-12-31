package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.CapePictures;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.BundleCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.ShopCatalog;
import dev.salamiclient.cosmetics.Unlock;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Outfit;
import dev.salamiclient.cosmetics.outfits.OutfitStore;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.cosmetics.outfits.Wearing;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.gui.figure.FigureIcons;
import dev.salamiclient.gui.figure.FigureStage;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.gui.figure.OutfitPictures;
import dev.salamiclient.gui.figure.Picture;
import dev.salamiclient.gui.figure.WornSlots;
import dev.salamiclient.gui.skin.anschnitt.Archivo;
import dev.salamiclient.gui.skin.anschnitt.Schnitt;
import dev.salamiclient.gui.wardrobe.CardGrid;
import dev.salamiclient.gui.wardrobe.CardMenu;
import dev.salamiclient.gui.wardrobe.Entry;
import dev.salamiclient.gui.wardrobe.EntryCard;
import dev.salamiclient.gui.wardrobe.Kit;
import dev.salamiclient.gui.wardrobe.Notes;
import dev.salamiclient.gui.wardrobe.OutfitBar;
import dev.salamiclient.gui.wardrobe.PlaceRow;
import dev.salamiclient.gui.wardrobe.QuickSlots;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.module.Module;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;

/**
 * Die Garderobe: links deine Figur mit dem Outfit und allen Plätzen, daneben die Bereiche als Kacheln, rechts die Teile. Wer
 * auf einem Teil stehen bleibt, sieht es an der Figur (auch Gesperrtes – nur dort, nichts davon geht an andere); ein Klick
 * legt es an oder ab. Mit dem Launcher ist es dieselbe Cape-Auswahl wie dort; eigene Bilder sehen andere Salami-Spieler erst
 * nach der Freigabe durch einen Admin.
 *
 * <p>Hüte, Körperteile, Flügel, Buddys, Emotes und die offiziellen Capes kommen als Listen vom Salami-Server
 * ({@link dev.salamiclient.cosmetics.Catalogs}) – kommt dort etwas dazu, baut sich das Menü neu auf. Was der Spieler noch
 * nicht verdient hat ({@link Rewards}), steht hinten und trägt ein Schloss.
 */
public final class CosmeticsScreen extends Screen {
	private static final String FAVORITES = "cosmeticFavorites";
	private static final int X = 239;
	private static final int RIGHT = FigureStage.RIGHT;
	private static final int GRID_Y = 49;
	private static final int GRID_H = 226;
	private static final int ROW_Y = 32;
	private static final int CHIP_H = 13;
	private static final int[] HINT = {X, 280, RIGHT, 297};
	private static final int[] UPLOAD = {476, ROW_Y, RIGHT, ROW_Y + CHIP_H};
	private static final int[] NAME_FIELD = {X, ROW_Y, X + 106, ROW_Y + 17};
	private static final CardGrid.Measure CARDS = new CardGrid.Measure(5, 55, 58, 59, 62);
	private static final CardGrid.Measure TALL = new CardGrid.Measure(5, 55, 88, 59, 92);
	private static final CardGrid.Measure OUTFITS = new CardGrid.Measure(4, 69, 110, 74, 115);
	private static final CardGrid.Measure EMOTES = new CardGrid.Measure(6, 46, 41, 49, 45);
	/** So lange muss die Maus auf einer Karte stehen, bis die Figur das Teil anprobiert. */
	private static final long TRY_AFTER_MS = 80L;
	private static final long BLINK_MS = 350L;
	private static final BuddyModule.Place[] PLACES = {BuddyModule.Place.HAND, BuddyModule.Place.SHOULDER, BuddyModule.Place.HEAD, BuddyModule.Place.FOLLOW};
	private static final int[] PLACE_W = {30, 40, 30, 46};

	/** Bereiche der Garderobe in der Reihenfolge der Kacheln. */
	public enum Tab {
		OUTFITS("salami.cosmetics.tab.outfits"),
		CAPES("salami.cosmetics.tab.capes"),
		HATS("salami.cosmetics.tab.hats"),
		BELTS("salami.cosmetics.tab.belts"),
		WINGS("salami.cosmetics.tab.wings"),
		BUDDIES("salami.cosmetics.tab.buddies"),
		SHIELDS("salami.cosmetics.tab.shields"),
		MINIME("salami.cosmetics.tab.minime"),
		EMOTES("salami.cosmetics.tab.emotes");

		final String key;

		Tab(String key) {
			this.key = key;
		}

		public String label() {
			return I18n.get(key);
		}
	}

	private enum Filter {
		ALL, FAVORITES, MINE, LOCKED;

		String label() {
			return I18n.get("salami.cosmetics.filter." + name().toLowerCase(Locale.ROOT));
		}
	}

	/** Filter und Rollstand eines Bereichs, bis das Fenster zugeht. */
	private static final class Memory {
		Filter filter = Filter.ALL;
		float scroll;
	}

	/** Ein Teil und sein Regal (0 bis 2) – beides bleibt stehen, bis der Bereich neu geöffnet wird, damit nichts wegspringt. */
	private record Sorted(Entry entry, int shelf) {}

	private final Screen parent;
	private Tab tab;
	private SalamiWindow.Canvas canvas = new SalamiWindow.Canvas(1F, 0F, 0F, FigureStage.W, FigureStage.H);
	private final FigureStage stage = new FigureStage();
	private final Anim anim = new Anim();
	private final Notes notes = new Notes();
	private final QuickSlots quick = new QuickSlots();
	private final CardGrid<Entry> grid = new CardGrid<>();
	private final Map<Tab, Memory> memory = new EnumMap<>(Tab.class);
	/** Filter und Rollstand der Suche – die der Bereiche bleiben, wie sie waren. */
	private Memory searchMemory = new Memory();
	/** Zahl der Buddys, für die das Raster gerade Platz lässt. */
	private int buddyRows;
	private List<Sorted> base = List.of();
	private boolean stale = true;
	private long revision = -1;
	private Look now = Look.NOTHING;

	private String query = "";
	private boolean searchFocused;
	/** Beim Suchen: nur Treffer aus diesem Bereich; {@code null} = aus allen. */
	private @Nullable Tab searchTab;
	private final Map<Tab, Integer> hits = new EnumMap<>(Tab.class);

	/** Eingabe im Namensfeld (Mini Me) und ob es gerade die Tastatur hat. */
	private String nameBuffer = "";
	private boolean nameFocused;
	/** Outfit, dessen Name gerade geändert wird. */
	private @Nullable String renaming;
	private String renameText = "";
	private boolean renameAll;
	private @Nullable CardMenu menu;

	/** Mit den Pfeiltasten gewählte Karte; gilt, bis sich die Maus bewegt. */
	private @Nullable String keyboard;
	private int lastMouseX = Integer.MIN_VALUE;
	private int lastMouseY = Integer.MIN_VALUE;
	private @Nullable String pointed;
	private long pointedAt;
	/** Gesperrtes, das angeklickt wurde: bleibt anprobiert, bis die Maus auf etwas anderem steht. */
	private @Nullable String pinned;
	/** Gerade abgelegt: nicht gleich wieder anprobieren, solange die Maus dort steht. */
	private @Nullable String released;
	private long blinkUntil;
	/** Das Emote, das die Figur nach einem Klick weiter vormacht. */
	private @Nullable Emote chosen;
	private boolean seenFromBehind;
	/** Platz für den nächsten Buddy; {@code null}: ein freier. */
	private BuddyModule.@Nullable Place nextPlace;

	public CosmeticsScreen(@Nullable Screen parent) {
		this(parent, Tab.CAPES);
	}

	public CosmeticsScreen(@Nullable Screen parent, Tab tab) {
		super(Component.translatable("salami.cosmetics.title"));
		this.parent = parent;
		this.tab = tab;
		face(fromBehind(tab));
	}

	/** Capes sieht man nur von hinten; Flügel ragen auch von vorn heraus. */
	private static boolean fromBehind(Tab tab) {
		return tab == Tab.CAPES;
	}

	private void face(boolean back) {
		if (back != seenFromBehind) {
			seenFromBehind = back;
			stage.face(back);
		}
	}

	@Override
	protected void init() {
		canvas = FigureStage.canvas(width, height);
		stale = true;
		Wearing.refresh();
		MiniMeModule mini = MiniMeModule.instance();
		if (!nameFocused) { // init() läuft auch beim Ändern der Fenstergröße: Getipptes behalten
			nameBuffer = mini == null ? "" : mini.name();
		}
		Rewards.refresh(true); // gerade etwas im Launcher abgeholt? Dann ist es hier gleich frei
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	/** Für {@link SalamiClient#isTyping}: ein Feld hat die Tastatur. */
	public boolean isTyping() {
		return tab == Tab.MINIME && nameFocused || searchFocused || renaming != null;
	}

	/** Name eines Buddys ohne „-Kumpel“: Im Bereich Buddys weiß man, was es ist. */
	public static String buddyName(Hat buddy) {
		String name = buddy.displayName();
		String core = name.replaceFirst("(?i)[- ](kumpel|buddy|pal)$", "");
		return core.isBlank() ? name : core;
	}

	// ------------------------------------------------------------------ Inhalt

	private boolean searching() {
		return !query.isBlank();
	}

	private Memory memory() {
		return searching() ? searchMemory : memory.computeIfAbsent(tab, t -> new Memory());
	}

	/** Bereiche, die es gerade gibt: Schilde nur, wenn du mindestens eins wählen kannst. */
	private List<Tab> tabs() {
		List<Tab> tabs = new ArrayList<>(List.of(Tab.values()));
		if (tab != Tab.SHIELDS && ShieldCatalog.available().isEmpty()) {
			tabs.remove(Tab.SHIELDS);
		}
		return tabs;
	}

	private static long revisions() {
		long sum = 0;
		for (int part : new int[] {EmoteCatalog.revision(), HatCatalog.revision(), BeltCatalog.revision(), WingsCatalog.revision(), ShieldCatalog.revision(),
			BuddyCatalog.revision(), OfficialCapes.revision(), Rewards.revision(), ShopCatalog.revision(), System.identityHashCode(Outfits.all())}) {
			sum = sum * 31 + part;
		}
		return sum;
	}

	/** Neues vom Server oder aus der Datei, während das Menü offen ist. */
	private void refresh() {
		now = Wearing.now();
		long fresh = revisions();
		if (fresh != revision) {
			revision = fresh;
			stale = true;
		}
		if (stale) {
			stale = false;
			sort();
			fill();
		} else if (buddyRows != buddyRows()) {
			fill(); // auch „Zurück“, Outfits und ein anderes Spiel ändern die Zahl der Zeilen unter dem Raster
		}
	}

	private int buddyRows() {
		return tab == Tab.BUDDIES && !searching() ? BuddyModule.ownAll().size() : 0;
	}

	/** Reihenfolge neu festlegen: Getragenes, Eigenes mit den Favoriten vorn, Gesperrtes nach dem, was am schnellsten zu haben ist. */
	private void sort() {
		List<Entry> all = new ArrayList<>();
		if (searching()) {
			String search = query.trim().toLowerCase(Locale.ROOT);
			hits.clear();
			for (Tab area : tabs()) {
				List<Entry> found = Entry.of(area).stream().filter(entry -> entry.matches(search)).toList();
				hits.put(area, found.size());
				if (searchTab == null || searchTab == area) {
					all.addAll(found);
				}
			}
		} else {
			all.addAll(Entry.of(tab));
		}
		List<String> favorites = Favorites.list(FAVORITES);
		boolean capes = !searching() && tab == Tab.CAPES;
		List<Sorted> sorted = new ArrayList<>();
		for (Entry entry : all) {
			sorted.add(new Sorted(entry, entry.locked() ? 2 : capes ? entry.ownCape() ? 0 : 1 : entry.worn(now) ? 0 : 1));
		}
		boolean fixed = !searching() && (tab == Tab.EMOTES || tab == Tab.OUTFITS); // die Hand lernt den Ort
		if (!fixed) {
			sorted.sort(Comparator.<Sorted>comparingInt(Sorted::shelf)
				.thenComparingLong(s -> s.shelf() == 2 ? Unlock.of(s.entry().reward()).rank() : s.entry().worn(now) ? 0 : favorites.contains(s.entry().key()) ? 1 : 2));
		}
		base = sorted;
	}

	/** Filter anwenden und die Karten verteilen. */
	private void fill() {
		Filter filter = memory().filter;
		List<String> favorites = Favorites.list(FAVORITES);
		List<List<Entry>> shelves = List.of(new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
		for (Sorted sorted : base) {
			Entry entry = sorted.entry();
			boolean shown = tab == Tab.OUTFITS && !searching() || switch (filter) {
				case ALL -> true;
				case FAVORITES -> favorites.contains(entry.key());
				case MINE -> !entry.locked();
				case LOCKED -> entry.locked();
			};
			if (shown) {
				shelves.get(sorted.shelf()).add(entry);
			}
		}
		buddyRows = buddyRows();
		grid.view(X, GRID_Y, RIGHT - X, buddyRows == 0 ? GRID_H : buddyRows < 3 ? 162 : 138);
		List<CardGrid.Shelf<Entry>> rows = new ArrayList<>();
		if (!searching() && (tab == Tab.EMOTES || tab == Tab.OUTFITS)) {
			List<Entry> all = new ArrayList<>();
			for (Sorted sorted : base) {
				if (shelves.get(sorted.shelf()).contains(sorted.entry())) {
					all.add(sorted.entry());
				}
			}
			rows.add(new CardGrid.Shelf<>(null, -1, all));
		} else {
			boolean capes = !searching() && tab == Tab.CAPES;
			String[] names = capes ? new String[] {"own", "official", "locked"} : new String[] {"worn", "mine", "locked"};
			for (int i = 0; i < 3; i++) {
				rows.add(new CardGrid.Shelf<>(I18n.get("salami.cosmetics.shelf." + names[i]), i == 0 && !capes ? -1 : shelves.get(i).size(), shelves.get(i)));
			}
		}
		grid.fill(measure(), rows);
	}

	private CardGrid.Measure measure() {
		return searching() ? CARDS : switch (tab) {
			case CAPES -> TALL;
			case OUTFITS -> OUTFITS;
			case EMOTES -> EMOTES;
			default -> CARDS;
		};
	}

	// ------------------------------------------------------------------ Anlegen

	/** Tatsächlich belegte Taste zum Wechseln der Ansicht (Standard F5). */
	private String perspectiveKey() {
		KeyMapping key = minecraft.options.keyTogglePerspective;
		return (key.isUnbound() ? Component.translatable("salami.setting.unbound") : key.getTranslatedKeyMessage()).getString();
	}

	/** Tatsächlich belegte Taste des Emote-Menüs (Standard B). */
	private static String emoteKey() {
		KeyMapping key = SalamiClient.get().emoteKey();
		return (key.isUnbound() ? Component.translatable("salami.setting.unbound") : key.getTranslatedKeyMessage()).getString();
	}

	private static void enable(Module module) {
		if (!module.isEnabled()) {
			SalamiClient.get().modules().setEnabled(module, true);
		}
	}

	private static void saveSoon() {
		SalamiClient.get().config().markDirty();
	}

	/** Platz des Mini Me wählen ({@code minime:follow} …); ohne gültigen Namen geht es nicht. */
	private void chooseMiniMe(String key) {
		MiniMeModule mini = MiniMeModule.instance();
		if (mini == null) {
			return;
		}
		MenuFigure.takeOffTried();
		MiniMeModule.Place place = MiniMeModule.Place.valueOf(key.substring("minime:".length()).toUpperCase(Locale.ROOT));
		applyName();
		if (place != MiniMeModule.Place.NONE && !MiniMeSkins.NAME.matcher(mini.name()).matches()) {
			notes.warn(I18n.get("salami.cosmetics.minime.need_name"));
			nameFocused = true;
			return;
		}
		enable(mini);
		mini.setPlace(place);
		notes.say(I18n.get(place == MiniMeModule.Place.NONE ? "salami.cosmetics.minime.removed" : "salami.cosmetics.minime.placed",
			I18n.get("salami.module.minime.setting.place." + place.name().toLowerCase(Locale.ROOT)), perspectiveKey()));
		saveSoon();
	}

	/** Namen aus dem Feld übernehmen (lädt den Skin). */
	private void applyName() {
		MiniMeModule mini = MiniMeModule.instance();
		String name = nameBuffer.trim();
		if (mini == null || name.equals(mini.name())) {
			return;
		}
		if (!name.isEmpty() && !MiniMeSkins.NAME.matcher(name).matches()) {
			notes.warn(I18n.get("salami.cosmetics.minime.bad_name"));
			return;
		}
		mini.setName(name);
		saveSoon();
		if (!name.isEmpty()) {
			MiniMeSkins.state(name); // Laden anstoßen
			notes.say(I18n.get("salami.cosmetics.minime.name_set", name));
		}
	}

	/** Buddy dazu mitnehmen ({@code buddy:drone_buddy}), beim zweiten Klick wegpacken, oder alle ({@code buddy:none}). */
	private void chooseBuddy(String key) {
		BuddyModule buddies = BuddyModule.instance();
		if (buddies == null || refused(key)) {
			return;
		}
		enable(buddies);
		Hat buddy = BuddyCatalog.get(key.substring("buddy:".length()));
		List<BuddyModule.Wish> before = BuddyModule.ownAll();
		BuddyModule.Wish worn = before.stream().filter(wish -> wish.buddy() == buddy).findFirst().orElse(null);
		if (buddy == null) {
			buddies.choose(null);
			notes.say(I18n.get("salami.cosmetics.buddy.removed"));
		} else if (worn != null && (nextPlace == null || nextPlace == worn.place())) {
			buddies.takeOff(buddy.id());
			notes.say(I18n.get("salami.cosmetics.taken_off", buddyName(buddy)));
		} else {
			BuddyModule.Place place = nextPlace != null ? nextPlace : buddies.nextPlace();
			buddies.putOn(buddy.id(), place);
			List<BuddyModule.Wish> after = BuddyModule.ownAll();
			Hat gone = before.stream().map(BuddyModule.Wish::buddy).filter(old -> after.stream().noneMatch(wish -> wish.buddy() == old)).findFirst().orElse(null);
			notes.say(gone == null ? sits(buddy, place) : I18n.get("salami.cosmetics.buddy.replaced", buddyName(buddy), buddyName(gone)));
		}
		nextPlace = null;
		saveSoon();
		fill();
	}

	private String sits(Hat buddy, BuddyModule.Place place) {
		return I18n.get("salami.cosmetics.buddy.sits." + place.name().toLowerCase(Locale.ROOT), buddyName(buddy), perspectiveKey());
	}

	/** Wo der nächste Buddy hin soll; einen schon dabeigehabten setzt die nächste Wahl um. */
	private void chooseBuddyPlace(BuddyModule.Place place) {
		BuddyModule buddies = BuddyModule.instance();
		if (buddies == null) {
			return;
		}
		nextPlace = place;
		if (buddies.choices().isEmpty()) {
			buddies.setPlace(place);
			saveSoon();
		}
	}

	/** Die Buddys, nachdem Nummer {@code index} an {@code place} gewandert ist; wer dort war, bekommt den alten Platz. */
	private static List<BuddyModule.Wish> moved(int index, BuddyModule.Place place) {
		List<BuddyModule.Wish> wishes = new ArrayList<>(BuddyModule.ownAll());
		BuddyModule.Place old = wishes.get(index).place();
		for (int i = 0; i < wishes.size(); i++) {
			if (i == index) {
				wishes.set(i, new BuddyModule.Wish(wishes.get(i).buddy(), place));
			} else if (wishes.get(i).place() == place) {
				wishes.set(i, new BuddyModule.Wish(wishes.get(i).buddy(), old));
			}
		}
		return wishes;
	}

	private void moveBuddy(int index, BuddyModule.Place place) {
		List<BuddyModule.Wish> wishes = moved(index, place);
		BuddyModule.instance().select(wishes.stream().map(wish -> new BuddyModule.Choice(wish.buddy().id(), wish.place())).toList());
		notes.say(sits(wishes.get(index).buddy(), place));
		MenuFigure.takeOffTried();
		saveSoon();
	}

	/** Hut dazu aufsetzen ({@code hat:beanie}), beim zweiten Klick abnehmen, oder alle ({@code hat:none}). */
	private void chooseHat(String key) {
		HatsModule hats = HatsModule.instance();
		if (hats == null || refused(key)) {
			return;
		}
		enable(hats);
		Hat hat = HatCatalog.get(key.substring("hat:".length()));
		boolean worn = hat != null && hats.wornAll().contains(hat);
		if (hat == null) {
			hats.choose(null);
		} else if (worn) {
			hats.takeOff(hat.id());
		} else {
			hats.putOn(hat);
		}
		notes.say(hat == null ? I18n.get("salami.cosmetics.hat.removed") : worn ? I18n.get("salami.cosmetics.taken_off", hat.displayName())
			: I18n.get("salami.cosmetics.hat.equipped", hat.displayName(), perspectiveKey()));
		saveSoon();
	}

	/** Teil am Körper dazu anlegen ({@code belt:katana}), beim zweiten Klick ablegen, oder alle ({@code belt:none}). */
	private void chooseBelt(String key) {
		BeltsModule belts = BeltsModule.instance();
		if (belts == null || refused(key)) {
			return;
		}
		enable(belts);
		Belt belt = BeltCatalog.get(key.substring("belt:".length()));
		boolean worn = belt != null && belts.wornAll().contains(belt);
		if (belt == null) {
			belts.choose(null);
		} else if (worn) {
			belts.takeOff(belt.id());
		} else {
			belts.putOn(belt);
		}
		notes.say(belt == null ? I18n.get("salami.cosmetics.belt.removed") : worn ? I18n.get("salami.cosmetics.taken_off", belt.displayName())
			: I18n.get("salami.cosmetics.belt.equipped", belt.displayName(), perspectiveKey()));
		saveSoon();
	}

	/** Flügel anlegen ({@code wings:cloud_wings}) oder abnehmen ({@code wings:none}). */
	private void chooseWings(String key) {
		WingsModule module = WingsModule.instance();
		if (module == null || refused(key)) {
			return;
		}
		enable(module);
		Wings wings = WingsCatalog.get(key.substring("wings:".length()));
		module.choose(wings == null ? null : wings.id());
		notes.say(wings == null ? I18n.get("salami.cosmetics.wings.removed")
			: I18n.get("salami.cosmetics.wings.equipped", wings.displayName(), perspectiveKey()));
		saveSoon();
	}

	/** Schild wählen ({@code shield:frost}) oder wieder das normale nehmen ({@code shield:none}). */
	private void chooseShield(String key) {
		ShieldsModule shields = ShieldsModule.instance();
		if (shields == null || refused(key)) {
			return;
		}
		enable(shields);
		ShieldCatalog.Shield shield = ShieldCatalog.get(key.substring("shield:".length()));
		shields.choose(shield == null ? null : shield.id());
		notes.say(shield == null ? I18n.get("salami.cosmetics.shield.removed") : I18n.get("salami.cosmetics.shield.equipped", shield.displayName()));
		saveSoon();
	}

	/** Cape anlegen ({@code builtin:prism}, {@code official:frost}, {@code own:<id>}, {@code custom}) oder ablegen ({@code none}). */
	private void chooseCape(String key) {
		if (refused(key)) {
			return;
		}
		boolean off = key.equals("none");
		OfficialCapes.Cape official = key.startsWith("official:") ? OfficialCapes.get(key.substring("official:".length())) : null;
		if (official != null && CapePictures.get(key) == null) {
			notes.say(I18n.get("salami.cosmetics.official.loading", official.displayName()));
		}
		Wearing.cape(off ? "" : key, error -> notes.warn(I18n.get(error)),
			() -> notes.say(I18n.get(off ? "salami.cosmetics.removed" : "salami.cosmetics.equipped")));
	}

	private void upload() {
		FileDialog.open(I18n.get("salami.cosmetics.upload_title"), "PNG", "png", null, file -> {
			Path dir = CapeLibrary.launcherDir();
			try {
				if (dir != null) {
					chooseCape("own:" + CapeLibrary.add(dir, file).id());
				} else {
					CapeLibrary.replaceCustom(file);
					chooseCape("custom");
				}
				stale = true;
				grid.jump(0);
				notes.say(I18n.get("salami.cosmetics.uploaded"));
			} catch (CapeLibrary.InvalidCapeException e) {
				notes.warn(I18n.get(e.getMessage()));
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.warn("Cape konnte nicht hochgeladen werden: {}", e.toString());
				notes.warn(I18n.get("salami.cosmetics.error.save"));
			}
		});
	}

	/** Eigenes Cape löschen; trug man es, trägt man danach keins. */
	private void deleteCape(String key) {
		Path dir = CapeLibrary.launcherDir();
		try {
			if (dir != null && key.startsWith("own:")) {
				CapeLibrary.remove(dir, key.substring("own:".length()));
				Wearing.refresh();
				stale = true;
				notes.say(I18n.get("salami.cosmetics.cape.deleted"));
			}
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Cape konnte nicht gelöscht werden: {}", e.toString());
			notes.warn(I18n.get("salami.cosmetics.error.save"));
		}
	}

	/** Emote im Spiel abspielen: Menü schließen, damit du es siehst. */
	private void playInGame(Emote emote) {
		EmotesModule module = EmotesModule.instance();
		if (module == null || !Rewards.has(emote.reward())) {
			return;
		}
		if (minecraft.player == null) {
			notes.warn(I18n.get("salami.cosmetics.emote.in_world"));
			return;
		}
		enable(module);
		minecraft.setScreen(null);
		Emotes.play(emote);
	}

	/** Emote an der Figur vorspielen, nochmal: aufhören; beim Ändern der Schnellwahl auf die gewählte Taste legen. */
	private void pickEmote(String key) {
		Emote emote = EmoteCatalog.get(key.substring("emote:".length()));
		if (emote == null) {
			return;
		}
		boolean locked = !Rewards.has(emote.reward());
		if (quick.editing() && tab == Tab.EMOTES && !searching()) {
			if (locked) {
				blink();
			} else {
				quick.assign(emote);
			}
			return;
		}
		if (locked) {
			blink();
		}
		notes.clear();
		chosen = emote == chosen ? null : emote;
		MenuFigure.showEmote(chosen);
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
		return null;
	}

	/** Gesperrt: Die Figur probiert es nur an, und die Hinweiszeile leuchtet auf – dort steht, woher es das Teil gibt. */
	private boolean refused(String key) {
		if (Rewards.has(reward(key))) {
			MenuFigure.takeOffTried();
			pinned = null;
			return false;
		}
		Rewards.refresh(true); // vielleicht gerade abgeholt
		notes.clear();
		tryOn(key);
		pinned = key;
		blink();
		return true;
	}

	private void blink() {
		blinkUntil = System.currentTimeMillis() + BLINK_MS;
	}

	/** Zeigt das Teil an der Figur, ohne es anzulegen. */
	private static void tryOn(String key) {
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("hat:")) {
			MenuFigure.tryHat(key, HatCatalog.get(id));
		} else if (key.startsWith("belt:")) {
			MenuFigure.tryBelt(key, BeltCatalog.get(id));
		} else if (key.startsWith("wings:")) {
			MenuFigure.tryWings(key, WingsCatalog.get(id));
		} else if (key.startsWith("buddy:")) {
			Hat buddy = BuddyCatalog.get(id);
			BuddyModule module = BuddyModule.instance();
			if (buddy == null || module == null) {
				return;
			}
			BuddyModule.Place place = module.nextPlace();
			List<BuddyModule.Wish> next = new ArrayList<>(BuddyModule.ownAll());
			next.removeIf(wish -> wish.place() == place || wish.buddy() == buddy);
			next.add(new BuddyModule.Wish(buddy, place));
			MenuFigure.tryBuddies(key, next);
		} else if (key.startsWith("shield:")) {
			MenuFigure.tryShield(key);
		} else if (key.startsWith("outfit:")) {
			Outfit outfit = Outfits.get(id);
			if (outfit != null) {
				MenuFigure.tryLook(key, Outfits.split(outfit).available());
			}
		} else {
			MenuFigure.tryCape(key, CapePictures.get(key));
		}
	}

	/**
	 * Teil wählen: {@code builtin:prism}, {@code official:frost}, {@code own:<id>}, {@code none}, {@code hat:beanie},
	 * {@code belt:katana}, {@code wings:cloud_wings}, {@code shield:frost}, {@code buddy:drone_buddy}, {@code buddyplace:follow},
	 * {@code emote:wave} (spielt es an der Figur vor), {@code minime:head}, {@code outfit:<id>}, {@code upload} … Hüte,
	 * Körperteile und Buddys legt die zweite Wahl wieder ab, sonst {@code …:none}.
	 */
	public void pick(String key) {
		if (key.equals("upload")) {
			upload();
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
		} else if (key.startsWith("outfit:")) {
			Outfit outfit = Outfits.get(key.substring("outfit:".length()));
			if (outfit != null) {
				OutfitBar.wear(outfit, notes);
			}
		} else {
			chooseCape(key);
		}
	}

	/** Klick auf eine Karte: Was du schon trägst, legt er ab. */
	private void click(Entry entry) {
		boolean worn = entry.worn(Wearing.now());
		String key = entry.key();
		if (worn && entry.tab() != Tab.OUTFITS) {
			released = key;
		}
		if (worn && (entry.tab() == Tab.WINGS || entry.tab() == Tab.SHIELDS)) {
			pick(key.substring(0, key.indexOf(':')) + ":none");
		} else if (worn && entry.tab() == Tab.CAPES) {
			pick("none");
		} else {
			pick(key);
		}
	}

	// ------------------------------------------------------------------ Outfits

	private void addOutfit() {
		try {
			Outfit added = Outfits.add();
			sortNow();
			grid.scrollTo(Float.MAX_VALUE);
			startRename(added);
		} catch (IOException | RuntimeException e) {
			OutfitBar.failed(e, notes);
		}
	}

	private void sortNow() {
		stale = true;
		refresh();
	}

	private void startRename(Outfit outfit) {
		renaming = outfit.id();
		renameText = outfit.name();
		renameAll = true;
		menu = null;
	}

	/** Namen übernehmen; leer behält den alten. */
	private void finishRename() {
		String id = renaming;
		renaming = null;
		String name = OutfitStore.clean(renameText);
		Outfit outfit = Outfits.get(id);
		if (outfit == null || name.isEmpty() || name.equals(outfit.name())) {
			return;
		}
		try {
			Outfits.rename(id, name);
		} catch (IOException | RuntimeException e) {
			renaming = id; // der getippte Name bleibt stehen
			OutfitBar.failed(e, notes);
		}
	}

	private void roll() {
		Outfits.Before before = Outfits.before();
		Outfits.wearLoose(Outfits.random(new Random()), error -> notes.warn(I18n.get(error)));
		notes.undoable(I18n.get("salami.outfits.rolled"), () -> Outfits.restore(before, error -> notes.warn(I18n.get(error))));
	}

	private void menuAction(CardMenu.Action action) {
		String key = menu.key;
		String id = key.substring(key.indexOf(':') + 1);
		if (action == CardMenu.Action.DELETE && !menu.confirmed()) {
			return;
		}
		menu = null;
		if (!key.startsWith("outfit:")) {
			deleteCape(key);
			return;
		}
		Outfit outfit = Outfits.get(id);
		if (outfit == null) {
			return;
		}
		try {
			switch (action) {
				case RENAME -> startRename(outfit);
				case OVERWRITE -> {
					OutfitBar.overwrite(outfit, notes);
				}
				case DELETE -> {
					OutfitStore.Deleted deleted = Outfits.delete(id);
					if (deleted != null) {
						OutfitBar.undoable(notes, I18n.get("salami.outfits.deleted", outfit.name()), () -> Outfits.undelete(deleted));
					}
				}
			}
		} catch (IOException | RuntimeException e) {
			OutfitBar.failed(e, notes);
		}
	}

	private void openMenu(CardGrid.Cell<Entry> cell) {
		Entry entry = cell.item();
		if (entry.tab() == Tab.OUTFITS) {
			menu = new CardMenu(entry.key(), List.of(CardMenu.Action.values()));
		} else if (entry.key().startsWith("own:")) {
			menu = new CardMenu(entry.key(), List.of(CardMenu.Action.DELETE));
		} else {
			return;
		}
		MenuFigure.takeOffTried();
	}

	// ------------------------------------------------------------------ Kacheln und Filter

	private int[] tile(Tab which) {
		if (which == Tab.OUTFITS) {
			return Kit.rect(157, 10, 72, 63);
		}
		List<Tab> small = tabs();
		int index = small.indexOf(which) - 1;
		boolean wide = which == Tab.EMOTES && small.size() % 2 == 0; // ohne Schilde bliebe sonst eine Lücke
		return Kit.rect(157 + index % 2 * 38, 77 + index / 2 * 56, wide ? 72 : 34, 52);
	}

	private void drawTiles(GuiGraphics g, int mx, int my) {
		for (Tab which : tabs()) {
			int[] r = tile(which);
			boolean active = searching() ? which == searchTab : which == tab;
			int count = searching() ? hits.getOrDefault(which, 0) : Entry.count(which, now);
			boolean off = searching() && count == 0;
			boolean hover = !off && Kit.inside(r, mx, my);
			int alpha = off ? 0x73 : 0xFF;
			Kit.box(g, r, Schnitt.R_CARD, fade(active ? hover ? Kit.WORN_HI : Kit.WORN : hover ? Kit.CARD_HI : Kit.CARD, alpha));
			int color = fade(Kit.CREAM, alpha);
			if (which == Tab.OUTFITS) {
				Picture picture = OutfitPictures.get("now", now);
				if (picture != null) {
					picture.contain(g, r[0] + 22, r[1] + 3, 47, 57, false, fade(0xFFFFFFFF, alpha));
				}
				Kit.icon(g, EntryCard.tabIcon(which), r[0] + 6, r[1] + 7, 10, color);
				Kit.text(g, font, Archivo.Face.BOLD, which.label(), r[0] + 6, r[1] + 42, 6.8F, 34, color);
				String line = searching() ? I18n.get(count == 1 ? "salami.cosmetics.hit" : "salami.cosmetics.hits", count)
					: I18n.get("salami.outfits.count", Outfits.all().size(), OutfitStore.MAX);
				Kit.text(g, font, Archivo.Face.TEXT, line, r[0] + 6, r[1] + 51, 5.7F, 34, fade(active ? Kit.ON_WORN : Kit.QUIET, alpha));
				continue;
			}
			if (which == Tab.EMOTES && r[2] - r[0] > 40) {
				Emote cheer = EmoteCatalog.get("cheer");
				Picture picture = cheer == null ? null : FigureIcons.emote(cheer);
				if (picture != null) {
					picture.contain(g, r[0] + 40, r[1] + 4, 28, 44, false, fade(0xFFFFFFFF, alpha));
				}
			}
			Kit.icon(g, EntryCard.tabIcon(which), r[0] + 5, r[1] + 7, 10, color);
			Kit.text(g, font, Archivo.Face.BOLD, which.label(), r[0] + 5, r[1] + 39, 6.4F, 27, color);
			if (count > 0) {
				boolean cream = active || searching();
				Kit.counter(g, font, r[0] + 21, r[1] + 7.5F, count, cream ? Kit.CREAM : Kit.ACCENT, active ? Kit.WORN : searching() ? Kit.ON_CREAM : Kit.WHITE);
			}
		}
	}

	private static int fade(int color, int alpha) {
		return color & 0xFFFFFF | alpha << 24;
	}

	private int[] filterRect(Filter which) {
		int x = X;
		for (Filter filter : Filter.values()) {
			int w = Math.round(Archivo.width(font, Archivo.Face.TEXT, filter.label(), 6.2F)) + 14 + (filter == Filter.FAVORITES ? 8 : 0);
			if (filter == which) {
				return Kit.rect(x, ROW_Y, w, CHIP_H);
			}
			x += w + 4;
		}
		throw new IllegalArgumentException(String.valueOf(which));
	}

	private boolean filtered() {
		return searching() || tab != Tab.OUTFITS && tab != Tab.MINIME;
	}

	private int[] newButton() {
		return Kit.rect(X, ROW_Y, Math.max(58, Kit.buttonWidth(font, "menu_plus", I18n.get("salami.outfits.new"), 6.2F, 5F)), CHIP_H);
	}

	private int[] rollButton() {
		int x = newButton()[2] + 4;
		return Kit.rect(x, ROW_Y, Math.max(39, Kit.buttonWidth(font, "menu_minigames", I18n.get("salami.outfits.random"), 6.2F, 5F)), CHIP_H);
	}

	private void drawRow(GuiGraphics g, int mx, int my) {
		if (filtered()) {
			for (Filter filter : Filter.values()) {
				int[] r = filterRect(filter);
				Kit.chip(g, font, r, filter == Filter.FAVORITES ? "heart" : null, filter.label(), filter == memory().filter, Kit.inside(r, mx, my));
			}
			if (tab == Tab.CAPES && !searching()) {
				Kit.button(g, font, UPLOAD, "menu_upload", I18n.get("salami.cosmetics.upload"), 6.2F, 6, Kit.inside(UPLOAD, mx, my) ? Schnitt.CREAM_HI : Kit.CREAM, Kit.ON_CREAM);
				return;
			}
			int count = grid.cells().size();
			String text = searching() ? I18n.get(count == 1 ? "salami.cosmetics.hit" : "salami.cosmetics.hits", count)
				: tab == Tab.EMOTES ? I18n.get("salami.emotes.count", count) : OutfitBar.parts(count);
			Kit.right(g, font, Archivo.Face.TEXT, text, RIGHT, 36, 5.9F, RIGHT - filterRect(Filter.LOCKED)[2] - 6, Kit.QUIET);
			return;
		}
		if (tab == Tab.OUTFITS) {
			boolean full = Outfits.all().size() >= OutfitStore.MAX;
			int[] add = newButton();
			Kit.button(g, font, add, "menu_plus", I18n.get("salami.outfits.new"), 6.2F, 6,
				full ? 0x73F8EBDC : Kit.inside(add, mx, my) ? Schnitt.CREAM_HI : Kit.CREAM, full ? 0xA01C1412 : Kit.ON_CREAM);
			int[] roll = rollButton();
			Kit.chip(g, font, roll, "menu_minigames", I18n.get("salami.outfits.random"), false, Kit.inside(roll, mx, my));
			Kit.right(g, font, Archivo.Face.TEXT, I18n.get("salami.outfits.count", Outfits.all().size(), OutfitStore.MAX), RIGHT, 36, 5.9F, 80, Kit.QUIET);
		}
	}

	// ------------------------------------------------------------------ Mini Me und Buddys

	private int[] applyButton() {
		return Kit.rect(NAME_FIELD[2] + 4, NAME_FIELD[1], Kit.buttonWidth(font, null, I18n.get("salami.cosmetics.minime.apply"), 5.9F, 6F), 17);
	}

	private static PlaceRow miniRow() {
		return new PlaceRow(X, 57, RIGHT - X, 88, 30, PLACE_W[0], PLACE_W[1], PLACE_W[2], PLACE_W[3]);
	}

	private static final MiniMeModule.Place[] MINI_PLACES = {MiniMeModule.Place.NONE, MiniMeModule.Place.HAND, MiniMeModule.Place.SHOULDER,
		MiniMeModule.Place.HEAD, MiniMeModule.Place.FOLLOW};

	/** Namensfeld, Übernehmen, der Ladezustand des Skins und die Plätze. */
	private void drawMiniMe(GuiGraphics g, int mx, int my) {
		Schnitt.box(g, NAME_FIELD[0], NAME_FIELD[1], 106, 17, Schnitt.R_FIELD, Kit.FIELD, nameFocused ? Kit.CREAM : 0);
		Kit.icon(g, "menu_user", NAME_FIELD[0] + 5, NAME_FIELD[1] + 5, 7, Kit.QUIET);
		FigureStage.field(g, font, nameBuffer, I18n.get("salami.cosmetics.minime.placeholder"), NAME_FIELD[0] + 16, NAME_FIELD, nameFocused);
		int[] apply = applyButton();
		Kit.button(g, font, apply, null, I18n.get("salami.cosmetics.minime.apply"), 5.9F, Schnitt.R_FIELD, Kit.inside(apply, mx, my) ? Kit.WORN : Kit.BUTTON, Kit.CREAM);
		MiniMeModule mini = MiniMeModule.instance();
		String name = mini == null ? "" : mini.name();
		if (!name.isEmpty()) {
			MiniMeSkins.State state = MiniMeSkins.state(name);
			boolean bad = state == MiniMeSkins.State.NOT_FOUND || state == MiniMeSkins.State.UNREACHABLE;
			Archivo.fitted(g, font, Archivo.Face.TEXT, I18n.get("salami.cosmetics.minime." + state.name().toLowerCase(Locale.ROOT), name), apply[2] + 7,
				NAME_FIELD[1] + 8.5F, 6.2F, RIGHT - apply[2] - 7, bad ? Kit.WARNING : Kit.QUIET);
		}
		List<String> labels = new ArrayList<>(List.of(I18n.get("salami.cosmetics.place.none")));
		for (BuddyModule.Place place : PLACES) {
			labels.add(Entry.place(place));
		}
		int chosenPlace = mini == null || !mini.isEnabled() ? 0 : List.of(MINI_PLACES).indexOf(mini.place());
		miniRow().draw(g, font, labels, chosenPlace, false, mx, my);
		MiniMeSkins.Skin skin = mini == null ? null : MiniMeSkins.get(name);
		face(g, skin != null ? skin.texture() : DefaultPlayerSkin.getDefaultTexture(), X + 6, 60, 14);
		Kit.text(g, font, Archivo.Face.BOLD, name.isEmpty() ? Tab.MINIME.label() : name, X + 26, 64, 6.2F, 58, Kit.CREAM);
	}

	/** Gesicht eines Skins (mit Kopfbedeckungs-Schicht) als Quadrat. */
	private static void face(GuiGraphics g, Identifier texture, int x, int y, int size) {
		g.blit(GuiDraw.TEXTURED, texture, x, y, 8f, 8f, size, size, 8, 8, 64, 64);
		g.blit(GuiDraw.TEXTURED, texture, x, y, 40f, 8f, size, size, 8, 8, 64, 64);
	}

	private static int buddyRowY(int index, int count) {
		return (count > 2 ? 206 : 230) + index * 24;
	}

	private static PlaceRow buddyRow(int index, int count) {
		return new PlaceRow(X, buddyRowY(index, count), RIGHT - X, 118, PLACE_W);
	}

	private boolean showsBuddyRows() {
		return tab == Tab.BUDDIES && !searching() && !BuddyModule.ownAll().isEmpty();
	}

	private void drawBuddyRows(GuiGraphics g, int mx, int my) {
		List<BuddyModule.Wish> buddies = BuddyModule.ownAll();
		int count = buddies.size();
		Kit.text(g, font, Archivo.Face.BOLD, I18n.get("salami.cosmetics.buddy.where"), X + 0.5F, buddyRowY(0, count) - 12, 6.2F, 200, Kit.CREAM);
		List<String> labels = List.of(PLACES).stream().map(Entry::place).toList();
		for (int i = 0; i < Math.max(2, count); i++) {
			int y = buddyRowY(i, count);
			if (i >= count) {
				Kit.box(g, Kit.rect(X, y, RIGHT - X, PlaceRow.H), Schnitt.R_FIELD, Kit.CARD);
				Kit.icon(g, "tab_buddies", X + 9, y + 6.5F, 7, Kit.QUIET);
				Kit.text(g, font, Archivo.Face.TEXT, I18n.get("salami.cosmetics.buddy.second"), X + 26, y + 7, 6.2F, 240, Kit.QUIET);
				continue;
			}
			BuddyModule.Wish wish = buddies.get(i);
			buddyRow(i, count).draw(g, font, labels, List.of(PLACES).indexOf(wish.place()), true, mx, my);
			Picture picture = FigureIcons.buddy(wish.buddy());
			if (picture != null) {
				picture.contain(g, X + 4, y + 2, 18, 16, true, 0xFFFFFFFF);
			}
			Kit.text(g, font, Archivo.Face.BOLD, buddyName(wish.buddy()), X + 26, y + 7, 6.2F, 88, Kit.CREAM);
		}
	}

	// ------------------------------------------------------------------ Zeigen und Anprobieren

	private @Nullable Entry entry(@Nullable String key) {
		if (key == null) {
			return null;
		}
		for (CardGrid.Cell<Entry> cell : grid.cells()) {
			if (cell.item().key().equals(key)) {
				return cell.item();
			}
		}
		return null;
	}

	/** Worauf Maus oder Pfeiltasten gerade zeigen, und was die Figur deshalb zeigt. */
	private @Nullable Entry point(int mx, int my, int rawX, int rawY) {
		if (rawX != lastMouseX || rawY != lastMouseY) {
			if (lastMouseX != Integer.MIN_VALUE) {
				keyboard = null;
			}
			lastMouseX = rawX;
			lastMouseY = rawY;
		}
		CardGrid.Cell<Entry> cell = menu != null || renaming != null || quick.dragging() ? null : grid.at(mx, my);
		Entry over = keyboard != null ? entry(keyboard) : cell == null ? null : cell.item();
		String key = over == null ? null : over.key();
		long time = System.currentTimeMillis();
		if (!java.util.Objects.equals(key, pointed)) {
			pointed = key;
			pointedAt = time;
			released = null;
			if (key != null) {
				if (!key.equals(pinned)) {
					pinned = null;
				}
				notes.moved();
			}
		}
		if (!grid.moving()) {
			tryPointed(over, time, mx, my);
		}
		Entry shown = over == null ? entry(pinned) : over;
		if (!searching() && tab != Tab.BELTS) {
			face(fromBehind(tab));
		} else if (shown != null && MenuFigure.tried() != null) {
			face(fromBehind(shown.tab()) || shown.part() instanceof Belt belt && (belt.slot() == Belt.Slot.BACK || belt.slot() == Belt.Slot.TAIL));
		} else {
			face(false);
		}
		MenuFigure.showCape(!searching() && tab == Tab.CAPES || MenuFigure.tried() != null && shown != null && shown.tab() == Tab.CAPES);
		return shown;
	}

	private void tryPointed(@Nullable Entry over, long time, int mx, int my) {
		boolean emotes = tab == Tab.EMOTES && !searching();
		if (over != null && over.tab() == Tab.EMOTES) {
			MenuFigure.takeOffTried();
			if (time - pointedAt >= TRY_AFTER_MS) {
				FigureStage.show((Emote) over.part());
			}
			return;
		}
		int slot = emotes ? quick.hit(mx, my) : -1;
		Emote inSlot = slot < 0 ? null : EmoteWheel.slots().get(slot);
		FigureStage.show(inSlot != null ? inSlot : chosen);
		if (over == null) {
			if (pinned == null && menu == null && !tryPlace(mx, my)) {
				MenuFigure.takeOffTried();
			}
			return;
		}
		if (over.key().equals(released) || over.worn(now) && !(over.tab() == Tab.OUTFITS && !Outfits.changes().none())) {
			MenuFigure.takeOffTried();
		} else if (time - pointedAt >= TRY_AFTER_MS || over.key().equals(pinned)) {
			tryOn(over.key());
		} else {
			MenuFigure.takeOffTried();
		}
	}

	/** Maus auf einem Platz für Buddy oder Mini Me: Die Figur zeigt ihn dort. */
	private boolean tryPlace(int mx, int my) {
		if (tab == Tab.MINIME && !searching()) {
			int at = miniRow().at(mx, my);
			MiniMeModule mini = MiniMeModule.instance();
			if (at < 0 || mini == null || mini.name().isEmpty()) {
				return false;
			}
			MenuFigure.tryMiniMe("minime:" + MINI_PLACES[at].name().toLowerCase(Locale.ROOT), at == 0 ? null : new MiniMeModule.Wish(mini.name(), MINI_PLACES[at]));
			return true;
		}
		if (showsBuddyRows()) {
			List<BuddyModule.Wish> buddies = BuddyModule.ownAll();
			for (int i = 0; i < buddies.size(); i++) {
				int at = buddyRow(i, buddies.size()).at(mx, my);
				if (at >= 0 && PLACES[at] != buddies.get(i).place()) {
					MenuFigure.tryBuddies("buddyplace:" + i + at, moved(i, PLACES[at]));
					return true;
				}
			}
		}
		return false;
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
		TextInput.sync(this, true); // ein Buchstabe öffnet die Suche
		anim.frame();
		canvas = FigureStage.canvas(width, height);
		int mx = (int) Math.floor(canvas.x(mouseX));
		int my = (int) Math.floor(canvas.y(mouseY));
		refresh();
		grid.frame(anim.delta(), Anim.enabled());
		memory().scroll = searching() ? memory().scroll : grid.scroll();
		Entry shown = point(mx, my, mouseX, mouseY);

		g.pose().pushMatrix();
		g.pose().translate(canvas.ox(), canvas.oy());
		g.pose().scale(canvas.scale(), canvas.scale());
		stage.draw(g, font, canvas, anim, mx, my);
		if (tab == Tab.EMOTES && !searching()) {
			quick.drawBar(g, font, MenuFigure.shownEmote());
			quick.draw(g, font, MenuFigure.shownEmote(), false, mx, my);
		} else {
			OutfitBar.draw(g, font, mx, my);
			WornSlots.draw(g, font, mx, my);
		}
		drawTiles(g, mx, my);
		FigureStage.head(g, font, X, searching() ? I18n.get("salami.cosmetics.search_title") : tab.label(), query, I18n.get("salami.cosmetics.search_all"),
			searchFocused, mx, my);
		drawRow(g, mx, my);
		if (tab == Tab.MINIME && !searching()) {
			drawMiniMe(g, mx, my);
		} else {
			drawGrid(g, shown, mx, my);
		}
		if (showsBuddyRows()) {
			drawBuddyRows(g, mx, my);
		}
		drawHint(g, shown, mx, my);
		if (menu != null) {
			drawMenu(g, mx, my);
		}
		quick.drawDragged(g, mx, my);
		g.pose().popMatrix();
	}

	private void drawGrid(GuiGraphics g, @Nullable Entry shown, int mx, int my) {
		if (grid.cells().isEmpty()) {
			drawEmpty(g);
			return;
		}
		int[] view = grid.view();
		g.enableScissor(view[0], view[1], view[2], view[3]);
		for (CardGrid.Label label : grid.labels()) {
			int y = grid.labelY(label);
			if (y > view[1] - 12 && y < view[3]) {
				float w = Kit.text(g, font, Archivo.Face.BOLD, label.name(), grid.labelX(label) + 0.5F, y, 6.2F, 110, Kit.CREAM);
				if (label.count() >= 0) {
					Kit.text(g, font, Archivo.Face.TEXT, String.valueOf(label.count()), grid.labelX(label) + w + 4F, y + 0.4F, 5.7F, 30, Kit.QUIET);
				}
			}
		}
		List<String> favorites = Favorites.list(FAVORITES);
		boolean changed = !Outfits.changes().none();
		for (CardGrid.Cell<Entry> cell : grid.cells()) {
			int[] r = grid.rect(cell);
			if (!grid.visible(r)) {
				continue;
			}
			Entry entry = cell.item();
			boolean hover = entry.key().equals(pointed) || entry.tab() == Tab.OUTFITS && entry.id().equals(renaming);
			boolean worn = entry.worn(now);
			EntryCard.State state = new EntryCard.State(worn, hover, favorites.contains(entry.key()), Kit.inside(EntryCard.heart(r), mx, my), searching());
			if (!searching() && entry.tab() == Tab.OUTFITS) {
				boolean open = menu != null && menu.key.equals(entry.key());
				boolean renamed = entry.id().equals(renaming);
				EntryCard.outfit(g, font, entry, r, state, worn && changed, renamed, open, Kit.inside(EntryCard.dots(r), mx, my));
				if (renamed) {
					drawRename(g, r);
				}
			} else if (!searching() && entry.tab() == Tab.EMOTES) {
				Emote emote = (Emote) entry.part();
				EntryCard.State playing = new EntryCard.State(emote == chosen, hover, state.loved(), state.overHeart(), false);
				EntryCard.emote(g, font, emote, entry.locked(), EmoteWheel.slotOf(emote) + 1, r, playing, false);
			} else {
				EntryCard.draw(g, font, entry, r, state, now);
			}
		}
		g.disableScissor();
		Kit.scrollbar(g, grid.track(), grid.thumb(), grid.hoverTrack(mx, my));
	}

	private void drawRename(GuiGraphics g, int[] card) {
		int[] r = Kit.rect(card[0] + 4, card[1] + 88, 61, 12);
		Kit.box(g, r, 3, Kit.FIELD);
		if (renameAll && !renameText.isEmpty()) {
			int w = Math.round(Math.min(53F, Archivo.width(font, Archivo.Face.BOLD, renameText, 7F)));
			g.fill(r[0] + 3, r[1] + 2, r[0] + 5 + w, r[3] - 2, Kit.WORN);
		}
		Kit.outline(g, r, 3, Kit.CREAM);
		FigureStage.field(g, font, Archivo.Face.BOLD, 7F, renameText, "", r[0] + 4, r, true);
		Kit.text(g, font, Archivo.Face.TEXT, I18n.get("salami.outfits.enter_saves"), card[0] + 6, card[1] + 101, 5.7F, 58, Kit.QUIET);
	}

	private void drawMenu(GuiGraphics g, int mx, int my) {
		for (CardGrid.Cell<Entry> cell : grid.cells()) {
			if (cell.item().key().equals(menu.key)) {
				int[] r = grid.rect(cell);
				menu.place(r, grid.view(), cell.item().tab() == Tab.OUTFITS ? 45 : 8);
				menu.draw(g, font, mx, my);
				return;
			}
		}
		menu = null; // die Karte gibt es nicht mehr
	}

	private void drawEmpty(GuiGraphics g) {
		String[] kind = searching() ? new String[] {"menu_search", "search"} : tab == Tab.OUTFITS ? new String[] {"tab_outfits", "outfits"}
			: switch (memory().filter) {
				case FAVORITES -> new String[] {"heart", "favorites"};
				case MINE -> new String[] {"menu_lock", "mine"};
				case LOCKED -> new String[] {"menu_check", "locked"};
				case ALL -> new String[] {"menu_offline", "offline"};
			};
		String key = "salami.cosmetics.empty." + kind[1];
		Kit.empty(g, font, (X + RIGHT) / 2F, 118, RIGHT - X - 20, kind[0], I18n.get(key), I18n.get(key + ".hint"));
	}

	// ------------------------------------------------------------------ Hinweiszeile

	private int[] showButton() {
		int w = Kit.buttonWidth(font, "menu_play", I18n.get("salami.cosmetics.emote.show"), 5.9F, 6F);
		return new int[] {HINT[2] - 2 - w, HINT[1] + 2, HINT[2] - 2, HINT[3] - 2};
	}

	/** „Im Spiel zeigen“ gibt es für das angeklickte Emote, wenn es dir gehört. */
	private boolean canShow() {
		return tab == Tab.EMOTES && !searching() && chosen != null && Rewards.has(chosen.reward()) && !quick.editing();
	}

	/** Symbol, Name und Text links; rechts, was zu tun ist – das wird nie gekürzt. */
	private void hint(GuiGraphics g, @Nullable String icon, int color, @Nullable String name, String text, @Nullable String action, float bar) {
		Kit.box(g, HINT, Schnitt.R_FIELD, System.currentTimeMillis() < blinkUntil ? Kit.CARD_HI : Kit.CARD);
		float middle = (HINT[1] + HINT[3]) / 2F;
		float right = HINT[2] - 7;
		if (canShow()) {
			int[] r = showButton();
			Kit.button(g, font, r, "menu_play", I18n.get("salami.cosmetics.emote.show"), 5.9F, 3, Kit.CREAM, Kit.ON_CREAM);
			right = r[0] - 6;
		} else if (action != null && !action.isEmpty()) {
			right -= Archivo.right(g, font, Archivo.Face.TEXT, action, right, middle, 6.2F, 150, Kit.CREAM) + 7;
			if (bar >= 0F) {
				int x = Math.round(right) - 44;
				int y = Math.round(middle) - 1;
				GuiDraw.rounded(g, x, y, 44, 3, 1, Kit.FIELD);
				if (bar > 0F) {
					GuiDraw.rounded(g, x, y, Math.max(3, Math.round(44 * bar)), 3, 1, Kit.ACCENT);
				}
				right = x - 7;
			}
		}
		float x = HINT[0] + 6;
		if (icon != null) {
			Kit.icon(g, icon, x, middle - 3.5F, 7F, color);
			x += 12;
		}
		if (name != null) {
			x += Archivo.fitted(g, font, Archivo.Face.BOLD, name, x, middle, 6.4F, Math.min(120, right - x), Kit.CREAM) + 5;
		}
		if (right - x > 20) {
			Archivo.fitted(g, font, Archivo.Face.TEXT, text, x, middle, 6.2F, right - x, Kit.QUIET);
		}
	}

	private void drawHint(GuiGraphics g, @Nullable Entry shown, int mx, int my) {
		if (notes.draw(g, font, HINT, mx, my)) {
			return;
		}
		if (menu != null) {
			CardMenu.Action action = menu.at(mx, my);
			Entry entry = entry(menu.key);
			if (entry != null) {
				String text = action == null ? "" : entry.tab() == Tab.OUTFITS ? action.hint() : I18n.get("salami.cosmetics.cape.delete_hint");
				hint(g, action == null ? null : action == CardMenu.Action.DELETE ? "menu_delete" : action == CardMenu.Action.RENAME ? "menu_rename" : "auto_reconnect",
					Kit.QUIET, entry.name(), text, null, -1F);
				return;
			}
		}
		if (renaming != null) {
			hint(g, "menu_rename", Kit.QUIET, I18n.get("salami.outfits.new_title"), I18n.get("salami.outfits.enter_saves_long"), null, -1F);
			return;
		}
		WornSlots.Slot slot = tab == Tab.EMOTES && !searching() ? null : WornSlots.hit(mx, my);
		WornSlots.Item item = slot == null ? null : WornSlots.item(slot);
		if (item != null) {
			hint(g, "menu_close", Kit.QUIET, item.name(), I18n.get("salami.cosmetics.click_takes_off"), null, -1F);
			return;
		}
		if (tab == Tab.CAPES && !searching() && Kit.inside(UPLOAD, mx, my)) {
			hint(g, "menu_upload", Kit.QUIET, null, I18n.get("salami.cosmetics.upload_hint"), null, -1F);
			return;
		}
		if (shown != null) {
			drawEntryHint(g, shown);
			return;
		}
		if (tab == Tab.EMOTES && !searching() && quick.editing()) {
			hint(g, "menu_rename", Kit.QUIET, null, I18n.get("salami.emotes.editing_long"), null, -1F);
			return;
		}
		if (MenuFigure.hidesForCape()) {
			hint(g, "hide_armor", Kit.QUIET, null, I18n.get("salami.cosmetics.cape.hides"), null, -1F);
			return;
		}
		BundleCatalog.Bundle bundle = !searching() && (tab == Tab.HATS || tab == Tab.BELTS || tab == Tab.WINGS) ? BundleCatalog.running() : null;
		if (bundle != null && !bundle.items().isEmpty()) {
			int total = bundle.items().size();
			int have = (int) bundle.items().stream().filter(part -> Rewards.has(part.reward())).count();
			hint(g, null, 0, bundle.displayName(), I18n.get("salami.cosmetics.bundle.progress", have, total), bundle.remaining().getString(), have / (float) total);
			return;
		}
		String text = searching() ? I18n.get("salami.cosmetics.click_puts_on") : switch (tab) {
			case OUTFITS -> I18n.get("salami.outfits.info");
			case HATS -> I18n.get("salami.cosmetics.hat.info");
			case BELTS -> I18n.get("salami.cosmetics.belt.info");
			case WINGS -> I18n.get("salami.cosmetics.wings.info");
			case BUDDIES -> I18n.get("salami.cosmetics.buddy.info");
			case SHIELDS -> I18n.get("salami.cosmetics.shield.info");
			case MINIME -> I18n.get("salami.cosmetics.minime.info");
			case EMOTES -> I18n.get("salami.cosmetics.emote.info", emoteKey());
			case CAPES -> I18n.get("salami.cosmetics.info");
		};
		hint(g, null, 0, null, text, null, -1F);
	}

	private void drawEntryHint(GuiGraphics g, Entry entry) {
		String name = entry.shortName(searching());
		Unlock unlock = entry.unlock();
		if (unlock != null) {
			hint(g, "menu_lock", Kit.QUIET, name, unlock.hint(), unlock.action(), -1F);
			return;
		}
		if (entry.tab() == Tab.OUTFITS) {
			Wearing.Split split = entry.split();
			if (!split.missing().isEmpty()) {
				String reward = split.missing().size() == 1 ? split.missingRewards().getFirst() : null;
				hint(g, "menu_lock", Kit.WARNING, name, OutfitBar.missing(split.missing()), reward == null ? null : Unlock.of(reward).action(), -1F);
				return;
			}
		}
		if (entry.ownCape() && entry.warns()) {
			boolean refused = CapePictures.refused(entry.key());
			hint(g, refused ? "menu_close" : "clock", Kit.WARNING, name, I18n.get(refused ? "salami.cosmetics.cape.refused_hint" : "salami.cosmetics.cape.waiting_hint"), null, -1F);
			return;
		}
		if (entry.worn(now)) {
			hint(g, "menu_check", Kit.CREAM, name, I18n.get(entry.tab() == Tab.OUTFITS ? "salami.outfits.is_worn" : "salami.cosmetics.is_worn"), null, -1F);
		} else {
			hint(g, null, 0, name, I18n.get(entry.tab() == Tab.EMOTES ? "salami.emotes.click_plays" : "salami.cosmetics.click_puts_on"), null, -1F);
		}
	}

	// ------------------------------------------------------------------ Eingabe

	/** Bereich wechseln; Filter und Rollstand merkt sich jeder bis zum Schließen. */
	private void open(Tab next) {
		if (nameFocused) {
			applyName();
			nameFocused = false;
		}
		tab = next;
		query = "";
		searchTab = null;
		searchFocused = false;
		menu = null;
		pinned = null;
		keyboard = null;
		chosen = null;
		quick.stopEditing();
		notes.moved();
		MenuFigure.reset();
		sortNow();
		grid.jump(memory().scroll);
	}

	private void search(String text) {
		boolean was = searching();
		query = text;
		searchTab = searching() && was ? searchTab : null;
		searchMemory = searching() && was ? searchMemory : new Memory();
		menu = null;
		keyboard = null;
		sortNow();
		grid.jump(searching() ? 0 : memory().scroll);
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		double x = canvas.x(event.x());
		double y = canvas.y(event.y());
		boolean left = event.button() == InputConstants.MOUSE_BUTTON_LEFT;
		if (!left && event.button() != InputConstants.MOUSE_BUTTON_RIGHT) {
			return super.mouseClicked(event, doubleClick);
		}
		if (menu != null) {
			CardMenu.Action action = menu.at(x, y);
			if (action != null && left) {
				menuAction(action);
			} else if (!menu.contains(x, y)) {
				menu = null;
			}
			return true;
		}
		if (renaming != null) {
			finishRename();
			return true;
		}
		CardGrid.Cell<Entry> cell = tab == Tab.MINIME && !searching() ? null : grid.at(x, y);
		if (!left) {
			int slot = tab == Tab.EMOTES && !searching() ? quick.hit(x, y) : -1;
			if (slot >= 0) {
				EmoteWheel.set(slot, null);
			} else if (cell != null) {
				openMenu(cell);
			}
			return true;
		}
		boolean wasNaming = nameFocused;
		searchFocused = Kit.inside(FigureStage.SEARCH, x, y);
		nameFocused = false;
		if (searchFocused) {
			if (FigureStage.hitClear(query, x, y)) {
				search("");
			}
			return true;
		}
		if (Kit.inside(FigureStage.CLOSE, x, y)) {
			onClose();
			return true;
		}
		if (stage.pressed(x, y) || clickStage(x, y) || notes.clicked(font, HINT, x, y) || clickTiles(x, y) || clickRow(x, y) || grid.grip(x, y)) {
			return true;
		}
		if (tab == Tab.MINIME && !searching()) {
			return clickMiniMe(x, y, wasNaming);
		}
		if (showsBuddyRows() && clickBuddyRows(x, y)) {
			return true;
		}
		if (canShow() && !notes.showing() && Kit.inside(showButton(), x, y)) {
			playInGame(chosen);
			return true;
		}
		if (cell != null) {
			clickCard(cell, x, y);
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}

	private void clickCard(CardGrid.Cell<Entry> cell, double x, double y) {
		Entry entry = cell.item();
		int[] r = grid.rect(cell);
		if (entry.tab() == Tab.OUTFITS && !searching() && Kit.inside(EntryCard.dots(r), x, y)) {
			openMenu(cell);
			return;
		}
		if (entry.tab() != Tab.OUTFITS && Kit.inside(EntryCard.heart(r), x, y)) {
			Favorites.toggle(FAVORITES, entry.key());
			return;
		}
		if (entry.tab() == Tab.EMOTES && !searching() && !quick.editing()) {
			quick.press((Emote) entry.part(), -1, x, y);
		}
		click(entry);
	}

	/** Klick unter der Figur: Outfit-Leiste und Plätze oder, bei den Emotes, die Schnellwahl. */
	private boolean clickStage(double x, double y) {
		if (tab == Tab.EMOTES && !searching()) {
			int slot = quick.hit(x, y);
			if (quick.clickedEdit(x, y)) {
				notes.clear();
				return true;
			}
			if (slot < 0) {
				return false;
			}
			Emote emote = EmoteWheel.slots().get(slot);
			if (quick.editing()) {
				quick.select(slot);
			} else if (emote != null) {
				quick.press(emote, slot, x, y);
				pickEmote("emote:" + emote.id());
			} else {
				quick.edit(); // leerer Platz: gleich belegen
				quick.select(slot);
			}
			return true;
		}
		if (OutfitBar.clicked(x, y, notes, () -> open(Tab.OUTFITS))) {
			return true;
		}
		if (WornSlots.hitAction(x, y)) {
			WornSlots.takeAllOff(notes);
			fill();
			return true;
		}
		WornSlots.Slot slot = WornSlots.hit(x, y);
		if (slot == null) {
			return false;
		}
		if (!WornSlots.takeOff(slot, notes)) {
			memory.computeIfAbsent(slot.tab(), t -> new Memory()).scroll = 0;
			open(slot.tab());
		}
		pinned = null;
		fill();
		return true;
	}

	private boolean clickTiles(double x, double y) {
		for (Tab which : tabs()) {
			if (Kit.inside(tile(which), x, y)) {
				if (!searching()) {
					if (which != tab) {
						open(which);
					}
				} else if (hits.getOrDefault(which, 0) > 0) {
					searchTab = searchTab == which ? null : which;
					sortNow();
					grid.jump(0);
				}
				return true;
			}
		}
		return false;
	}

	private boolean clickRow(double x, double y) {
		if (filtered()) {
			for (Filter filter : Filter.values()) {
				if (Kit.inside(filterRect(filter), x, y)) {
					memory().filter = filter;
					fill();
					grid.jump(0);
					return true;
				}
			}
			if (tab == Tab.CAPES && !searching() && Kit.inside(UPLOAD, x, y)) {
				upload();
				return true;
			}
			return false;
		}
		if (tab == Tab.OUTFITS && Kit.inside(newButton(), x, y)) {
			addOutfit();
			return true;
		}
		if (tab == Tab.OUTFITS && Kit.inside(rollButton(), x, y)) {
			roll();
			return true;
		}
		return false;
	}

	private boolean clickMiniMe(double x, double y, boolean wasNaming) {
		nameFocused = Kit.inside(NAME_FIELD, x, y);
		if (nameFocused) {
			return true;
		}
		if (wasNaming || Kit.inside(applyButton(), x, y)) {
			applyName();
		}
		int at = miniRow().at(x, y);
		if (at >= 0) {
			chooseMiniMe("minime:" + MINI_PLACES[at].name().toLowerCase(Locale.ROOT));
		}
		return true;
	}

	private boolean clickBuddyRows(double x, double y) {
		List<BuddyModule.Wish> buddies = BuddyModule.ownAll();
		for (int i = 0; i < buddies.size(); i++) {
			PlaceRow row = buddyRow(i, buddies.size());
			int at = row.at(x, y);
			if (at >= 0) {
				moveBuddy(i, PLACES[at]);
				return true;
			}
			if (row.hitRemove(x, y)) {
				BuddyModule.instance().takeOff(buddies.get(i).buddy().id());
				notes.say(I18n.get("salami.cosmetics.taken_off", buddyName(buddies.get(i).buddy())));
				saveSoon();
				fill();
				return true;
			}
		}
		return false;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		double x = canvas.x(event.x());
		double y = canvas.y(event.y());
		quick.drag(x, y);
		return grid.drag(y) || stage.dragged(dragX / canvas.scale()) || super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		stage.released();
		grid.release();
		quick.release(canvas.x(event.x()), canvas.y(event.y()));
		return super.mouseReleased(event);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		if (scrollY != 0 && (tab != Tab.MINIME || searching())) {
			menu = null;
			grid.wheel(scrollY);
		}
		return true;
	}

	/** Pfeiltasten: die nächste Karte in dieser Richtung. */
	private boolean walk(int key) {
		List<CardGrid.Cell<Entry>> cells = grid.cells();
		if (cells.isEmpty() || tab == Tab.MINIME && !searching()) {
			return false;
		}
		int at = -1;
		for (int i = 0; i < cells.size(); i++) {
			if (cells.get(i).item().key().equals(keyboard != null ? keyboard : pointed)) {
				at = i;
			}
		}
		int next = at;
		if (at < 0) {
			next = 0;
		} else if (key == InputConstants.KEY_LEFT || key == InputConstants.KEY_RIGHT) {
			next = Math.max(0, Math.min(cells.size() - 1, at + (key == InputConstants.KEY_RIGHT ? 1 : -1)));
		} else {
			boolean down = key == InputConstants.KEY_DOWN;
			int row = -1;
			for (int i = at; i >= 0 && i < cells.size(); i += down ? 1 : -1) {
				int y = cells.get(i).y();
				if (y == cells.get(at).y() || row >= 0 && y != row) {
					if (row >= 0) {
						break;
					}
					continue;
				}
				row = y;
				if (next == at || Math.abs(cells.get(i).x() - cells.get(at).x()) < Math.abs(cells.get(next).x() - cells.get(at).x())) {
					next = i;
				}
			}
		}
		keyboard = cells.get(next).item().key();
		grid.reveal(cells.get(next));
		return true;
	}

	private void nextTab(int direction) {
		List<Tab> tabs = tabs();
		open(tabs.get(Math.floorMod(tabs.indexOf(tab) + direction, tabs.size())));
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (SalamiMenuScreen.closeOnMenuKey(minecraft, event, isTyping())) {
			return true;
		}
		int key = event.key();
		if (event.hasControlDown() && key == InputConstants.KEY_F) {
			nameFocused = false;
			searchFocused = true;
			return true;
		}
		if (renaming != null) {
			switch (key) {
				case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> finishRename();
				case InputConstants.KEY_ESCAPE -> renaming = null;
				case InputConstants.KEY_BACKSPACE -> {
					renameText = renameAll || renameText.isEmpty() ? "" : renameText.substring(0, renameText.offsetByCodePoints(renameText.length(), -1));
					renameAll = false;
				}
				case InputConstants.KEY_LEFT, InputConstants.KEY_RIGHT -> renameAll = false;
				default -> {
					// Zeichen kommen über charTyped
				}
			}
			return true;
		}
		if (key == InputConstants.KEY_ESCAPE) {
			if (menu != null) {
				menu = null;
			} else if (nameFocused) {
				nameFocused = false;
			} else if (searchFocused || searching()) {
				searchFocused = false;
				search("");
			} else {
				return super.keyPressed(event);
			}
			return true;
		}
		if (key == InputConstants.KEY_TAB) {
			nextTab(event.hasShiftDown() ? -1 : 1);
			return true;
		}
		if (tab == Tab.MINIME && nameFocused) {
			if (key == InputConstants.KEY_RETURN || key == InputConstants.KEY_NUMPADENTER) {
				applyName();
				nameFocused = false;
			} else if (key == InputConstants.KEY_BACKSPACE && !nameBuffer.isEmpty()) {
				nameBuffer = nameBuffer.substring(0, nameBuffer.length() - 1);
			}
			return true;
		}
		Entry marked = entry(keyboard != null ? keyboard : pointed);
		switch (key) {
			case InputConstants.KEY_LEFT, InputConstants.KEY_RIGHT, InputConstants.KEY_UP, InputConstants.KEY_DOWN -> {
				return walk(key) || super.keyPressed(event);
			}
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> {
				// in der Suche der erste Treffer: Die Maus ruht nur zufällig über einer Karte
				Entry target = searchFocused && searching() && keyboard == null
					? grid.cells().isEmpty() ? null : grid.cells().getFirst().item() : marked;
				if (target != null) {
					click(target);
				} else if (searching()) {
					walk(InputConstants.KEY_DOWN);
				}
				searchFocused = false;
				return true;
			}
			case InputConstants.KEY_SPACE -> {
				if (!searchFocused && marked != null) {
					click(marked);
				}
				return true;
			}
			case InputConstants.KEY_BACKSPACE -> {
				if (!query.isEmpty()) {
					search(query.substring(0, query.offsetByCodePoints(query.length(), -1)));
				}
				return true;
			}
			case InputConstants.KEY_D -> {
				if (event.hasControlDown()) {
					if (marked != null && marked.tab() != Tab.OUTFITS) {
						Favorites.toggle(FAVORITES, marked.key());
					}
					return true;
				}
			}
			default -> {
				// Zeichen kommen über charTyped
			}
		}
		return isTyping() || super.keyPressed(event);
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		String typed = event.codepointAsString();
		if (!event.isAllowedChatCharacter()) {
			return super.charTyped(event);
		}
		if (renaming != null) {
			String next = (renameAll ? "" : renameText) + typed;
			if (next.codePointCount(0, next.length()) <= OutfitStore.MAX_NAME) {
				renameText = next;
				renameAll = false;
			}
			return true;
		}
		if (tab == Tab.MINIME && nameFocused) {
			// Minecraft-Namen: nur Buchstaben, Ziffern, _ und höchstens 16 Zeichen
			if (typed.matches("[A-Za-z0-9_]") && nameBuffer.length() < 16) {
				nameBuffer += typed;
			}
			return true;
		}
		if (menu == null && query.length() < 32 && (searchFocused || Character.isLetterOrDigit(typed.codePointAt(0)))) {
			searchFocused = true;
			search(query + typed);
		}
		return true;
	}

	// ------------------------------------------------------------------ Für Tests

	/**
	 * Mitte von etwas im Fenster in GUI-Koordinaten oder {@code null}, wenn es gerade nicht zu sehen ist: eine Karte über ihren
	 * Schlüssel ({@code hat:beanie}), {@code heart:<Karte>}, {@code dots:<Karte>}, {@code menu:delete}, {@code tile:hats},
	 * {@code filter:locked}, {@code new}, {@code random}, {@code undo}, {@code search}, {@code buddy2:head} (zweiter Buddy, Platz Kopf),
	 * {@code slot:head} (Platz unter der Figur), {@code slot:all} („Alles ablegen“).
	 */
	public double @Nullable [] pointOf(String what) {
		int[] r = null;
		String rest = what.substring(what.indexOf(':') + 1);
		if (what.startsWith("tile:")) {
			r = tile(Tab.valueOf(rest.toUpperCase(Locale.ROOT)));
		} else if (what.startsWith("filter:")) {
			r = filterRect(Filter.valueOf(rest.toUpperCase(Locale.ROOT)));
		} else if (what.startsWith("menu:")) {
			r = menu == null ? null : menu.rect(CardMenu.Action.valueOf(rest.toUpperCase(Locale.ROOT)));
		} else if (what.matches("buddy[1-3]:.*")) {
			int at = List.of(PLACES).indexOf(BuddyModule.Place.valueOf(rest.toUpperCase(Locale.ROOT)));
			r = showsBuddyRows() ? buddyRow(what.charAt(5) - '1', BuddyModule.ownAll().size()).place(at) : null;
		} else if (what.startsWith("slot:")) {
			r = WornSlots.rectOf(rest);
		} else if (what.equals("new")) {
			r = newButton();
		} else if (what.equals("random")) {
			r = rollButton();
		} else if (what.equals("search")) {
			r = FigureStage.SEARCH;
		} else if (what.equals("undo")) {
			r = notes.undoRect(font, HINT);
		} else {
			boolean heart = what.startsWith("heart:");
			boolean dots = what.startsWith("dots:");
			String key = heart || dots ? rest : what;
			for (CardGrid.Cell<Entry> cell : grid.cells()) {
				int[] card = grid.rect(cell);
				if (cell.item().key().equals(key) && grid.visible(card)) {
					r = heart ? EntryCard.heart(card) : dots ? EntryCard.dots(card) : card;
				}
			}
		}
		return r == null ? null : new double[] {canvas.guiX((r[0] + r[2]) / 2.0), canvas.guiY((r[1] + r[3]) / 2.0)};
	}

	/** Rollt zu einer Karte – für Tests. */
	public void reveal(String key) {
		refresh();
		grid.cells().stream().filter(cell -> cell.item().key().equals(key)).findFirst().ifPresent(cell -> {
			grid.reveal(cell);
			grid.jump(grid.scroll());
		});
	}

	/** Unterkante des Rasters – für Tests. */
	public int gridBottom() {
		return grid.view()[3];
	}

	/** Zahl der Karten im Raster – für Tests. */
	public int cards() {
		return grid.cells().size();
	}

	/** Die Meldung unten – für Tests. */
	public @Nullable String note() {
		return notes.text();
	}

	@Override
	public void removed() {
		// auch bei Tod, Verbindungsabbruch und Weltwechsel: Anprobiertes und Emotes zur Probe gehören nur zu diesem Fenster
		if (nameFocused) {
			applyName();
		}
		if (renaming != null) {
			finishRename();
		}
		MenuFigure.reset();
		CapePictures.clear();
		FigureIcons.clear();
		super.removed();
	}
}
