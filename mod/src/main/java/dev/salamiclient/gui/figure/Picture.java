package dev.salamiclient.gui.figure;

import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;

/**
 * Ein fertiges Bild und der Ausschnitt davon, der zu zeigen ist (Bildpunkte). {@code filled}: Der Ausschnitt darf unten
 * abgeschnitten werden und füllt seinen Platz bis zum Rand.
 */
public record Picture(Identifier texture, int w, int h, int x0, int y0, int x1, int y1, boolean filled) {
	/** Ganz im Rechteck, so groß es geht: waagerecht mittig, unten bündig oder ({@code middle}) in der Mitte. */
	public void contain(GuiGraphics g, float x, float y, float w, float h, boolean middle, int tint) {
		if (filled) {
			cover(g, x, y, w, h, tint);
			return;
		}
		float scale = Math.min(w / (x1 - x0), h / (y1 - y0));
		float shownW = (x1 - x0) * scale;
		float shownH = (y1 - y0) * scale;
		blit(g, x + (w - shownW) / 2F, middle ? y + (h - shownH) / 2F : y + h - shownH, shownW, shownH, x0, y0, x1 - x0, y1 - y0, tint);
	}

	/** Füllt das Rechteck, oben bündig; was seitlich oder unten übersteht, fehlt. */
	public void cover(GuiGraphics g, float x, float y, float w, float h, int tint) {
		float scale = Math.max(w / (x1 - x0), h / (y1 - y0));
		int cutW = Math.max(1, Math.min(x1 - x0, Math.round(w / scale)));
		int cutH = Math.max(1, Math.min(y1 - y0, Math.round(h / scale)));
		blit(g, x, y, w, h, x0 + (x1 - x0 - cutW) / 2, y0, cutW, cutH, tint);
	}

	/** Das ganze Bild ohne Ausschnitt. */
	public void whole(GuiGraphics g, float x, float y, float w, float h, int tint) {
		blit(g, x, y, w, h, 0, 0, this.w, this.h, tint);
	}

	private void blit(GuiGraphics g, float x, float y, float w, float h, int u, int v, int cutW, int cutH, int tint) {
		blit(g, texture, x, y, w, h, u, v, cutW, cutH, this.w, this.h, tint);
	}

	/** Bildausschnitt an beliebiger Stelle, auch zwischen den ganzen GUI-Pixeln. */
	public static void blit(GuiGraphics g, Identifier texture, float x, float y, float w, float h, int u, int v, int cutW, int cutH, int texW,
			int texH, int tint) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(w / cutW, h / cutH);
		g.blit(GuiDraw.TEXTURED, texture, 0, 0, u, v, cutW, cutH, cutW, cutH, texW, texH, tint);
		g.pose().popMatrix();
	}
}
