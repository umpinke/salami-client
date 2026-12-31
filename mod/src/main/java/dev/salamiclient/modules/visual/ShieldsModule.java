package dev.salamiclient.modules.visual;

import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.cosmetics.ShieldCatalog.Shield;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Player;
import org.jetbrains.annotations.Nullable;

import java.util.Locale;

/**
 * Salami-Schilde (Cosmetics → Schilde): dein Schild sieht in der Hand anders aus, auch animiert – nur Optik.
 * Welche es gibt, steht im Katalog vom Salami-Server ({@link ShieldCatalog}). Gezeichnet werden sie von
 * {@link dev.salamiclient.render.ShieldSkins}. Andere Salami-Spieler sehen deins über den Cape-Server.
 */
public final class ShieldsModule extends Module {
	private static ShieldsModule instance;

	/** Name des gewählten Schildes oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting shield = add(new TextSetting("shield", "", 24));
	private final BoolSetting animated = add(new BoolSetting("animated", true));
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Schild eines anderen, das der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private @Nullable String askedFor;

	public ShieldsModule() {
		super("shields", Category.VISUAL, true);
		instance = this;
		shield.hide();
	}

	public static @Nullable ShieldsModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	/** Cosmetics-Menü, Reiter Schilde. */
	@Override
	public void openScreen() {
		mc().setScreen(new CosmeticsScreen(mc().screen, CosmeticsScreen.Tab.SHIELDS));
	}

	/** Name des gewählten Schildes, auch eines, das er (noch) nicht tragen darf, oder leer. */
	public String selectedId() {
		return shield.get().toLowerCase(Locale.ROOT);
	}

	/** Das Schild, das der Spieler gewählt hat und tragen darf, sonst {@code null}. */
	public @Nullable Shield worn() {
		Shield selected = ShieldCatalog.get(selectedId());
		return selected != null && !selected.exclusive() && Rewards.has(selected.reward()) ? selected : null;
	}

	/** Schild wählen; {@code null} oder leer nimmt wieder das normale. */
	public void choose(@Nullable String id) {
		shield.set(id == null ? "" : id);
	}

	public static boolean animationsOn() {
		return instance != null && instance.animated.isOn();
	}

	/** Was andere Salami-Spieler von dir sehen sollen oder {@code null}. */
	public static @Nullable String sharedShield() {
		ShieldsModule module = instance;
		Shield selected = module == null || !module.isEnabled() ? null : module.worn();
		return selected == null ? null : selected.id();
	}

	/** Welches Schild trägt dieser Spieler? Du nach deiner Auswahl, andere laut Cape-Server. Nur im Render-Thread. */
	public static @Nullable Shield shieldOf(Player player) {
		ShieldsModule module = instance;
		if (module == null || !module.isEnabled()) {
			return null;
		}
		if (player == Minecraft.getInstance().player) {
			return module.worn();
		}
		if (!module.others.isOn()) {
			return null;
		}
		String id = SharedCapes.shieldOf(player.getUUID());
		Shield theirs = ShieldCatalog.get(id);
		if (theirs == null && id != null && !id.equals(module.askedFor)) {
			// jemand trägt ein Schild, das es hier noch nicht gibt: Katalog neu holen
			module.askedFor = id;
			ShieldCatalog.refreshSoon();
		}
		return theirs;
	}
}
