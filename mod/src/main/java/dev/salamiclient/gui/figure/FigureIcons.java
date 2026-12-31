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

/**
 * Kleine Bilder für die Kacheln im Cosmetics-Menü: jedes Teil an deiner eigenen Figur, jedes Emote in seiner Haltung.
 * Gezeichnet wird ohne Grafikkarte auf einem eigenen Thread, einmal je Teil und Skin – ein neues Teil vom Server braucht
 * so kein eigenes Bild. Bis ein Bild fertig ist, liefern die Methoden {@code null}. Nur im Render-Thread aufrufen.
 */
public final class FigureIcons {
	/** Größe der Bilder in Pixeln. */
	public static final int W = 216;
	public static final int H = 204;
	/** So viel größer wird gezeichnet und danach verkleinert (Kantenglättung). */
	private static final int SAMPLES = 2;
	private static final float MARGIN = 4F;
	private static final float FRONT = (float) Math.toRadians(28);
	private static final float BACK = (float) Math.toRadians(180 - 24);
	private static final float PITCH = (float) Math.toRadians(12);
	/** Eine Büste endet hier (Pixel unter dem Hals). */
	private static final float BUST = 9F;

	/** Ein Modell und wo es an der Figur sitzt. */
	public record Placed(BoxModel model, Matrix4f at) {}

	private static final class Icon {
		Object source;
		Identifier skin;
		CompletableFuture<int[]> drawing;
		@Nullable Identifier texture;
	}

	private static final Map<String, Icon> ICONS = new HashMap<>();
	private static final Map<Identifier, SkinModel> SKINS = new HashMap<>();
	private static final ExecutorService PAINTER = Executors.newSingleThreadExecutor(runnable -> {
		Thread thread = new Thread(runnable, "Salami Menübilder");
		thread.setDaemon(true);
		thread.setPriority(Thread.MIN_PRIORITY);
		return thread;
	});

	private FigureIcons() {}

	// ------------------------------------------------------------------ Bilder

	public static @Nullable Identifier hat(Hat hat) {
		return icon("hat_" + hat.id(), hat, FRONT, skin -> {
			List<Placed> parts = skin.bust(BUST);
			parts.add(new Placed(hat.model(), hat.anchor() == Hat.Anchor.SHOULDER ? shoulder(hat) : new Matrix4f().scale(hat.scale())));
			return parts;
		});
	}

	public static @Nullable Identifier buddy(Hat buddy) {
		return icon("buddy_" + buddy.id(), buddy, FRONT, skin -> {
			List<Placed> parts = skin.bust(BUST);
			parts.add(new Placed(buddy.model(), shoulder(buddy)));
			return parts;
		});
	}

	public static @Nullable Identifier belt(Belt belt) {
		boolean behind = belt.slot() == Belt.Slot.BACK || belt.slot() == Belt.Slot.TAIL;
		return icon("belt_" + belt.id(), belt, behind ? BACK : FRONT, skin -> {
			List<Placed> parts = belt.slot() == Belt.Slot.NECK || belt.slot() == Belt.Slot.BACK ? skin.bust(belt.slot() == Belt.Slot.BACK ? 12F : BUST) : skin.whole();
			parts.add(new Placed(belt.model(), new Matrix4f().scale(belt.scale())));
			return parts;
		});
	}

	public static @Nullable Identifier wings(Wings wings) {
		return icon("wings_" + wings.id(), wings, BACK, skin -> {
			List<Placed> parts = skin.whole();
			parts.add(new Placed(wings.model(), new Matrix4f().scale(wings.scale())));
			return parts;
		});
	}

	public static @Nullable Identifier emote(Emote emote) {
		return icon("emote_" + emote.id(), emote, FRONT, skin -> EmotePictures.parts(emote, skin));
	}

	/** Die Figur, wie sie dasteht (Vorschau in der Auswahl des Designs). */
	public static @Nullable Identifier standing() {
		return icon("standing", FigureIcons.class, FRONT, SkinModel::whole);
	}

	public static void blit(GuiGraphics g, Identifier texture, int x, int y, int w, int h, int tint) {
		g.blit(GuiDraw.TEXTURED, texture, x, y, 0f, 0f, w, h, W, H, W, H, tint);
	}

	/** Vorderseite eines Capes: im 64x32-Layout bei (1,1), 10x16 Pixel – bei HD ({@code size} breit) entsprechend größer. */
	public static void cape(GuiGraphics g, Identifier texture, int size, int x, int y, int w, int h, int tint) {
		int k = Math.max(1, size / 64);
		g.blit(GuiDraw.TEXTURED, texture, x, y, k, k, w, h, 10 * k, 16 * k, 64 * k, 32 * k, tint);
	}

	private static Matrix4f shoulder(Hat hat) {
		return new Matrix4f().translate(HatLayer.SHOULDER_X, -HatLayer.SHOULDER_FLOAT, 0F).scale(hat.scale());
	}

	/** Bilder wegwerfen (Menü zu); sie sind schnell wieder gezeichnet. */
	public static void clear() {
		for (Icon icon : ICONS.values()) {
			if (icon.texture != null) {
				Textures.release(icon.texture);
			}
			icon.drawing.cancel(false);
		}
		ICONS.clear();
		SKINS.clear();
	}

	private interface Scene {
		List<Placed> parts(SkinModel skin);
	}

	private static @Nullable Identifier icon(String name, Object source, float yaw, Scene scene) {
		PlayerSkin look = MenuFigure.skin();
		Identifier body = look.body().texturePath();
		Icon icon = ICONS.get(name);
		if (icon == null || icon.source != source || !icon.skin.equals(body)) {
			Icon fresh = new Icon();
			fresh.source = source;
			fresh.skin = body;
			fresh.texture = icon == null ? null : icon.texture; // bis das neue Bild fertig ist
			List<Placed> parts = scene.parts(skinModel(body, look.model() == PlayerModelType.SLIM));
			fresh.drawing = CompletableFuture.supplyAsync(() -> draw(parts, yaw), PAINTER);
			ICONS.put(name, fresh);
			icon = fresh;
		}
		CompletableFuture<int[]> drawing = icon.drawing;
		if (drawing != null && drawing.isDone() && !drawing.isCancelled()) {
			icon.drawing = CompletableFuture.completedFuture(null);
			int[] pixels = null;
			try {
				pixels = drawing.join();
			} catch (RuntimeException e) {
				SalamiClient.LOG.warn("Bild für {} nicht gezeichnet: {}", name, e.toString());
			}
			if (pixels != null) {
				NativeImage image = new NativeImage(W, H, false);
				for (int y = 0; y < H; y++) {
					for (int x = 0; x < W; x++) {
						image.setPixel(x, y, pixels[y * W + x]);
					}
				}
				Identifier id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "figure/" + name);
				Textures.register(id, () -> "salami figure " + name, image, Textures.Filter.LINEAR_CLAMP);
				icon.texture = id;
			}
		}
		return icon.texture;
	}

	private static SkinModel skinModel(Identifier texture, boolean slim) {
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

	// ------------------------------------------------------------------ Zeichnen

	private static int[] draw(List<Placed> parts, float yaw) {
		// im Modell ist oben negativ und vorn bei -z – nach dem Drehen ist x rechts, y unten, z die Tiefe
		Matrix4f view = new Matrix4f().rotateX(PITCH).rotateY(yaw);
		Vector3f light = new Vector3f(-0.4F, -0.75F, -0.55F).normalize();
		Vector3f v = new Vector3f();
		int total = parts.stream().mapToInt(part -> part.model().colors().length).sum();
		float[] points = new float[total * 12];
		int[] colors = new int[total];
		float minX = Float.MAX_VALUE;
		float minY = Float.MAX_VALUE;
		float maxX = -Float.MAX_VALUE;
		float maxY = -Float.MAX_VALUE;
		int at = 0;
		for (Placed part : parts) {
			Matrix4f matrix = new Matrix4f(view).mul(part.at());
			float[] quads = part.model().quads();
			for (int i = 0; i < part.model().colors().length; i++, at++) {
				int o = i * BoxModel.QUAD;
				for (int corner = 0; corner < 4; corner++) {
					matrix.transformPosition(quads[o + corner * 3], quads[o + corner * 3 + 1], quads[o + corner * 3 + 2], v);
					points[at * 12 + corner * 3] = v.x;
					points[at * 12 + corner * 3 + 1] = v.y;
					points[at * 12 + corner * 3 + 2] = v.z;
					minX = Math.min(minX, v.x);
					maxX = Math.max(maxX, v.x);
					minY = Math.min(minY, v.y);
					maxY = Math.max(maxY, v.y);
				}
				matrix.transformDirection(quads[o + 12], quads[o + 13], quads[o + 14], v).normalize();
				colors[at] = shaded(part.model().colors()[i], 0.66F + 0.38F * Math.max(0F, v.dot(light)));
			}
		}
		int w = W * SAMPLES;
		int h = H * SAMPLES;
		float scale = Math.min((W - 2 * MARGIN) * SAMPLES / Math.max(1F, maxX - minX), (H - 2 * MARGIN) * SAMPLES / Math.max(1F, maxY - minY));
		float offsetX = w / 2F - (minX + maxX) / 2F * scale;
		float offsetY = h - MARGIN * SAMPLES - maxY * scale; // unten bündig
		float[] depth = new float[w * h];
		int[] pixels = new int[w * h];
		Arrays.fill(depth, Float.MAX_VALUE);
		float[] p = new float[12];
		for (int i = 0; i < total; i++) {
			for (int corner = 0; corner < 4; corner++) {
				p[corner * 3] = points[i * 12 + corner * 3] * scale + offsetX;
				p[corner * 3 + 1] = points[i * 12 + corner * 3 + 1] * scale + offsetY;
				p[corner * 3 + 2] = points[i * 12 + corner * 3 + 2];
			}
			triangle(depth, pixels, w, h, colors[i], p, 0, 3, 6);
			triangle(depth, pixels, w, h, colors[i], p, 0, 6, 9);
		}
		int[] out = new int[W * H];
		for (int y = 0; y < H; y++) {
			for (int x = 0; x < W; x++) {
				int r = 0;
				int g = 0;
				int b = 0;
				int covered = 0;
				for (int s = 0; s < SAMPLES * SAMPLES; s++) {
					int sample = pixels[(y * SAMPLES + s / SAMPLES) * w + x * SAMPLES + s % SAMPLES];
					if (sample != 0) {
						r += sample >> 16 & 0xFF;
						g += sample >> 8 & 0xFF;
						b += sample & 0xFF;
						covered++;
					}
				}
				// Durchsichtiges in der Farbe der Karte: beim weichen Verkleinern entsteht sonst ein dunkler Saum
				out[y * W + x] = covered == 0 ? 0x003B2724
					: 255 * covered / (SAMPLES * SAMPLES) << 24 | r / covered << 16 | g / covered << 8 | b / covered;
			}
		}
		return out;
	}

	private static int shaded(int argb, float factor) {
		int r = Math.min(255, Math.round((argb >> 16 & 0xFF) * factor));
		int g = Math.min(255, Math.round((argb >> 8 & 0xFF) * factor));
		int b = Math.min(255, Math.round((argb & 0xFF) * factor));
		return 0xFF000000 | r << 16 | g << 8 | b;
	}

	/** Füllt ein Dreieck aus den Ecken ab {@code a}, {@code b}, {@code c} in {@code p}; näher (kleineres z) gewinnt. */
	private static void triangle(float[] depth, int[] pixels, int w, int h, int color, float[] p, int a, int b, int c) {
		float area = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1]);
		if (Math.abs(area) < 1e-4F) {
			return;
		}
		int left = Math.max(0, (int) Math.floor(Math.min(p[a], Math.min(p[b], p[c]))));
		int right = Math.min(w - 1, (int) Math.ceil(Math.max(p[a], Math.max(p[b], p[c]))));
		int top = Math.max(0, (int) Math.floor(Math.min(p[a + 1], Math.min(p[b + 1], p[c + 1]))));
		int bottom = Math.min(h - 1, (int) Math.ceil(Math.max(p[a + 1], Math.max(p[b + 1], p[c + 1]))));
		for (int y = top; y <= bottom; y++) {
			for (int x = left; x <= right; x++) {
				float cx = x + 0.5F;
				float cy = y + 0.5F;
				float w0 = ((p[b] - cx) * (p[c + 1] - cy) - (p[c] - cx) * (p[b + 1] - cy)) / area;
				float w1 = ((p[c] - cx) * (p[a + 1] - cy) - (p[a] - cx) * (p[c + 1] - cy)) / area;
				float w2 = 1F - w0 - w1;
				if (w0 < 0F || w1 < 0F || w2 < 0F) {
					continue;
				}
				float z = w0 * p[a + 2] + w1 * p[b + 2] + w2 * p[c + 2];
				int index = y * w + x;
				if (z < depth[index]) {
					depth[index] = z;
					pixels[index] = color;
				}
			}
		}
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
