package dev.salamiclient.gui.figure;

import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.gui.figure.FigureIcons.Placed;
import dev.salamiclient.modules.visual.BuddyModule;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;

import java.util.ArrayList;
import java.util.List;

/**
 * Bilder ganzer Outfits: die eigene Figur mit allen Teilen zugleich. Gezeichnet wie {@link FigureIcons} im Hintergrund und
 * aufgehoben, bis sich das Outfit, der Skin oder ein Modell ändert.
 */
public final class OutfitPictures {
	/** Farbe des Capes: Von vorn sieht man nur seinen Rand. */
	private static final int CAPE = 0xFF4A2A2A;
	private static final BoxModel CAPE_BOX = box(-5F, 0F, 2.3F, 10F, 16F, 1F);

	private OutfitPictures() {}

	private record Source(Look look, List<Object> models) {}

	/** {@code name} macht das Bild eindeutig ({@code now}, eine Outfit-ID). */
	public static @Nullable Picture get(String name, Look look) {
		List<Hat> hats = look.hats().stream().map(HatCatalog::get).filter(java.util.Objects::nonNull).toList();
		List<Belt> belts = look.belts().stream().map(BeltCatalog::get).filter(java.util.Objects::nonNull).toList();
		Wings wings = WingsCatalog.get(look.wings());
		List<BuddyModule.Wish> buddies = new ArrayList<>();
		for (BuddyModule.Choice choice : look.buddies()) {
			Hat buddy = BuddyCatalog.get(choice.id());
			if (buddy != null) {
				buddies.add(new BuddyModule.Wish(buddy, choice.place()));
			}
		}
		List<Object> models = new ArrayList<>(hats);
		models.addAll(belts);
		models.addAll(buddies);
		if (wings != null) {
			models.add(wings);
		}
		boolean cape = !look.cape().isEmpty();
		return FigureIcons.outfit("outfit_" + name.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9_]", "_"), new Source(look, models),
			skin -> {
				List<Placed> parts = skin.whole();
				parts.addAll(worn(hats, belts, wings, buddies));
				if (cape && wings == null) {
					parts.add(new Placed(CAPE_BOX, new Matrix4f().rotateX(0.1F)));
				}
				return parts;
			});
	}

	/** Alles Getragene an seinem Platz an der stehenden Figur. */
	static List<Placed> worn(List<Hat> hats, List<Belt> belts, @Nullable Wings wings, List<BuddyModule.Wish> buddies) {
		List<Placed> parts = new ArrayList<>();
		float headTop = -8F;
		for (Hat hat : hats) {
			boolean shoulder = hat.anchor() == Hat.Anchor.SHOULDER;
			parts.add(new Placed(hat.model(), shoulder ? FigureIcons.shoulder(hat) : new Matrix4f().scale(hat.scale())));
			headTop = shoulder ? headTop : Math.min(headTop, hat.model().top() * hat.scale());
		}
		for (Belt belt : belts) {
			parts.add(new Placed(belt.model(), new Matrix4f().scale(belt.scale())));
		}
		if (wings != null) {
			parts.add(new Placed(wings.model(), new Matrix4f().scale(wings.scale())));
		}
		for (BuddyModule.Wish wish : buddies) {
			Hat buddy = wish.buddy();
			parts.add(new Placed(buddy.model(), switch (wish.place()) {
				case SHOULDER -> FigureIcons.shoulder(buddy);
				case HEAD -> new Matrix4f().translate(0F, headTop, 0F).scale(buddy.scale());
				case HAND -> new Matrix4f().translate(6.5F, 12.3F - buddy.model().top() * buddy.scale(), 0F).scale(buddy.scale());
				case FOLLOW -> new Matrix4f().translate(13F, 24F, -3F).scale(buddy.scale());
			}));
		}
		return parts;
	}

	private static BoxModel box(float x, float y, float z, float w, float h, float d) {
		float x1 = x + w;
		float y1 = y + h;
		float z1 = z + d;
		float[] quads = {
			x, y, z, x1, y, z, x1, y1, z, x, y1, z, 0, 0, -1,
			x1, y, z1, x, y, z1, x, y1, z1, x1, y1, z1, 0, 0, 1,
			x, y, z1, x, y, z, x, y1, z, x, y1, z1, -1, 0, 0,
			x1, y, z, x1, y, z1, x1, y1, z1, x1, y1, z, 1, 0, 0,
			x, y, z1, x1, y, z1, x1, y, z, x, y, z, 0, -1, 0,
			x, y1, z, x1, y1, z, x1, y1, z1, x, y1, z1, 0, 1, 0};
		return BoxModel.of(quads, new int[] {CAPE, CAPE, CAPE, CAPE, CAPE, CAPE});
	}
}
