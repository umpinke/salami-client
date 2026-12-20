package dev.salamiclient.modules.visual;

import dev.salamiclient.module.AttackListener;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.HudModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;

/**
 * Combo Counter: zählt Treffer in Folge. Ein Treffer zählt, wenn das Ziel gerade
 * verwundbar war (keine Unverwundbarkeits-Ticks). Die Combo endet, wenn du selbst
 * getroffen wirst oder eine Weile nicht triffst.
 */
public final class ComboCounterModule extends HudModule implements AttackListener {
	private final NumberSetting timeout = add(new NumberSetting("timeout", 3, 1, 10, 0.5));

	private int combo;
	private int best;
	private long lastHitMillis;

	public ComboCounterModule() {
		super("combo_counter", Category.HUD, false, 0.47, 0.60);
	}

	@Override
	protected void onEnable() {
		combo = 0;
		pending = null;
	}

	/** Ziel des letzten Schlags, solange noch offen ist, ob der Server ihn als Treffer wertet. */
	private LivingEntity pending;
	private int pendingHurtTime;
	private int pendingTicks;
	/** So lange (Ticks) darf die Antwort des Servers brauchen – reicht für etwa 500 ms Ping. */
	private static final int CONFIRM_TICKS = 12;

	/**
	 * Ein Schlag allein zählt noch nicht: Schild, Schutzzeit, Teamschutz oder Schutzzonen lassen ihn
	 * verpuffen. Gezählt wird erst, wenn das Ziel danach wirklich aufleuchtet (siehe {@link #onTick()}).
	 */
	@Override
	public void beforeAttack(Entity target) {
		if (target instanceof LivingEntity living && living.isAlive()) {
			if (pending != living) {
				pending = living;
				pendingHurtTime = living.hurtTime;
			}
			pendingTicks = CONFIRM_TICKS;
		}
	}

	@Override
	public void onTick() {
		if (pending != null) {
			if (pending.hurtTime > pendingHurtTime) {
				// das Aufleuchten hat neu begonnen: der Server hat den Treffer angenommen
				combo++;
				best = Math.max(best, combo);
				lastHitMillis = System.currentTimeMillis();
				pending = null;
			} else if (--pendingTicks <= 0 || pending.isRemoved()) {
				pending = null;
			} else {
				pendingHurtTime = pending.hurtTime;
			}
		}
		boolean gotHit = mc().player.hurtTime > 0;
		boolean expired = System.currentTimeMillis() - lastHitMillis > timeout.get() * 1000;
		if (combo > 0 && (gotHit || expired)) {
			combo = 0;
		}
	}

	public int combo() {
		return combo;
	}

	@Override
	public boolean hasContent() {
		return combo > 0;
	}

	/** Anzeigetext, nur neu gebaut, wenn sich die Combo ändert. */
	private int shownCombo = -1;
	private String text = "";
	private int width;

	private String text() {
		if (shownCombo != combo) {
			shownCombo = combo;
			text = I18n.get("salami.module.combo_counter.label", Math.max(combo, 0));
			width = mc().font.width(text) - 1;
		}
		return text;
	}

	@Override
	public int width() {
		text();
		return width;
	}

	@Override
	public int height() {
		return 8;
	}

	@Override
	protected void render(GuiGraphics graphics, DeltaTracker delta) {
		int color = combo >= 5 ? accentColor() : textColor();
		GuiDraw.text(graphics, mc().font, text(), 0, 0, color, shadow());
	}
}
