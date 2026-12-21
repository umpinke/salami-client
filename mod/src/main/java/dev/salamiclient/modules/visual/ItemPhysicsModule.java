package dev.salamiclient.modules.visual;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import net.minecraft.world.phys.AABB;

/**
 * Item Physics: fallen gelassene Gegenstände schweben und drehen sich nicht mehr, sondern liegen
 * flach auf dem Boden (Blöcke stehen still auf dem Boden). Nur Optik.
 */
public final class ItemPhysicsModule extends Module {
	/** Dünner als das ist ein flaches Item-Modell (Schwert, Apfel …), kein Block. */
	private static final double FLAT_DEPTH = 0.15;
	/** Bis zu dieser Tiefe legt Minecraft die Exemplare eines Stapels hintereinander (ItemEntityRenderer). */
	private static final double VANILLA_FLAT_DEPTH = 0.0625;

	private static ItemPhysicsModule instance;

	public ItemPhysicsModule() {
		super("item_physics", Category.VISUAL);
		instance = this;
	}

	/** Für {@code ItemEntityRendererMixin}. */
	public static boolean active() {
		return instance != null && instance.isEnabled();
	}

	public static boolean isFlat(AABB modelBox) {
		return modelBox.getZsize() < FLAT_DEPTH;
	}

	/**
	 * Höhe über dem Boden: Blöcke mit der Unterseite auf dem Boden. Flache Items werden um 90° um X
	 * gekippt – ihre Tiefe z wird dabei zu -y, also um {@code maxZ} anheben (plus ein Hauch gegen Flackern).
	 *
	 * <p>{@code count} = wie viele Exemplare Minecraft für den Stapel zeichnet (1–5). Flache Items reiht es
	 * hintereinander auf, die Mitte des Stapels am Ursprung: hingelegt läge die untere Hälfte im Boden –
	 * also den ganzen Stapel um seine halbe Höhe anheben.
	 */
	public static float restingHeight(AABB modelBox, int count) {
		if (!isFlat(modelBox)) {
			return (float) -modelBox.minY;
		}
		double depth = modelBox.getZsize();
		double halfStack = depth <= VANILLA_FLAT_DEPTH ? depth * 1.5 * (Math.max(1, count) - 1) / 2.0 : 0.0;
		return (float) (modelBox.maxZ + halfStack + 0.01);
	}
}
