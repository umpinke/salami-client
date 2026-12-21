package dev.salamiclient.modules.visual;

import java.util.ArrayList;
import java.util.List;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.HudModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.BoolSetting;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;

/** Armor HUD: eigene Rüstung (und optional Haupthand) mit Haltbarkeit in Prozent. */
public final class ArmorHudModule extends HudModule {
	private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET};
	private static final int ROW = 17;

	private final BoolSetting percent = add(new BoolSetting("percent", true));
	private final BoolSetting mainHand = add(new BoolSetting("main_hand", true));

	public ArmorHudModule() {
		super("armor_hud", Category.HUD, false, 0.72, 0.62); // rechts neben der Hotbar, nicht im Chat
	}

	@Override
	public int width() {
		return percent.isOn() ? 16 + 4 + mc().font.width("100%") : 16;
	}

	/** Was gerade angezeigt wird (einmal pro Tick gesammelt): leere Plätze bekommen keine Zeile. */
	private final List<ItemStack> rows = new ArrayList<>();

	@Override
	public void onTick() {
		rows.clear();
		if (mainHand.isOn()) {
			addRow(mc().player.getMainHandItem());
		}
		for (EquipmentSlot slot : SLOTS) {
			addRow(mc().player.getItemBySlot(slot));
		}
	}

	private void addRow(ItemStack stack) {
		if (!stack.isEmpty()) {
			rows.add(stack);
		}
	}

	/** Ohne Rüstung und mit leerer Hand gibt es nichts zu zeigen – auch keinen leeren Kasten. */
	@Override
	public boolean hasContent() {
		return !rows.isEmpty();
	}

	@Override
	public int height() {
		return ROW * Math.max(1, rows.size());
	}

	@Override
	protected void render(GuiGraphics graphics, DeltaTracker delta) {
		int y = 0;
		for (ItemStack stack : rows) {
			drawRow(graphics, stack, y);
			y += ROW;
		}
	}

	private void drawRow(GuiGraphics graphics, ItemStack stack, int y) {
		if (stack.isEmpty()) {
			return;
		}
		GuiDraw.item(graphics, stack, 0, y);
		GuiDraw.itemDecorations(graphics, mc().font, stack, 0, y);
		if (percent.isOn() && stack.isDamageableItem()) {
			int left = 100 - Math.round(100f * stack.getDamageValue() / stack.getMaxDamage());
			int color = left > 50 ? 0xFF55FF55 : left > 20 ? 0xFFFFAA00 : 0xFFFF5555;
			GuiDraw.text(graphics, mc().font, left + "%", 20, y + 4, color, shadow());
		} else if (percent.isOn() && stack.getCount() > 1) {
			GuiDraw.text(graphics, mc().font, "x" + stack.getCount(), 20, y + 4, textColor(), shadow());
		}
	}
}
