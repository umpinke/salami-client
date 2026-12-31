package dev.salamiclient.gui.figure;

import dev.salamiclient.capes.CapePictures;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.ShieldsModule;
import dev.salamiclient.modules.visual.WingsModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.jetbrains.annotations.Nullable;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Deine Figur in den Menüs: Minecrafts eigenes Spielermodell mit deinem Skin und allem, was du trägst. Sie braucht keine
 * Welt. Zusätzlich lässt sich etwas anprobieren (auch Gesperrtes) und ein Emote zur Probe abspielen – beides sieht nur
 * diese Figur, es wird nichts gespeichert und nichts an andere geschickt.
 *
 * <p>Die Render-Schichten erkennen die Figur an ihrer {@link #ID}; so bleibt der Spieler in der Welt unberührt.
 * Minecraft zeichnet je Bild nur eine solche Figur richtig – für viele kleine Bilder gibt es {@link FigureIcons}.
 */
public final class MenuFigure {
	/** Entity-ID der Figur; echte Wesen zählen von 0 aufwärts. */
	public static final int ID = Integer.MIN_VALUE + 77;
	/** Höhe des Spielers in Blöcken (32 Pixel, wie Minecraft um 0,9375 verkleinert). */
	public static final float HEIGHT = 1.875F;

	private static @Nullable Hat hat;
	private static @Nullable Belt belt;
	private static @Nullable Wings wings;
	private static @Nullable Hat buddy;
	private static ClientAsset.@Nullable Texture cape;
	private static @Nullable Look look;
	private static @Nullable List<BuddyModule.Wish> placed;
	private static MiniMeModule.@Nullable Wish mini;
	private static @Nullable String tried;
	private static boolean capeInView;

	private static @Nullable Emote emote;
	private static long emoteStart;
	private static @Nullable String testSkin;
	private static @Nullable Supplier<PlayerSkin> lookup;

	private MenuFigure() {}

	// ------------------------------------------------------------------ Anprobieren

	/** Nichts mehr anprobieren, kein Emote zur Probe. */
	public static void reset() {
		takeOffTried();
		emote = null;
		capeInView = false;
	}

	public static void takeOffTried() {
		hat = null;
		belt = null;
		wings = null;
		buddy = null;
		cape = null;
		look = null;
		placed = null;
		mini = null;
		tried = null;
	}

	/** Kachel-Schlüssel dessen, was gerade nur anprobiert ist, oder {@code null}. */
	public static @Nullable String tried() {
		return tried;
	}

	public static void tryHat(String key, Hat value) {
		takeOffTried();
		hat = value;
		tried = key;
	}

	public static void tryBelt(String key, Belt value) {
		takeOffTried();
		belt = value;
		tried = key;
	}

	public static void tryWings(String key, Wings value) {
		takeOffTried();
		wings = value;
		tried = key;
	}

	public static void tryBuddy(String key, Hat value) {
		takeOffTried();
		buddy = value;
		tried = key;
	}

	public static void tryCape(String key, ClientAsset.@Nullable Texture value) {
		takeOffTried();
		cape = value;
		tried = key;
	}

	/** Ein ganzes Outfit anprobieren. */
	public static void tryLook(String key, Look value) {
		takeOffTried();
		look = value;
		cape = value.cape().isEmpty() ? null : CapePictures.get(value.cape());
		tried = key;
	}

	/** Zeigt die Buddys so, wie sie nach einem Klick säßen. */
	public static void tryBuddies(String key, List<BuddyModule.Wish> value) {
		takeOffTried();
		placed = List.copyOf(value);
		tried = key;
	}

	/** Zeigt das Mini Me an diesem Platz ({@code null}: gar nicht). */
	public static void tryMiniMe(String key, MiniMeModule.@Nullable Wish value) {
		takeOffTried();
		mini = value;
		tried = key;
	}

	/** Solange Capes ausgesucht werden, blendet die Figur aus, was sie verdecken würde: Flügel und Teile an Hals und Rücken. */
	public static void showCape(boolean value) {
		capeInView = value;
	}

	/** Verdeckt dieses Teil am Körper das Cape? */
	public static boolean coversCape(Belt value) {
		return value.slot() != Belt.Slot.HIP;
	}

	/** Trägt die Figur gerade etwas, das wegen des Capes ausgeblendet ist? */
	public static boolean hidesForCape() {
		return capeInView && (wornWings() != null || wornBelts().stream().anyMatch(MenuFigure::coversCape));
	}

	public static boolean capeInView() {
		return capeInView;
	}

	/** Spielt dieses Emote an der Figur, bis ein anderes kommt; {@code null} hört auf. */
	public static void showEmote(@Nullable Emote value) {
		emote = value;
		emoteStart = System.currentTimeMillis();
	}

	public static @Nullable Emote shownEmote() {
		return emote;
	}

	// ------------------------------------------------------------------ Für die Render-Schichten

	private static <T> List<T> known(List<String> ids, java.util.function.Function<String, @Nullable T> catalog) {
		List<T> known = new ArrayList<>();
		for (String id : ids) {
			T entry = catalog.apply(id);
			if (entry != null) {
				known.add(entry);
			}
		}
		return known;
	}

	public static List<Hat> hats() {
		if (look != null) {
			return known(look.hats(), HatCatalog::get);
		}
		HatsModule module = HatsModule.instance();
		List<Hat> worn = new ArrayList<>(module == null || !module.isEnabled() ? List.of() : module.wornAll());
		Hat extra = hat;
		if (extra != null) {
			worn.removeIf(other -> Hat.clash(other, extra));
			worn.add(extra);
		}
		return worn;
	}

	/** Was gezeichnet wird; {@link #wornBelts} nennt auch, was für das Cape ausgeblendet ist. */
	public static List<Belt> belts() {
		List<Belt> worn = wornBelts();
		if (capeInView) {
			worn.removeIf(MenuFigure::coversCape);
		}
		return worn;
	}

	public static List<Belt> wornBelts() {
		if (look != null) {
			return known(look.belts(), BeltCatalog::get);
		}
		BeltsModule module = BeltsModule.instance();
		List<Belt> worn = new ArrayList<>(module == null || !module.isEnabled() ? List.of() : module.wornAll());
		Belt extra = belt;
		if (extra != null) {
			worn.removeIf(other -> Belt.clash(other, extra));
			worn.add(extra);
		}
		return worn;
	}

	/** Was gezeichnet wird; {@link #wornWings} nennt auch, was für das Cape ausgeblendet ist. */
	public static @Nullable Wings wings() {
		return capeInView ? null : wornWings();
	}

	public static @Nullable Wings wornWings() {
		if (look != null) {
			return WingsCatalog.get(look.wings());
		}
		if (wings != null) {
			return wings;
		}
		WingsModule module = WingsModule.instance();
		return module == null || !module.isEnabled() ? null : module.worn();
	}

	public static List<BuddyModule.Wish> buddies() {
		if (look != null) {
			List<BuddyModule.Wish> all = new ArrayList<>();
			for (BuddyModule.Choice choice : look.buddies()) {
				Hat known = BuddyCatalog.get(choice.id());
				if (known != null) {
					all.add(new BuddyModule.Wish(known, choice.place()));
				}
			}
			return all;
		}
		if (placed != null) {
			return placed;
		}
		List<BuddyModule.Wish> own = BuddyModule.ownAll();
		if (buddy == null) {
			return own;
		}
		List<BuddyModule.Wish> all = new ArrayList<>(own);
		all.removeIf(wish -> wish.place() == BuddyModule.Place.SHOULDER);
		all.add(new BuddyModule.Wish(buddy, BuddyModule.Place.SHOULDER));
		return all;
	}

	public static MiniMeModule.@Nullable Wish miniMe() {
		if (look != null) {
			for (MiniMeModule.Place place : MiniMeModule.Place.values()) {
				if (!look.miniMe().isEmpty() && place != MiniMeModule.Place.NONE && place.name().equalsIgnoreCase(look.miniMePlace())) {
					return new MiniMeModule.Wish(look.miniMe(), place);
				}
			}
			return null;
		}
		return tried != null && tried.startsWith("minime:") ? mini : MiniMeModule.own();
	}

	/** Das Schild auf dem Platz unter der Figur (sie selbst hält keins in der Hand). */
	public static ShieldCatalog.@Nullable Shield shield() {
		if (look != null) {
			return ShieldCatalog.get(look.shield());
		}
		if (tried != null && tried.startsWith("shield:")) {
			return ShieldCatalog.get(tried.substring("shield:".length()));
		}
		ShieldsModule module = ShieldsModule.instance();
		return module == null || !module.isEnabled() ? null : module.worn();
	}

	/** Nur auf seinem Platz zu sehen, nicht an der Figur. */
	public static void tryShield(String key) {
		takeOffTried();
		tried = key;
	}

	/** Das Emote zur Probe; es fängt nach einer kleinen Pause von vorn an. */
	public static Emotes.@Nullable Active activeEmote() {
		Emote shown = emote;
		if (shown == null) {
			return null;
		}
		long duration = shown.durationMs();
		long at = (System.currentTimeMillis() - emoteStart) % (duration + 500L);
		float in = Math.min(1F, at / 200F);
		float weight = at <= duration ? in : Math.max(0F, 1F - (at - duration) / 200F);
		return weight <= 0F ? null : new Emotes.Active(shown, Math.min(at, duration) / 1000F, weight);
	}

	// ------------------------------------------------------------------ Skin

	/** Konto, dem die Figur gehört. */
	public static UUID player() {
		Minecraft mc = Minecraft.getInstance();
		return mc.player != null ? mc.player.getUUID() : mc.getUser().getProfileId();
	}

	public static String name() {
		return testSkin != null ? testSkin : Minecraft.getInstance().getUser().getName();
	}

	/** Nur für Bilder aus Gametests: Skin (und Name) dieses Spielers statt des Testspielers. */
	public static void skinForTests(@Nullable String name) {
		testSkin = name;
	}

	/** Dein Skin ohne das Anprobierte. */
	static PlayerSkin body() {
		return dressed(false);
	}

	/** Dein Skin samt Cape, das du trägst oder anprobierst. */
	public static PlayerSkin skin() {
		return dressed(true);
	}

	private static PlayerSkin dressed(boolean trying) {
		Minecraft mc = Minecraft.getInstance();
		PlayerSkin skin;
		if (mc.player != null) {
			skin = mc.player.getSkin();
		} else {
			if (lookup == null) {
				lookup = mc.getSkinManager().createLookup(mc.getGameProfile(), false);
			}
			PlayerSkin own = lookup.get();
			skin = CapesModule.apply(mc.getUser().getProfileId(), own != null ? own : DefaultPlayerSkin.get(mc.getUser().getProfileId()));
		}
		MiniMeSkins.Skin test = testSkin == null ? null : MiniMeSkins.get(testSkin);
		if (test != null) {
			skin = new PlayerSkin(new ClientAsset.ResourceTexture(test.texture(), test.texture()), skin.cape(), skin.elytra(),
				test.slim() ? PlayerModelType.SLIM : PlayerModelType.WIDE, true);
		}
		return !trying || cape == null && look == null ? skin : new PlayerSkin(skin.body(), cape, skin.elytra(), skin.model(), skin.secure());
	}

	// ------------------------------------------------------------------ Zeichnen

	/**
	 * Zeichnet die Figur in das Rechteck (GUI-Pixel des Bildschirms: Minecraft beachtet hier weder Verschiebung noch
	 * Skalierung von {@code g.pose()}).
	 *
	 * @param centerX Mitte des Körpers in GUI-Pixeln
	 * @param feetY Höhe der Füße in GUI-Pixeln
	 * @param block Länge eines Blocks in GUI-Pixeln
	 * @param yaw   Drehung in Grad; 0 schaut zum Betrachter
	 * @param pitch so weit (Grad) blickt man von oben auf sie
	 */
	public static void draw(GuiGraphics g, int x0, int y0, int x1, int y1, float centerX, float feetY, float block, float yaw, float pitch) {
		AvatarRenderState state = new AvatarRenderState();
		//? if >=26.2 {
		/*state.entityType = net.minecraft.world.entity.EntityTypes.PLAYER;
		*///?} else
		state.entityType = EntityType.PLAYER;
		state.id = ID;
		state.skin = skin();
		state.ageInTicks = System.currentTimeMillis() % 10_000_000L / 50F;
		state.boundingBoxWidth = 0.6F;
		state.boundingBoxHeight = 1.8F;
		state.eyeHeight = 1.62F;
		state.scale = 1F;
		state.ageScale = 1F;
		state.lightCoords = 0xF000F0;
		state.bodyRot = 180F + yaw;
		state.showHat = true;
		state.showJacket = true;
		state.showLeftPants = true;
		state.showRightPants = true;
		state.showLeftSleeve = true;
		state.showRightSleeve = true;
		state.showCape = true;
		Quaternionf camera = new Quaternionf().rotateX((float) Math.toRadians(pitch));
		Quaternionf rotation = new Quaternionf().rotateZ((float) Math.PI).mul(camera);
		Vector3f offset = new Vector3f((centerX - (x0 + x1) / 2F) / block, (feetY - (y0 + y1) / 2F) / block, 0F);
		//? if >=26.1 {
		/*g.entity(state, block, offset, rotation, camera, x0, y0, x1, y1);
		*///?} else
		g.submitEntityRenderState(state, block, offset, rotation, camera, x0, y0, x1, y1);
	}
}
