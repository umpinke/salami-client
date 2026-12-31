package dev.salamiclient.gui.figure;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmotePictures;
import dev.salamiclient.emotes.Joints;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.render.HatLayer;
import dev.salamiclient.render.Textures;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;

/**
 * Kleine Bilder für die Kacheln im Cosmetics-Menü: jedes Teil an deiner eigenen Figur, jedes Emote in seiner Haltung.
 * Gezeichnet wird ohne Grafikkarte auf einem eigenen Thread, einmal je Teil und Skin – ein neues Teil vom Server braucht
 * so kein eigenes Bild. Bis ein Bild fertig ist, liefern die Methoden {@code null}. Nur im Render-Thread aufrufen.
 */
public final class FigureIcons {
	/** Größe der Bilder in Pixeln. */
	public static final int W = 234;
	public static final int H = 204;
	private static final float FRONT = (float) Math.toRadians(28);
	private static final float BACK = (float) Math.toRadians(180 - 24);
	private static final float PITCH = (float) Math.toRadians(12);
	private static final float ALONE = 0.45F;
	/** Bilder der Emotes und ganzer Outfits. */
	public static final int EMOTE_W = 264;
	public static final int EMOTE_H = 186;
	public static final int OUTFIT_W = 276;
	public static final int OUTFIT_H = 340;
	private static final float OUTFIT_PITCH = 0.12F;
	/** So weit unter dem Hals stehen die Füße (Pixel). */
	private static final float FEET = 24F;
	/** Eine Büste endet hier (Pixel unter dem Hals). */
	private static final float BUST = 9F;

	/** Ein Modell und wo es an der Figur sitzt. */
	public record Placed(BoxModel model, Matrix4f at) {}

	/** So viele Bilder bleiben auch bei geschlossenem Menü liegen: Beim nächsten Öffnen sind sie sofort da. */
	private static final int KEPT = 200;
	/** Höchstens so viele Bilder fangen in {@link #WINDOW_NS} an oder werden fertig – sonst ruckelt das Öffnen. */
	private static final int AT_ONCE = 4;
	private static final long WINDOW_NS = 6_000_000L;

	private static long windowStart;
	private static int inWindow;

	private static final class Icon {
		int w;
		int h;
		long usedAt;
		Object source;
		Identifier skin;
		CompletableFuture<int[]> drawing;
		@Nullable Picture texture;
		/** Nach einem Fehlschlag: vorher nicht noch einmal versuchen. */
		long retryAt;
	}

	private static final long RETRY_MS = 10_000L;
	/** Ersetzte Texturen: Im selben Bild sind sie vielleicht schon gezeichnet, deshalb erst später freigeben. */
	private static final Map<Identifier, Long> REPLACED = new HashMap<>();
	private static final long RELEASE_AFTER_MS = 1_000L;
	private static int version;

	private static final Map<String, Icon> ICONS = new HashMap<>();
	private static final Map<Identifier, SkinModel> SKINS = new HashMap<>();
	/** Fertig und schon übernommen. */
	private static final CompletableFuture<int[]> NOTHING_NEW = CompletableFuture.completedFuture(null);
	private static final ExecutorService PAINTER = Executors.newSingleThreadExecutor(runnable -> {
		Thread thread = new Thread(runnable, "Salami Menübilder");
		thread.setDaemon(true);
		thread.setPriority(Thread.MIN_PRIORITY);
		return thread;
	});

	private FigureIcons() {}

	// ------------------------------------------------------------------ Bilder

	public static @Nullable Picture hat(Hat hat) {
		return icon("hat_" + hat.id(), hat, FRONT, skin -> {
			List<Placed> parts = skin.bust(BUST);
			parts.add(new Placed(hat.model(), hat.anchor() == Hat.Anchor.SHOULDER ? shoulder(hat) : new Matrix4f().scale(hat.scale())));
			return parts;
		});
	}

	/** Der Buddy allein, ohne Figur. */
	public static @Nullable Picture buddy(Hat buddy) {
		return picture("buddy_" + buddy.id(), buddy, W, H, false, skin -> () -> FigurePainter.whole(
			List.of(new Placed(buddy.model(), new Matrix4f())), W, H, ALONE, PITCH, false, true));
	}

	public static @Nullable Picture belt(Belt belt) {
		boolean behind = belt.slot() == Belt.Slot.BACK || belt.slot() == Belt.Slot.TAIL;
		if (belt.slot() == Belt.Slot.HIP || belt.slot() == Belt.Slot.TAIL) {
			// Hüfte und Schweif: nur Bauch und Beine, sonst sähe man vom Teil kaum etwas
			return picture("belt_" + belt.id(), belt, W, H, false, skin -> {
				List<Placed> parts = skin.whole();
				Placed item = new Placed(belt.model(), new Matrix4f().scale(belt.scale()));
				parts.add(item);
				return () -> FigurePainter.section(parts, item, W, H, behind ? BACK : -FRONT, PITCH, behind ? 6F : 3.5F, behind ? 25F : 23F);
			});
		}
		return icon("belt_" + belt.id(), belt, behind ? BACK : FRONT, skin -> {
			List<Placed> parts = skin.bust(belt.slot() == Belt.Slot.BACK ? 12F : BUST);
			parts.add(new Placed(belt.model(), new Matrix4f().scale(belt.scale())));
			return parts;
		});
	}

	public static @Nullable Picture wings(Wings wings) {
		return icon("wings_" + wings.id(), wings, BACK, skin -> {
			List<Placed> parts = skin.whole();
			parts.add(new Placed(wings.model(), new Matrix4f().scale(wings.scale())));
			return parts;
		});
	}

	/**
	 * Ein Emote auf seiner Karte: {@link #EMOTE_W} × {@link #EMOTE_H} im Verhältnis 44 × 31. Ist etwas so hoch, dass die
	 * Figur winzig würde, wird sie größer und unten an den Beinen abgeschnitten ({@link Picture#filled}).
	 */
	public static @Nullable Picture emote(Emote emote) {
		EmoteShot shot = EmoteShot.of(emote);
		return picture("emote_" + emote.id(), emote, EMOTE_W, EMOTE_H, true, skin -> {
			List<Placed> parts = EmotePictures.parts(emote, skin, shot.time());
			if (shot.lower() != 0F) {
				for (Placed part : parts) {
					if (emote.props().stream().anyMatch(prop -> prop.model() == part.model())) {
						part.at().translate(0F, shot.lower(), 0F);
					}
				}
			}
			int bodies = Math.min(parts.size(), Emote.Limb.values().length);
			return () -> paintEmote(parts, parts.subList(0, bodies), shot);
		});
	}

	private static int[] paintEmote(List<Placed> parts, List<Placed> body, EmoteShot shot) {
		Matrix4f view = FigurePainter.view(shot.yaw(), shot.pitch());
		float[] all = FigurePainter.bounds(parts, view);
		float[] figure = FigurePainter.bounds(body, view);
		float px = EMOTE_W / 44F; // Bildpunkte je UI-Pixel der Karte
		float width = Math.max(1F, all[2] - all[0]);
		float height = Math.max(1F, all[3] - all[1]);
		float scale = Math.min(38F * px / width, 28.5F * px / height);
		boolean tall = figure[1] - all[1] > 5F && (figure[3] - figure[1]) * scale < 22F * px;
		float ox = EMOTE_W / 2F - (all[0] + all[2]) / 2F * scale;
		if (tall) {
			scale = Math.min(23F * px / (figure[3] - figure[1]), 42F * px / width);
			ox = EMOTE_W / 2F - (all[0] + all[2]) / 2F * scale;
			return FigurePainter.paint(parts, view, EMOTE_W, EMOTE_H, scale, ox, Math.min(2F * px - all[1] * scale, EMOTE_H - all[3] * scale), true);
		}
		return FigurePainter.paint(parts, view, EMOTE_W, EMOTE_H, scale, ox, EMOTE_H - all[3] * scale, true);
	}

	/**
	 * Die ganze Figur mit allem, was in {@code scene} steht: {@link #OUTFIT_W} × {@link #OUTFIT_H}, Füße und Körper immer an
	 * derselben Stelle. {@code name} darf nur a bis z, Ziffern und _ enthalten.
	 */
	static @Nullable Picture outfit(String name, Object source, Scene scene) {
		return picture(name, source, OUTFIT_W, OUTFIT_H, false, skin -> {
			List<Placed> parts = scene.parts(skin);
			return () -> paintOutfit(parts);
		});
	}

	/** Blickwinkel für Outfits, der liebste zuerst. */
	private static final float[] OUTFIT_YAWS = {-0.55F, -0.45F, -0.65F, -0.35F, -0.75F, -0.25F, -0.85F};

	private static int[] paintOutfit(List<Placed> parts) {
		float px = OUTFIT_W / 69F;
		float scale = 2.03F * px; // der Körper ist rund 67 UI-Pixel hoch, in allen Karten gleich
		float left = 4F * px;
		float right = 65F * px;
		float axis = 34.5F * px;
		float shifted = 40.5F * px; // auf der Achse bleiben; reicht es links nicht, höchstens 6 nach rechts
		float[] box = null;
		float yaw = 0F;
		float best = 0F;
		for (float turn : OUTFIT_YAWS) {
			// breite Flügel lieber etwas anders gedreht als kleiner
			float[] seen = FigurePainter.bounds(parts, FigurePainter.view(turn, OUTFIT_PITCH));
			float fits = Math.min(Math.min(scale, 80F * px / Math.max(1F, seen[3] - seen[1])), Math.min((right - left) / Math.max(1F, seen[2] - seen[0]),
				Math.min((shifted - left) / Math.max(1F, -seen[0]), (right - axis) / Math.max(1F, seen[2]))));
			if (fits > best * 1.02F) {
				best = fits;
				yaw = turn;
				box = seen;
			}
		}
		scale = best;
		float x = Math.min(Math.max(axis, left - box[0] * scale), Math.min(shifted, right - box[2] * scale));
		Matrix4f view = FigurePainter.view(yaw, OUTFIT_PITCH);
		return FigurePainter.paint(parts, view, OUTFIT_W, OUTFIT_H, scale, x, OUTFIT_H - 1F - FEET * (float) Math.cos(OUTFIT_PITCH) * scale - 2F * scale * (float) Math.sin(OUTFIT_PITCH), true);
	}

	/** Die Figur, wie sie dasteht (Vorschau in der Auswahl des Designs). */
	public static @Nullable Picture standing() {
		return icon("standing", FigureIcons.class, FRONT, SkinModel::whole);
	}

	/** Vorderseite eines Capes: im 64x32-Layout bei (1,1), 10x16 Pixel – bei HD ({@code size} breit) entsprechend größer. */
	public static void cape(GuiGraphics g, Identifier texture, int size, float x, float y, float w, float h, int tint) {
		int k = Math.max(1, size / 64);
		Picture.blit(g, texture, x, y, w, h, k, k, 10 * k, 16 * k, 64 * k, 32 * k, tint);
	}

	static Matrix4f shoulder(Hat hat) {
		return new Matrix4f().translate(HatLayer.SHOULDER_X, -HatLayer.SHOULDER_FLOAT, 0F).scale(hat.scale());
	}

	/** Menü zu: Die zuletzt gebrauchten Bilder bleiben, ältere werden weggeworfen. */
	public static void clear() {
		if (ICONS.size() > KEPT) {
			List<Map.Entry<String, Icon>> old = new ArrayList<>(ICONS.entrySet());
			old.sort(java.util.Comparator.comparingLong(entry -> entry.getValue().usedAt));
			for (Map.Entry<String, Icon> entry : old.subList(0, old.size() - KEPT)) {
				if (entry.getValue().texture != null) {
					Textures.release(entry.getValue().texture.texture());
				}
				entry.getValue().drawing.cancel(false);
				ICONS.remove(entry.getKey());
			}
		}
		SKINS.clear();
	}

	interface Scene {
		List<Placed> parts(SkinModel skin);
	}

	/** Stellt im Render-Thread zusammen, was zu sehen ist; das Zeichnen selbst läuft danach im Hintergrund. */
	interface Setup {
		Supplier<int[]> arrange(SkinModel skin);
	}

	private static @Nullable Picture icon(String name, Object source, float yaw, Scene scene) {
		return picture(name, source, W, H, false, skin -> () -> FigurePainter.whole(scene.parts(skin), W, H, yaw, PITCH, true, false));
	}

	private static boolean mayWork() {
		long now = System.nanoTime();
		if (now - windowStart > WINDOW_NS) {
			windowStart = now;
			inWindow = 0;
		}
		return inWindow++ < AT_ONCE;
	}

	/** Bild mit {@code w × h} Pixeln; {@code null}, solange es noch gar keins gibt. Neu gezeichnet wird, wenn {@code source} oder der Skin wechselt. */
	static @Nullable Picture picture(String name, Object source, int w, int h, boolean fillable, Setup setup) {
		PlayerSkin look = MenuFigure.body();
		Identifier body = look.body().texturePath();
		long now = System.currentTimeMillis();
		if (!REPLACED.isEmpty()) {
			REPLACED.entrySet().removeIf(old -> {
				boolean over = now - old.getValue() > RELEASE_AFTER_MS || now < old.getValue();
				if (over) {
					Textures.release(old.getKey());
				}
				return over;
			});
		}
		Icon icon = ICONS.get(name);
		if (icon != null && icon.source.equals(source) && icon.skin.equals(body) && icon.retryAt > now) {
			icon.usedAt = now;
			return icon.texture; // gerade gescheitert: anderen Bildern den Platz lassen
		}
		if (icon == null || icon.retryAt != 0L || !icon.source.equals(source) || !icon.skin.equals(body)) {
			if (!mayWork()) {
				return icon == null ? null : icon.texture;
			}
			Icon fresh = new Icon();
			fresh.w = w;
			fresh.h = h;
			fresh.source = source;
			fresh.skin = body;
			fresh.texture = icon == null ? null : icon.texture; // bis das neue Bild fertig ist
			fresh.drawing = CompletableFuture.supplyAsync(setup.arrange(skinModel(body, look.model() == PlayerModelType.SLIM)), PAINTER);
			ICONS.put(name, fresh);
			icon = fresh;
		}
		icon.usedAt = now;
		CompletableFuture<int[]> drawing = icon.drawing;
		if (drawing.isDone() && !drawing.isCancelled() && (icon.texture != null && drawing == NOTHING_NEW || mayWork())) {
			icon.drawing = NOTHING_NEW;
			int[] pixels = null;
			try {
				pixels = drawing.join();
			} catch (RuntimeException e) {
				SalamiClient.LOG.warn("Bild für {} nicht gezeichnet: {}", name, e.toString());
				icon.retryAt = now + RETRY_MS;
			}
			if (pixels != null) {
				NativeImage image = new NativeImage(icon.w, icon.h, false);
				for (int y = 0; y < icon.h; y++) {
					for (int x = 0; x < icon.w; x++) {
						image.setPixel(x, y, pixels[y * icon.w + x]);
					}
				}
				Identifier id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "figure/" + name + "_" + ++version);
				Textures.register(id, () -> "salami figure " + name, image, Textures.Filter.LINEAR_CLAMP);
				if (icon.texture != null) {
					REPLACED.put(icon.texture.texture(), now);
				}
				icon.texture = framed(id, pixels, icon.w, icon.h, fillable);
			}
		}
		return icon.texture;
	}

	/** Der sichtbare Teil des Bildes; reicht er unten bis zum Rand und oben fast, ist er angeschnitten und füllt seine Karte. */
	private static Picture framed(Identifier id, int[] pixels, int w, int h, boolean fillable) {
		int x0 = w;
		int y0 = h;
		int x1 = 0;
		int y1 = 0;
		int lowest = 0;
		for (int y = 0; y < h; y++) {
			for (int x = 0; x < w; x++) {
				if (pixels[y * w + x] >>> 24 > 8) {
					x0 = Math.min(x0, x);
					x1 = Math.max(x1, x + 1);
					y0 = Math.min(y0, y);
					y1 = y + 1;
					lowest += y == h - 1 ? 1 : 0;
				}
			}
		}
		if (fillable && y0 < h / 14 && y1 == h && lowest > w / 40) {
			return new Picture(id, w, h, 0, 0, w, h, true);
		}
		return x1 <= x0 ? new Picture(id, w, h, 0, 0, w, h, false) : new Picture(id, w, h, x0, y0, x1, y1, false);
	}

	/** Sind alle bisher verlangten Bilder fertig? (für Fotos in Gametests) */
	public static boolean ready() {
		return ICONS.values().stream().allMatch(icon -> icon.drawing.isDone() && icon.texture != null);
	}

	static SkinModel skinModel(Identifier texture, boolean slim) {
		SkinModel known = SKINS.get(texture);
		if (known != null) {
			return known;
		}
		int[] pixels = SkinPixels.of(texture);
		if (pixels == null) {
			pixels = SkinPixels.of(DefaultPlayerSkin.getDefaultTexture()); // lädt noch: später neu versuchen
			return new SkinModel(pixels == null ? new int[64 * 64] : pixels, slim);
		}
		SkinModel model = new SkinModel(pixels, slim);
		SKINS.put(texture, model);
		return model;
	}

	// ------------------------------------------------------------------ Figur aus einem Skin

	/** Die Körperteile eines Skins, jeder Bildpunkt eine Fläche; Nullpunkt ist jeweils das Gelenk. */
	public static final class SkinModel {
		private final int[] skin;
		private final Map<Emote.Limb, BoxModel> limbs = new HashMap<>();
		private final boolean slim;

		SkinModel(int[] skin, boolean slim) {
			this.skin = skin;
			this.slim = slim;
			for (Emote.Limb limb : Emote.Limb.values()) {
				limbs.put(limb, limb(limb, Float.MAX_VALUE, null));
			}
		}

		public BoxModel limb(Emote.Limb limb) {
			return limbs.get(limb);
		}

		/** Das Körperteil mit gebogenem Gelenk, im Raum seiner Haupthälfte. */
		public BoxModel bent(Emote.Limb limb, Joints.Bend bend) {
			return limb(limb, Float.MAX_VALUE, bend);
		}

		public boolean slim() {
			return slim;
		}

		/** Gelenk des Körperteils an der stehenden Figur. */
		private static Matrix4f joint(Emote.Limb limb) {
			return switch (limb) {
				case RIGHT_ARM -> new Matrix4f().translate(-5F, 2F, 0F).rotateZ(0.05F);
				case LEFT_ARM -> new Matrix4f().translate(5F, 2F, 0F).rotateZ(-0.05F);
				case RIGHT_LEG -> new Matrix4f().translate(-1.9F, 12F, 0F);
				case LEFT_LEG -> new Matrix4f().translate(1.9F, 12F, 0F);
				case HEAD, BODY -> new Matrix4f();
			};
		}

		List<Placed> whole() {
			List<Placed> parts = new ArrayList<>();
			for (Emote.Limb limb : Emote.Limb.values()) {
				parts.add(new Placed(limbs.get(limb), joint(limb)));
			}
			return parts;
		}

		/** Kopf und Oberkörper bis {@code end} Pixel unter dem Hals. */
		List<Placed> bust(float end) {
			List<Placed> parts = new ArrayList<>();
			parts.add(new Placed(limbs.get(Emote.Limb.HEAD), new Matrix4f()));
			parts.add(new Placed(limb(Emote.Limb.BODY, end, null), new Matrix4f()));
			parts.add(new Placed(limb(Emote.Limb.RIGHT_ARM, end - 2F, null), joint(Emote.Limb.RIGHT_ARM)));
			parts.add(new Placed(limb(Emote.Limb.LEFT_ARM, end - 2F, null), joint(Emote.Limb.LEFT_ARM)));
			return parts;
		}

		private BoxModel limb(Emote.Limb limb, float end, Joints.@Nullable Bend bend) {
			int arm = slim ? 3 : 4;
			Quads quads = new Quads(skin, end, bend);
			switch (limb) {
				case HEAD -> quads.layers(0, 0, 32, 0, -4, -8, -4, 8, 8, 8, 0.5F);
				case BODY -> quads.layers(16, 16, 16, 32, -4, 0, -2, 8, 12, 4, 0.25F);
				case RIGHT_ARM -> quads.layers(40, 16, 40, 32, 1 - arm, -2, -2, arm, 12, 4, 0.25F);
				case LEFT_ARM -> quads.layers(32, 48, 48, 48, -1, -2, -2, arm, 12, 4, 0.25F);
				case RIGHT_LEG -> quads.layers(0, 16, 0, 32, -2, 0, -2, 4, 12, 4, 0.25F);
				case LEFT_LEG -> quads.layers(16, 48, 0, 48, -2, 0, -2, 4, 12, 4, 0.25F);
			}
			return quads.model();
		}
	}

	private static final class Quads {
		private final int[] skin;
		private final float end;
		private final Joints.@Nullable Bend bend;
		private final Vector3f bent = new Vector3f();
		/** Ober- und Unterkante des Würfels, der gerade gezeichnet wird. */
		private float top;
		private float bottom;
		private float[] quads = new float[BoxModel.QUAD * 1024];
		private int[] colors = new int[1024];
		private int count;

		Quads(int[] skin, float end, Joints.@Nullable Bend bend) {
			this.skin = skin;
			this.end = end;
			this.bend = bend;
		}

		BoxModel model() {
			return BoxModel.of(Arrays.copyOf(quads, count * BoxModel.QUAD), Arrays.copyOf(colors, count));
		}

		/** Grundschicht bei (u, v) und die etwas größere zweite Schicht bei (u2, v2) im Skin. */
		void layers(int u, int v, int u2, int v2, float x, float y, float z, int w, int h, int d, float grow) {
			box(u, v, x, y, z, w, h, d, 0F);
			box(u2, v2, x, y, z, w, h, d, grow);
		}

		private void box(int u, int v, float x, float y, float z, int w, int h, int d, float grow) {
			float x0 = x - grow;
			float y0 = y - grow;
			float z0 = z - grow;
			float x1 = x + w + grow;
			float y1 = y + h + grow;
			float z1 = z + d + grow;
			top = y0;
			bottom = y1;
			face(u, v + d, d, h, x0, y0, z1, 0, 0, z0 - z1, 0, y1 - y0, 0, -1, 0, 0);
			face(u + d, v + d, w, h, x0, y0, z0, x1 - x0, 0, 0, 0, y1 - y0, 0, 0, 0, -1);
			face(u + d + w, v + d, d, h, x1, y0, z0, 0, 0, z1 - z0, 0, y1 - y0, 0, 1, 0, 0);
			face(u + 2 * d + w, v + d, w, h, x1, y0, z1, x0 - x1, 0, 0, 0, y1 - y0, 0, 0, 0, 1);
			face(u + d, v, w, d, x0, y0, z1, x1 - x0, 0, 0, 0, 0, z0 - z1, 0, -1, 0);
			face(u + d + w, v, w, d, x0, y1, z1, x1 - x0, 0, 0, 0, 0, z0 - z1, 0, 1, 0);
		}

		/** Eine Seite: Bildausschnitt, linke obere Ecke, Weg nach rechts (a), Weg nach unten (b), Normale. */
		private void face(int u, int v, int w, int h, float x, float y, float z, float ax, float ay, float az, float bx, float by, float bz,
				float nx, float ny, float nz) {
			for (int j = 0; j < h; j++) {
				if (y + by * (j + 0.5F) / h > end) {
					continue;
				}
				for (int i = 0; i < w; i++) {
					int color = skin[(v + j) * 64 + u + i];
					if (color >>> 24 < 26) {
						continue;
					}
					if (count == colors.length) {
						colors = Arrays.copyOf(colors, count * 2);
						quads = Arrays.copyOf(quads, count * 2 * BoxModel.QUAD);
					}
					int o = count * BoxModel.QUAD;
					corner(o, x, y, z, ax, ay, az, bx, by, bz, i / (float) w, j / (float) h);
					corner(o + 3, x, y, z, ax, ay, az, bx, by, bz, (i + 1) / (float) w, j / (float) h);
					corner(o + 6, x, y, z, ax, ay, az, bx, by, bz, (i + 1) / (float) w, (j + 1) / (float) h);
					corner(o + 9, x, y, z, ax, ay, az, bx, by, bz, i / (float) w, (j + 1) / (float) h);
					quads[o + 12] = nx;
					quads[o + 13] = ny;
					quads[o + 14] = nz;
					if (bend != null) {
						bend(o, y + by * (j + 0.5F) / h);
					}
					colors[count++] = 0xFF000000 | color;
				}
			}
		}

		/** Biegt die Fläche ab {@code o}; {@code height}: Höhe ihrer Mitte. */
		private void bend(int o, float height) {
			for (int c = o; c < o + 12; c += 3) {
				put(c, bend.point(top, bottom, quads[c], quads[c + 1], quads[c + 2], bent));
			}
			put(o + 12, bend.normal(top, height, quads[o + 12], quads[o + 13], quads[o + 14], bent));
		}

		private void put(int o, Vector3f v) {
			quads[o] = v.x;
			quads[o + 1] = v.y;
			quads[o + 2] = v.z;
		}

		private void corner(int o, float x, float y, float z, float ax, float ay, float az, float bx, float by, float bz, float s, float t) {
			quads[o] = x + ax * s + bx * t;
			quads[o + 1] = y + ay * s + by * t;
			quads[o + 2] = z + az * s + bz * t;
		}
	}
}
