package dev.salamiclient.gui.figure;

import dev.salamiclient.cosmetics.BoxModel;
import org.joml.Matrix4f;
import org.joml.Vector3f;

import java.util.Arrays;
import java.util.List;

/** Zeichnet Würfelmodelle ohne Grafikkarte in ein Bild – für {@link FigureIcons} auf dessen Hintergrund-Thread. */
final class FigurePainter {
	/** So viel größer wird gezeichnet und danach verkleinert (Kantenglättung). */
	private static final int SAMPLES = 2;
	private static final float MARGIN = 3F;
	/** Helligkeit vorher → nachher: Auf den dunklen Karten verschwindet eine schwarze Jacke sonst; ab mittlerer Helligkeit bleibt fast alles. */
	private static final int[] FROM = {0, 10, 26, 42, 80, 130, 200, 255};
	private static final int[] TO = {4, 16, 70, 90, 110, 144, 204, 255};

	private FigurePainter() {}

	/** im Modell ist oben negativ und vorn bei -z – nach dem Drehen ist x rechts, y unten, z die Tiefe */
	static Matrix4f view(float yaw, float pitch) {
		return new Matrix4f().rotateX(pitch).rotateY(yaw);
	}

	/** Kleinstes und größtes x und y nach dem Drehen: {x0, y0, x1, y1}. */
	static float[] bounds(List<FigureIcons.Placed> parts, Matrix4f view) {
		float[] box = {Float.MAX_VALUE, Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE};
		Vector3f v = new Vector3f();
		for (FigureIcons.Placed part : parts) {
			Matrix4f matrix = new Matrix4f(view).mul(part.at());
			float[] quads = part.model().quads();
			for (int i = 0; i < part.model().colors().length; i++) {
				for (int o = i * BoxModel.QUAD; o < i * BoxModel.QUAD + 12; o += 3) {
					matrix.transformPosition(quads[o], quads[o + 1], quads[o + 2], v);
					box[0] = Math.min(box[0], v.x);
					box[1] = Math.min(box[1], v.y);
					box[2] = Math.max(box[2], v.x);
					box[3] = Math.max(box[3], v.y);
				}
			}
		}
		return box[0] > box[2] ? new float[] {-1, -1, 1, 1} : box;
	}

	/** Alles ganz im Bild, unten bündig oder ({@code middle}) in der Mitte. */
	static int[] whole(List<FigureIcons.Placed> parts, int w, int h, float yaw, float pitch, boolean bright, boolean middle) {
		Matrix4f view = view(yaw, pitch);
		float[] box = bounds(parts, view);
		float scale = Math.min((w - 2 * MARGIN) / Math.max(1F, box[2] - box[0]), (h - 2 * MARGIN) / Math.max(1F, box[3] - box[1]));
		float y = middle ? h / 2F - (box[1] + box[3]) / 2F * scale : h - MARGIN - box[3] * scale;
		return paint(parts, view, w, h, scale, w / 2F - (box[0] + box[2]) / 2F * scale, y, bright);
	}

	/** Nur ein Stück der Figur, von {@code top} bis {@code bottom} im Modell, seitlich so, dass {@code item} hineinpasst. */
	static int[] section(List<FigureIcons.Placed> parts, FigureIcons.Placed item, int w, int h, float yaw, float pitch, float top, float bottom) {
		Matrix4f view = view(yaw, pitch);
		float[] box = bounds(List.of(item), view);
		float left = Math.min(box[0], -8.5F);
		float right = Math.max(box[2], 8.5F);
		float scale = Math.min(h / (bottom - top), (w - 2 * MARGIN) / (right - left));
		return paint(parts, view, w, h, scale, w / 2F - (left + right) / 2F * scale, h - bottom * scale, true);
	}

	/** Zeichnet mit {@code scale} Bildpunkten je Modell-Pixel; der Nullpunkt des Modells liegt bei (ox, oy). */
	static int[] paint(List<FigureIcons.Placed> parts, Matrix4f view, int width, int height, float scale, float ox, float oy, boolean bright) {
		Vector3f light = new Vector3f(-0.4F, -0.75F, -0.55F).normalize();
		Vector3f v = new Vector3f();
		int w = width * SAMPLES;
		int h = height * SAMPLES;
		float[] depth = new float[w * h];
		int[] pixels = new int[w * h];
		Arrays.fill(depth, Float.MAX_VALUE);
		float[] p = new float[12];
		for (FigureIcons.Placed part : parts) {
			Matrix4f matrix = new Matrix4f(view).mul(part.at());
			float[] quads = part.model().quads();
			int[] colors = part.model().colors();
			for (int i = 0; i < colors.length; i++) {
				int o = i * BoxModel.QUAD;
				for (int corner = 0; corner < 12; corner += 3) {
					matrix.transformPosition(quads[o + corner], quads[o + corner + 1], quads[o + corner + 2], v);
					p[corner] = (v.x * scale + ox) * SAMPLES;
					p[corner + 1] = (v.y * scale + oy) * SAMPLES;
					p[corner + 2] = v.z;
				}
				matrix.transformDirection(quads[o + 12], quads[o + 13], quads[o + 14], v).normalize();
				int color = shaded(colors[i], 0.66F + 0.38F * Math.max(0F, v.dot(light)));
				triangle(depth, pixels, w, h, color, p, 0, 3, 6);
				triangle(depth, pixels, w, h, color, p, 0, 6, 9);
			}
		}
		int[] out = new int[width * height];
		for (int y = 0; y < height; y++) {
			for (int x = 0; x < width; x++) {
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
				int color = covered == 0 ? 0x003B2724 : r / covered << 16 | g / covered << 8 | b / covered;
				out[y * width + x] = covered == 0 ? color : 255 * covered / (SAMPLES * SAMPLES) << 24 | (bright ? brighter(color) : color);
			}
		}
		return out;
	}

	/** Graues wird in den Tiefen heller (eine Spur warm), Buntes im selben Farbton, damit dunkles Rot nicht ausbleicht. */
	static int brighter(int rgb) {
		int r = rgb >> 16 & 0xFF;
		int g = rgb >> 8 & 0xFF;
		int b = rgb & 0xFF;
		float light = r * 0.299F + g * 0.587F + b * 0.114F;
		int i = 1;
		while (i < FROM.length - 1 && light > FROM[i]) {
			i++;
		}
		float more = TO[i - 1] + (light - FROM[i - 1]) / (FROM[i] - FROM[i - 1]) * (TO[i] - TO[i - 1]) - light;
		int max = Math.max(r, Math.max(g, b));
		float colorful = max > 40 ? (max - Math.min(r, Math.min(g, b))) / (float) max : 0F;
		float grow = more / Math.max(light, 1F) * colorful * 0.6F;
		float grey = more * (1F - colorful);
		return channel(r + grey * 1.05F + r * grow) << 16 | channel(g + grey + g * grow) << 8 | channel(b + grey * 0.95F + b * grow);
	}

	private static int channel(float value) {
		return Math.max(0, Math.min(255, Math.round(value)));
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
}
