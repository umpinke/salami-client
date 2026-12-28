package dev.salamiclient.modules.visual;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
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
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Salami-Gürtel (Cosmetics → Gürtel): ein Obi mit Schwert, ein Schwanz … am Oberkörper, zusätzlich zu Hut
 * und Buddy. Welche es gibt, steht im Katalog vom Salami-Server ({@link BeltCatalog}) – ein neuer Gürtel
 * braucht kein Update. Gezeichnet werden sie von {@link dev.salamiclient.render.BeltLayer}. Andere
 * Salami-Spieler sehen deinen Gürtel über den Cape-Server ({@link SharedCapes}), so wie deinen Hut.
 */
public final class BeltsModule extends Module {
	/** So viele zugleich, wie auf dem Server ({@code MAX_WORN}). */
	public static final int MAX = 4;
	private static BeltsModule instance;

	/** Name des ersten gewählten Gürtels ({@code katana}) oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting belt = add(new TextSetting("belt", "", 24));
	/** Alles Gewählte, je Platz ein Teil; {@link #belt} ist das erste davon. */
	private final TextSetting belts = add(new TextSetting("belts", "", 120));
	private final WornList selection = new WornList(belt, belts, MAX);
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Gürtel anderer, die der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private final Set<String> askedFor = new HashSet<>();

	public BeltsModule() {
		super("belts", Category.VISUAL, true);
		instance = this;
		belt.hide();
		belts.hide();
	}

	public static @Nullable BeltsModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	/** Cosmetics-Menü, Reiter Gürtel. */
	@Override
	public void openScreen() {
		mc().setScreen(new CosmeticsScreen(mc().screen, CosmeticsScreen.Tab.BELTS));
	}

	/** Name des ersten gewählten Gürtels oder leer (keiner). */
	public String selectedId() {
		return selection.ids().isEmpty() ? "" : selection.ids().get(0);
	}

	/** Namen aller gewählten Teile, auch solcher, die es (noch) nicht gibt oder die noch nicht verdient sind. */
	public List<String> selectedIds() {
		return selection.ids();
	}

	/** Genau diese Teile wählen (vom Launcher). */
	public void select(List<String> ids) {
		selection.set(ids);
	}

	/** Was der Spieler davon wirklich trägt: nur, was er (schon) verdient hat – siehe {@link HatsModule#wornAll}. */
	public List<Belt> wornAll() {
		return selection.items(BeltCatalog::get, belt -> Rewards.has(belt.reward()), Belt::clash);
	}

	/** Nur dieses Teil tragen; {@code null} oder leer legt alle ab. */
	public void choose(@Nullable String id) {
		selection.set(id == null || id.isEmpty() ? List.of() : List.of(id));
	}

	/** Teil dazu anlegen; was auf demselben Platz sitzt, kommt ab. */
	public void putOn(Belt belt) {
		selection.set(selection.with(belt.id(), belt, BeltCatalog::get, Belt::clash));
	}

	/** Dieses Teil ablegen, die anderen bleiben. */
	public void takeOff(String id) {
		selection.remove(id);
	}

	/** Alles, was andere Salami-Spieler an dir sehen sollen. */
	public static List<String> sharedBelts() {
		BeltsModule module = instance;
		return module == null || !module.isEnabled() ? List.of() : module.wornAll().stream().map(Belt::id).toList();
	}

	/** Das eine Teil für ältere Versionen ({@code "katana"}) oder {@code null}. */
	public static @Nullable String sharedBelt() {
		List<String> belts = sharedBelts();
		return belts.isEmpty() ? null : belts.get(0);
	}

	/** Das erste Teil des Wesens mit dieser Entity-ID oder {@code null}, siehe {@link #beltsOf}. */
	public static @Nullable Belt beltOf(int entityId) {
		List<Belt> belts = beltsOf(entityId);
		return belts.isEmpty() ? null : belts.get(0);
	}

	/**
	 * Was trägt das Wesen mit dieser Entity-ID gerade am Körper? Der eigene Spieler nach deiner Auswahl,
	 * andere Salami-Spieler laut Cape-Server. Nur im Render-Thread aufrufen.
	 */
	public static List<Belt> beltsOf(int entityId) {
		if (entityId == dev.salamiclient.gui.figure.MenuFigure.ID) {
			return dev.salamiclient.gui.figure.MenuFigure.belts();
		}
		BeltsModule module = instance;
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
		List<Belt> belts = new ArrayList<>();
		for (String id : SharedCapes.beltsOf(player.getUUID())) {
			Belt theirs = BeltCatalog.get(id);
			if (theirs != null) {
				belts.add(theirs);
			} else if (module.askedFor.add(id)) {
				// jemand trägt einen Gürtel, den es hier noch nicht gibt: Katalog neu holen
				BeltCatalog.refreshSoon();
			}
		}
		return belts;
	}
}
