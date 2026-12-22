package dev.salamiclient.modules.visual;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.jetbrains.annotations.Nullable;

import java.util.Locale;

/**
 * Salami-Gürtel (Cosmetics → Gürtel): ein Obi mit Schwert, ein Schwanz … am Oberkörper, zusätzlich zu Hut
 * und Buddy. Welche es gibt, steht im Katalog vom Salami-Server ({@link BeltCatalog}) – ein neuer Gürtel
 * braucht kein Update. Gezeichnet werden sie von {@link dev.salamiclient.render.BeltLayer}. Andere
 * Salami-Spieler sehen deinen Gürtel über den Cape-Server ({@link SharedCapes}), so wie deinen Hut.
 */
public final class BeltsModule extends Module {
	private static BeltsModule instance;

	/** Name des gewählten Gürtels ({@code katana}) oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting belt = add(new TextSetting("belt", "", 24));
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Gürtel anderer, die der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private @Nullable String askedFor;

	public BeltsModule() {
		super("belts", Category.VISUAL, true);
		instance = this;
		belt.hide();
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

	/** Name des gewählten Gürtels oder leer (keiner). */
	public String selectedId() {
		return belt.get().toLowerCase(Locale.ROOT);
	}

	/** Der gewählte Gürtel oder {@code null} (keiner, oder es gibt ihn nicht mehr). */
	public @Nullable Belt selected() {
		return BeltCatalog.get(selectedId());
	}

	/** Was der Spieler davon wirklich trägt: nur, was er (schon) verdient hat – siehe {@link HatsModule#worn}. */
	public @Nullable Belt worn() {
		Belt selected = selected();
		return selected != null && Rewards.has(selected.reward()) ? selected : null;
	}

	/** Gürtel anlegen; {@code null} oder leer nimmt ihn ab. */
	public void choose(@Nullable String id) {
		belt.set(id == null ? "" : id);
	}

	/** Was andere Salami-Spieler von dir sehen sollen ({@code "katana"}) oder {@code null}. */
	public static @Nullable String sharedBelt() {
		BeltsModule module = instance;
		Belt selected = module == null || !module.isEnabled() ? null : module.worn();
		return selected == null ? null : selected.id();
	}

	/**
	 * Welchen Gürtel trägt das Wesen mit dieser Entity-ID gerade? Der eigene Spieler nach deiner Auswahl,
	 * andere Salami-Spieler laut Cape-Server. Nur im Render-Thread aufrufen.
	 */
	public static @Nullable Belt beltOf(int entityId) {
		BeltsModule module = instance;
		Minecraft mc = Minecraft.getInstance();
		if (module == null || !module.isEnabled() || mc.level == null) {
			return null;
		}
		Entity entity = mc.level.getEntity(entityId);
		if (!(entity instanceof Player player)) {
			return null;
		}
		if (player == mc.player) {
			return module.worn();
		}
		if (!module.others.isOn()) {
			return null;
		}
		String id = SharedCapes.beltOf(player.getUUID());
		Belt theirs = BeltCatalog.get(id);
		if (theirs == null && id != null && !id.equals(module.askedFor)) {
			// jemand trägt einen Gürtel, den es hier noch nicht gibt: Katalog neu holen
			module.askedFor = id;
			BeltCatalog.refreshSoon();
		}
		return theirs;
	}
}
