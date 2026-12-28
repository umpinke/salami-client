package dev.salamiclient.modules.visual;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.WornList;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Salami-Hüte (Cosmetics → Hüte). Welche Hüte es gibt, steht im Katalog vom Salami-Server
 * ({@link HatCatalog}) – ein neuer Hut braucht kein Update. Gezeichnet werden sie von
 * {@link dev.salamiclient.render.HatLayer}. Andere Salami-Spieler sehen deinen Hut über den
 * Cape-Server ({@link SharedCapes}), so wie dein Cape.
 */
public final class HatsModule extends Module {
	/** So viele zugleich, wie auf dem Server ({@code MAX_WORN}). */
	public static final int MAX = 3;
	private static HatsModule instance;

	/** Name des ersten gewählten Hutes ({@code top_hat}) oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting hat = add(new TextSetting("hat", "", 24));
	/** Alle gewählten Hüte, je Platz einer; {@link #hat} ist der erste davon. */
	private final TextSetting hats = add(new TextSetting("hats", "", 100));
	private final WornList selection = new WornList(hat, hats, MAX);
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Hüte anderer, die der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private final Set<String> askedFor = new HashSet<>();

	public HatsModule() {
		super("hats", Category.VISUAL, true);
		instance = this;
		hat.hide();
		hats.hide();
	}

	public static @Nullable HatsModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	/** Cosmetics-Menü, Reiter Hüte. */
	@Override
	public void openScreen() {
		mc().setScreen(new CosmeticsScreen(mc().screen, CosmeticsScreen.Tab.HATS));
	}

	/** Name des ersten gewählten Hutes oder leer (kein Hut). */
	public String selectedId() {
		return selection.ids().isEmpty() ? "" : selection.ids().get(0);
	}

	/** Namen aller gewählten Hüte, auch solcher, die es (noch) nicht gibt oder die noch nicht verdient sind. */
	public List<String> selectedIds() {
		return selection.ids();
	}

	/** Genau diese Hüte wählen (vom Launcher). */
	public void select(List<String> ids) {
		selection.set(ids);
	}

	/** Der erste gewählte Hut oder {@code null} (keiner, oder es gibt ihn nicht mehr). */
	public @Nullable Hat selected() {
		adoptBuddies();
		return HatCatalog.get(selectedId());
	}

	/** Wer noch einen Buddy als Schulter-Hut gewählt hat (so war es vor Cosmetics → Buddys), bekommt ihn hier als Buddy. */
	private void adoptBuddies() {
		for (String id : selection.ids()) {
			if (BuddyModule.adoptHat(id)) {
				selection.remove(id);
			}
		}
	}

	/** Der erste Hut, den der Spieler wirklich trägt, oder {@code null}. */
	public @Nullable Hat worn() {
		return first(wornAll());
	}

	/**
	 * Was der Spieler davon wirklich trägt: die gewählten Hüte, die er (schon) verdient hat. Die Auswahl
	 * bleibt sonst stehen – die Belohnungen kommen erst nach dem Start vom Server.
	 */
	public List<Hat> wornAll() {
		adoptBuddies();
		return selection.items(HatCatalog::get, hat -> Rewards.has(hat.reward()), Hat::clash);
	}

	/** Nur diesen Hut tragen; {@code null} oder leer nimmt alle ab. */
	public void choose(@Nullable String id) {
		selection.set(id == null || id.isEmpty() ? List.of() : List.of(id));
	}

	/** Hut dazu aufsetzen; was auf demselben Platz sitzt, kommt ab. */
	public void putOn(Hat hat) {
		List<String> ids = new ArrayList<>(selection.with(hat.id(), hat, HatCatalog::get, Hat::clash));
		// vorn steht, was ältere Versionen zeigen: am liebsten etwas auf dem Kopf
		ids.sort(Comparator.comparing(id -> HatCatalog.get(id) == null || !HatCatalog.get(id).isHeadwear()));
		selection.set(ids);
	}

	/** Diesen Hut abnehmen, die anderen bleiben. */
	public void takeOff(String id) {
		selection.remove(id);
	}

	private static @Nullable Hat first(List<Hat> hats) {
		return hats.isEmpty() ? null : hats.get(0);
	}

	/** Alle Hüte, die andere Salami-Spieler an dir sehen sollen. */
	public static List<String> sharedHats() {
		HatsModule module = instance;
		return module == null || !module.isEnabled() ? List.of() : module.wornAll().stream().map(Hat::id).toList();
	}

	/**
	 * Der eine Hut für ältere Versionen ({@code "beanie"}, {@code "snapback"} …) oder {@code null}.
	 * Ohne Hut wird ein Buddy über der Schulter auch als Hut gemeldet: so sehen ihn Spieler mit einer
	 * älteren Version weiter, die Buddys nur als Schulter-Hut kennt.
	 */
	public static @Nullable String sharedHat() {
		List<String> hats = sharedHats();
		if (!hats.isEmpty()) {
			return hats.get(0);
		}
		for (BuddyModule.Wish buddy : BuddyModule.ownAll()) {
			if (buddy.place() == BuddyModule.Place.SHOULDER && HatCatalog.get(buddy.buddy().id()) != null) {
				return buddy.buddy().id();
			}
		}
		return null;
	}

	/** Der erste Hut des Wesens mit dieser Entity-ID oder {@code null}, siehe {@link #hatsOf}. */
	public static @Nullable Hat hatOf(int entityId) {
		return first(hatsOf(entityId));
	}

	/**
	 * Welche Hüte trägt das Wesen mit dieser Entity-ID gerade? Der eigene Spieler nach deiner Auswahl,
	 * andere Salami-Spieler laut Cape-Server. Nur im Render-Thread aufrufen.
	 */
	public static List<Hat> hatsOf(int entityId) {
		if (entityId == dev.salamiclient.gui.figure.MenuFigure.ID) {
			return dev.salamiclient.gui.figure.MenuFigure.hats();
		}
		HatsModule module = instance;
		Minecraft mc = Minecraft.getInstance();
		if (module == null || !module.isEnabled() || mc.level == null) {
			return List.of();
		}
		Entity entity = mc.level.getEntity(entityId);
		if (!(entity instanceof Player player)) {
			return List.of();
		}
		if (player == mc.player) {
			return module.wornAll();
		}
		if (!module.others.isOn()) {
			return List.of();
		}
		List<Hat> hats = new ArrayList<>();
		for (String id : SharedCapes.hatsOf(player.getUUID())) {
			if (BuddyCatalog.isBuddy(id) && !SharedCapes.buddiesOf(player.getUUID()).isEmpty()) {
				continue; // ihr Buddy, für ältere Versionen zusätzlich als Hut gemeldet: zeichnet BuddyLayer
			}
			Hat theirs = HatCatalog.get(id);
			if (theirs != null) {
				hats.add(theirs);
			} else if (module.askedFor.add(id)) {
				// jemand trägt einen Hut, den es hier noch nicht gibt: Katalog neu holen
				HatCatalog.refreshSoon();
			}
		}
		return hats;
	}
}
