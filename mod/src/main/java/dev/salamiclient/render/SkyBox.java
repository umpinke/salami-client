package dev.salamiclient.render;

import com.mojang.blaze3d.buffers.GpuBuffer;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.BufferBuilder;
import com.mojang.blaze3d.vertex.ByteBufferBuilder;
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
import com.mojang.blaze3d.vertex.MeshData;
//? if >=26.3 {
/*import com.mojang.renderpearl.api.pipeline.PrimitiveTopology;
*///?} else if >=26.2 {
/*import com.mojang.blaze3d.PrimitiveTopology;
*///?} else
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.util.ARGB;

/**
 * Würfel für einen Himmel aus einem Bild (Custom Sky). Dasselbe Format wie Minecrafts End-Himmel
 * (Position, Bildkoordinate, Farbe), damit {@code SkyRendererMixin} ihn mit Minecrafts eigenem
 * Zeichencode für den End-Himmel zeichnen kann – der ist in jeder Version anders, der Würfel nicht.
 *
 * <p>Das Bild enthält die sechs Seiten in drei Spalten und zwei Zeilen: oben Norden, Osten, Süden,
 * unten Westen, oben, unten (so schreibt es {@code branding/generate_skies.py}). Die Deckkraft
 * steckt in der Eckenfarbe; für das Überblenden zwischen Tag und Nacht gibt es deshalb je Stufe
 * einen eigenen (winzigen) Puffer.
 */
public final class SkyBox {
	/** Stufen der Deckkraft: fein genug, dass man beim Sonnenuntergang keine Sprünge sieht. */
	private static final int STEPS = 64;
	private static final float SIZE = 100.0F;
	/** Seitenlänge einer Würfelseite im Bild, für den halben Pixel Abstand zum Nachbarn (sonst Nähte). */
	private static final float FACE_PIXELS = 512.0F;

	/** Je Seite: Mitte, rechts, oben – von innen gesehen. */
	private static final float[][] FACES = {
		{0, 0, -1, 1, 0, 0, 0, 1, 0},
		{1, 0, 0, 0, 0, 1, 0, 1, 0},
		{0, 0, 1, -1, 0, 0, 0, 1, 0},
		{-1, 0, 0, 0, 0, -1, 0, 1, 0},
		{0, 1, 0, 1, 0, 0, 0, 0, 1},
		{0, -1, 0, 1, 0, 0, 0, 0, -1},
	};

	private static final GpuBuffer[] BUFFERS = new GpuBuffer[STEPS + 1];

	private SkyBox() {}

	/** Würfel mit dieser Deckkraft (0..1). Nur im Render-Thread. */
	public static GpuBuffer buffer(float alpha) {
		int step = Math.round(Math.max(0.0F, Math.min(1.0F, alpha)) * STEPS);
		GpuBuffer buffer = BUFFERS[step];
		if (buffer == null) {
			buffer = build(step / (float) STEPS);
			BUFFERS[step] = buffer;
		}
		return buffer;
	}

	private static GpuBuffer build(float alpha) {
		int color = ARGB.colorFromFloat(alpha, 1.0F, 1.0F, 1.0F);
		float inset = 0.5F / FACE_PIXELS;
		try (ByteBufferBuilder bytes = ByteBufferBuilder.exactlySized(24 * DefaultVertexFormat.POSITION_TEX_COLOR.getVertexSize())) {
			//? if >=26.2 {
			/*BufferBuilder builder = new BufferBuilder(bytes, PrimitiveTopology.QUADS, DefaultVertexFormat.POSITION_TEX_COLOR);
			*///?} else
			BufferBuilder builder = new BufferBuilder(bytes, VertexFormat.Mode.QUADS, DefaultVertexFormat.POSITION_TEX_COLOR);
			for (int i = 0; i < FACES.length; i++) {
				float[] f = FACES[i];
				float u0 = (i % 3 + inset) / 3.0F;
				float u1 = (i % 3 + 1 - inset) / 3.0F;
				float v0 = (i / 3 + inset) / 2.0F;
				float v1 = (i / 3 + 1 - inset) / 2.0F;
				// wie Minecrafts End-Himmel von innen gegen den Uhrzeigersinn: links oben, links unten, rechts unten, rechts oben
				corner(builder, f, -1, 1, u0, v0, color);
				corner(builder, f, -1, -1, u0, v1, color);
				corner(builder, f, 1, -1, u1, v1, color);
				corner(builder, f, 1, 1, u1, v0, color);
			}
			try (MeshData mesh = builder.buildOrThrow()) {
				return RenderSystem.getDevice().createBuffer(() -> "Salami sky box", GpuBuffer.USAGE_VERTEX | GpuBuffer.USAGE_COPY_DST, mesh.vertexBuffer());
			}
		}
	}

	private static void corner(BufferBuilder builder, float[] f, int right, int up, float u, float v, int color) {
		builder.addVertex(
			SIZE * (f[0] + right * f[3] + up * f[6]),
			SIZE * (f[1] + right * f[4] + up * f[7]),
			SIZE * (f[2] + right * f[5] + up * f[8]))
			.setUv(u, v)
			.setColor(color);
	}
}
