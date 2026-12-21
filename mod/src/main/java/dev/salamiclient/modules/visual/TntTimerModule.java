package dev.salamiclient.modules.visual;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import net.minecraft.ChatFormatting;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.item.PrimedTnt;
import net.minecraft.world.phys.AABB;

import java.util.HashMap;
import java.util.Map;

/**
 * TNT Timer: zeigt über gezündetem TNT die Zeit bis zur Explosion. Der Name wird nur auf deinem
 * Client gesetzt (der Server sendet für TNT keinen Namen), andere Spieler sehen nichts.
 */
public final class TntTimerModule extends Module {
	private static final double RANGE = 48.0;

	/** Beschriftetes TNT → zuletzt angezeigter Wert (in Zehntelsekunden). */
	private final Map<PrimedTnt, Integer> labelled = new HashMap<>();

	public TntTimerModule() {
		super("tnt_timer", Category.VISUAL);
	}

	@Override
	public void onTick() {
		var player = mc().player;
		// entfernt oder aus einer alten Welt (nach Weltwechsel) – nicht festhalten
		labelled.keySet().removeIf(tnt -> tnt.isRemoved() || tnt.level() != mc().level);
		for (PrimedTnt tnt : mc().level.getEntitiesOfClass(PrimedTnt.class, player.getBoundingBox().inflate(RANGE))) {
			labelled.putIfAbsent(tnt, -1);
		}
		// Alles, was einmal beschriftet ist, läuft weiter – auch TNT, das aus der Reichweite fliegt
		// (Kanone) oder von dem du wegläufst. Sonst bliebe die letzte Zahl stehen.
		for (Map.Entry<PrimedTnt, Integer> entry : labelled.entrySet()) {
			PrimedTnt tnt = entry.getKey();
			int fuse = Math.max(0, tnt.getFuse());
			int tenths = fuse / 2; // 1 Tick = 0,05 s
			if (entry.getValue() == tenths) {
				continue;
			}
			entry.setValue(tenths);
			ChatFormatting color = fuse > 40 ? ChatFormatting.GREEN : fuse > 20 ? ChatFormatting.GOLD : ChatFormatting.RED;
			tnt.setCustomName(Component.literal(tenths / 10 + "." + tenths % 10 + "s").withStyle(color));
			tnt.setCustomNameVisible(true);
		}
	}

	@Override
	protected void onDisable() {
		for (PrimedTnt tnt : labelled.keySet()) {
			tnt.setCustomName(null);
			tnt.setCustomNameVisible(false);
		}
		labelled.clear();
	}
}
