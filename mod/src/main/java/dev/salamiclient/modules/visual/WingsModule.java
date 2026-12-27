package dev.salamiclient.modules.visual;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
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
 * Salami-Flügel (Cosmetics → Flügel) am Rücken, zusätzlich zu Hut, Gürtel, Buddy und Cape. Welche es gibt,
 * steht im Katalog vom Salami-Server ({@link WingsCatalog}) – neue Flügel brauchen kein Update. Gezeichnet
 * werden sie von {@link dev.salamiclient.render.WingsLayer}. Andere Salami-Spieler sehen deine Flügel über den
 * Cape-Server ({@link SharedCapes}), so wie deinen Hut.
 */
public final class WingsModule extends Module {
	private static WingsModule instance;

	/** Name der gewählten Flügel ({@code cloud_wings}) oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting wings = add(new TextSetting("wings", "", 24));
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Flügel anderer, die der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private @Nullable String askedFor;

	public WingsModule() {
		super("wings", Category.VISUAL, true);
		instance = this;
		wings.hide();
	}

	public static @Nullable WingsModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	/** Cosmetics-Menü, Reiter Flügel. */
	@Override
	public void openScreen() {
		mc().setScreen(new CosmeticsScreen(mc().screen, CosmeticsScreen.Tab.WINGS));
	}

	/** Name der gewählten Flügel oder leer (keine). */
	public String selectedId() {
		return wings.get().toLowerCase(Locale.ROOT);
	}

	/** Die gewählten Flügel oder {@code null} (keine, oder es gibt sie nicht mehr). */
	public @Nullable Wings selected() {
		return WingsCatalog.get(selectedId());
	}

	/** Was der Spieler davon wirklich trägt: nur, was er (schon) verdient hat – siehe {@link HatsModule#worn}. */
	public @Nullable Wings worn() {
		Wings selected = selected();
		return selected != null && Rewards.has(selected.reward()) ? selected : null;
	}

	/** Flügel anlegen; {@code null} oder leer nimmt sie ab. */
	public void choose(@Nullable String id) {
		wings.set(id == null ? "" : id);
	}

	/** Was andere Salami-Spieler von dir sehen sollen ({@code "cloud_wings"}) oder {@code null}. */
	public static @Nullable String sharedWings() {
		WingsModule module = instance;
		Wings selected = module == null || !module.isEnabled() ? null : module.worn();
		return selected == null ? null : selected.id();
	}

	/**
	 * Welche Flügel trägt das Wesen mit dieser Entity-ID gerade? Der eigene Spieler nach deiner Auswahl,
	 * andere Salami-Spieler laut Cape-Server. Nur im Render-Thread aufrufen.
	 */
	public static @Nullable Wings wingsOf(int entityId) {
		if (entityId == dev.salamiclient.gui.figure.MenuFigure.ID) {
			return dev.salamiclient.gui.figure.MenuFigure.wings();
		}
		WingsModule module = instance;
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
		String id = SharedCapes.wingsOf(player.getUUID());
		Wings theirs = WingsCatalog.get(id);
		if (theirs == null && id != null && !id.equals(module.askedFor)) {
			// jemand trägt Flügel, die es hier noch nicht gibt: Katalog neu holen
			module.askedFor = id;
			WingsCatalog.refreshSoon();
		}
		return theirs;
	}
}
