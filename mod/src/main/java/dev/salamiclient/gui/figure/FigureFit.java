package dev.salamiclient.gui.figure;

import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmotePictures;
import dev.salamiclient.gui.figure.FigureIcons.Placed;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Wie nah die Figur auf der Bühne steht: so nah wie möglich, ohne dass Krone, Flügel oder Ballon oben oder seitlich
 * hinausragen. Gerechnet wird im Hintergrund; bis dahin gilt der letzte Stand.
 */
final class FigureFit {
	static final float FEET_Y = 201F;
	static final float CENTER_X = 77F;
	private static final float LYING_X = 74F;
	private static final float LYING_Y = 206F;
	private static final float TOP = 62F;
	private static final float SIDE = 4F;
	/** UI-Pixel je Modell-Pixel, wenn alles passt. */
	private static final float NEAR = 3.75F;
	private static final float FEET = 24F;
	/** Flügel schlagen, Schweife schwingen. */
	private static final float AIR = 1.05F;
	/** Blickwinkel auf liegende Emotes. */
	static final float LYING_YAW = -(float) Math.toDegrees(0.9);
	private static final float LYING_HEIGHT = 21F;
	private static final int SAMPLES = 9;

	/** Maßstab, Mitte des Körpers und Höhe der Füße; {@code lying}: von der Seite zeigen. */
	record Place(float scale, float x, float feet, boolean lying) {}

	private static final Place USUAL = new Place(NEAR, CENTER_X, FEET_Y, false);

	private record Key(List<Object> worn, @Nullable Emote emote, int yaw) {}

	private static final Map<Key, CompletableFuture<Place>> KNOWN = new HashMap<>();
	private static final Map<Emote, CompletableFuture<Boolean>> LYING = new HashMap<>();
	private static Place last = USUAL;

	private FigureFit() {}

	/** Liegt oder kniet die Figur bei diesem Emote die meiste Zeit? */
	static boolean lying(@Nullable Emote emote) {
		if (emote == null) {
			return false;
		}
		CompletableFuture<Boolean> known = LYING.computeIfAbsent(emote, e -> {
			List<List<Placed>> moments = moments(e);
			return CompletableFuture.supplyAsync(() -> {
				Matrix4f straight = new Matrix4f();
				long low = moments.stream().map(parts -> FigurePainter.bounds(body(parts), straight)).filter(box -> box[3] - box[1] < LYING_HEIGHT).count();
				return low * 2 > moments.size();
			});
		});
		return known.isDone() && !known.isCompletedExceptionally() && known.join();
	}

	private static List<Placed> body(List<Placed> parts) {
		return parts.subList(0, Math.min(parts.size(), Emote.Limb.values().length));
	}

	private static List<List<Placed>> moments(Emote emote) {
		PlayerSkin skin = MenuFigure.body();
		FigureIcons.SkinModel model = FigureIcons.skinModel(skin.body().texturePath(), skin.model() == PlayerModelType.SLIM);
		List<List<Placed>> moments = new ArrayList<>();
		for (int i = 0; i < SAMPLES; i++) {
			moments.add(EmotePictures.parts(emote, model, emote.durationMs() / 1000F * i / (SAMPLES - 1)));
		}
		return moments;
	}

	/** {@code yaw} in Grad wie bei {@link MenuFigure#draw}. */
	static Place of(float yaw, float pitch) {
		int turned = Math.floorMod(Math.round(yaw / 6F) * 6, 360);
		List<Hat> hats = MenuFigure.hats();
		List<Belt> belts = MenuFigure.belts();
		Wings wings = MenuFigure.wings();
		List<BuddyModule.Wish> buddies = MenuFigure.buddies();
		MiniMeModule.Wish mini = MenuFigure.miniMe();
		List<Object> worn = new ArrayList<>(hats);
		worn.addAll(belts);
		worn.addAll(buddies);
		if (wings != null) {
			worn.add(wings);
		}
		if (mini != null) {
			worn.add(mini.place());
		}
		Emote emote = MenuFigure.shownEmote();
		Key key = new Key(worn, emote, turned);
		CompletableFuture<Place> known = KNOWN.get(key);
		if (known == null) {
			if (KNOWN.size() > 300) {
				KNOWN.clear();
			}
			List<List<Placed>> scenes = new ArrayList<>();
			List<Placed> standing = OutfitPictures.worn(hats, belts, wings, buddies);
			if (mini != null) {
				standing.add(mini(mini.place(), hats));
			}
			boolean lying = lying(emote);
			if (!lying) {
				scenes.add(standing);
			}
			if (emote != null) {
				scenes.addAll(moments(emote));
			}
			known = CompletableFuture.supplyAsync(() -> fit(scenes, turned, pitch, lying));
			if (emote == null || LYING.get(emote).isDone()) {
				KNOWN.put(key, known);
			}
		}
		if (known.isDone() && !known.isCompletedExceptionally()) {
			last = known.join();
		}
		return last;
	}

	private static Place fit(List<List<Placed>> scenes, float yaw, float pitch, boolean lying) {
		Matrix4f view = FigurePainter.view((float) Math.toRadians(-yaw), (float) Math.toRadians(pitch));
		float left = -5F;
		float right = 5F;
		float top = -9F;
		float bottom = lying ? -100F : FEET;
		for (List<Placed> scene : scenes) {
			if (!scene.isEmpty()) {
				float[] box = FigurePainter.bounds(scene, view);
				left = Math.min(left, box[0]);
				right = Math.max(right, box[2]);
				top = Math.min(top, box[1]);
				bottom = Math.max(bottom, box[3]);
			}
		}
		left *= AIR;
		right *= AIR;
		if (lying) {
			float scale = Math.min(NEAR, (147F - 2F * SIDE) / (right - left));
			return new Place(scale, LYING_X - (left + right) / 2F * scale, LYING_Y - (bottom - FEET) * scale, true);
		}
		float scale = Math.min(Math.min(NEAR, (FEET_Y - TOP) / (FEET - top)), Math.min((CENTER_X - SIDE) / -left, (147F - SIDE - CENTER_X) / right));
		return new Place(scale, CENTER_X, FEET_Y, false);
	}

	private static final BoxModel MINI = BoxModel.of(new float[] {-8, -32, -3, 8, -32, 3, 8, 0, 3, -8, 0, -3, 0, 0, 1}, new int[] {0xFFFFFFFF});

	private static Placed mini(MiniMeModule.Place place, List<Hat> hats) {
		float head = -8F;
		for (Hat hat : hats) {
			head = hat.anchor() == Hat.Anchor.HEAD ? Math.min(head, hat.model().top() * hat.scale()) : head;
		}
		return new Placed(MINI, switch (place) {
			case HAND -> new Matrix4f().translate(-6.5F, 21.3F, 0F).scale(0.28F);
			case HEAD -> new Matrix4f().translate(0F, head, 0F).scale(0.28F);
			case FOLLOW -> new Matrix4f().translate(-13F, 24F, -3F).scale(0.392F);
			default -> new Matrix4f().translate(-6.8F, -0.2F, 0F).scale(0.28F);
		});
	}
}
