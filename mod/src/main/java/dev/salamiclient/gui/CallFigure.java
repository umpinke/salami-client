package dev.salamiclient.gui;

import dev.salamiclient.friends.Calls;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.render.GuiDraw;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.util.UUID;

/**
 * Die Figur des Freundes im Anruf („Kamera“): aus seinem Skin als flache Gliederpuppe gezeichnet und
 * nach der übertragenen Haltung bewegt – Kopf drehen und nicken (Seiten- und Deckfläche des Kopfes
 * schieben sich ins Bild), Körper wegdrehen, Schlag, Schleichen, Laufen. Bewusst nur mit
 * {@code blit} und der 2D-Matrix: das gibt es in allen Minecraft-Versionen unverändert.
 *
 * <p>Ohne Kamera zeigt {@link #head} nur das Kopf-Profilbild. Alle Winkel werden hier noch einmal
 * begrenzt.
 */
public final class CallFigure {
	private static final Identifier STEVE = Identifier.withDefaultNamespace("textures/entity/player/wide/steve.png");
	/** Höhe der Figur in Skin-Pixeln (Kopf 8, Körper 12, Beine 12) plus Rand für die Hutschicht. */
	private static final float HEIGHT = 34f;
	private static final float WIDTH = 18f;

	private CallFigure() {}

	private record Look(Identifier texture, boolean slim) {}

	private static Look look(@Nullable UUID player) {
		MiniMeSkins.Skin skin = player != null ? MiniMeSkins.byUuid(player) : null;
		return skin != null ? new Look(skin.texture(), skin.slim()) : new Look(STEVE, false);
	}

	/** Kopf von vorn (mit Hutschicht) als Quadrat mit Kantenlänge {@code size}. */
	public static void head(GuiGraphics g, @Nullable UUID player, int x, int y, int size) {
		Look look = look(player);
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(size / 8f, size / 8f);
		part(g, look.texture(), 8, 8, 8, 8);
		part(g, look.texture(), 40, 8, 8, 8);
		g.pose().popMatrix();
	}

	/** Ganze Figur, eingepasst in das Rechteck (unten bündig, waagrecht mittig). */
	public static void figure(GuiGraphics g, @Nullable UUID player, int x, int y, int w, int h, Calls.FigureView view) {
		Look look = look(player);
		Identifier tex = look.texture();
		float scale = Math.min(w / WIDTH, h / HEIGHT);
		float yaw = clamp(view.yaw(), -80, 80);
		float pitch = clamp(view.pitch(), -70, 70);
		float turn = (float) Math.toRadians(clamp(view.turn(), -50, 50));
		float swing = (float) Math.sin(clamp(view.swing(), 0, 1) * Math.PI);
		float walk = clamp(view.walk(), 0, 1);
		float stride = (float) Math.sin(System.currentTimeMillis() % 100_000L / 1000.0 * 9.0) * walk * 0.9f;
		float drop = view.sneak() ? 2f : 0f;
		int arm = look.slim() ? 3 : 4;

		g.pose().pushMatrix();
		g.pose().translate(x + w / 2f, y + h - HEIGHT * scale + scale);
		g.pose().scale(scale, scale);
		// ab hier: Skin-Pixel, (0, 0) = Mitte der Kopf-Oberkante, y nach unten

		// Beine (hinter dem Körper): rechtes Bein der Figur steht für den Betrachter links
		float legTop = 20 + drop;
		float legScale = (12 - drop) / 12f;
		limb(g, tex, -2, legTop, 4, 4, 20, 4, 36, stride, legScale);
		limb(g, tex, 2, legTop, 4, 20, 52, 4, 52, -stride, legScale);

		// Körper und Arme drehen sich gemeinsam von der Kamera weg (schmaler)
		g.pose().pushMatrix();
		g.pose().translate(0, 8 + drop);
		g.pose().scale(Math.max(0.6f, (float) Math.cos(turn)), 1f);
		g.pose().pushMatrix();
		g.pose().translate(-4, 0);
		part(g, tex, 20, 20, 8, 12);
		part(g, tex, 20, 36, 8, 12);
		g.pose().popMatrix();
		// rechter Arm = Schlagarm: hebt sich nach vorn (wird kürzer) und schwenkt zur Mitte
		arm(g, tex, -4 - arm / 2f, arm, 44, 20, 44, 36, -stride * 0.6f - swing * 0.7f, 1f - swing * 0.4f);
		arm(g, tex, 4 + arm / 2f, arm, 36, 52, 52, 52, stride * 0.6f, 1f);
		g.pose().popMatrix();

		headTurned(g, tex, drop + (view.sneak() ? 1f : 0f), yaw, pitch);
		g.pose().popMatrix();
	}

	/** Arm oder Bein: hängt an seiner Oberkante ({@code cx} = Mitte), {@code swingAngle} in Bogenmaß. */
	private static void limb(GuiGraphics g, Identifier tex, float cx, float top, int width, int u, int v, int overlayU, int overlayV,
			float swingAngle, float length) {
		g.pose().pushMatrix();
		g.pose().translate(cx, top);
		g.pose().rotate(swingAngle * 0.25f);
		// nach vorn oder hinten geschwungen wirkt das Glied von vorn gesehen kürzer
		g.pose().scale(1f, length * (float) Math.max(0.55, Math.cos(swingAngle)));
		g.pose().translate(-width / 2f, 0);
		part(g, tex, u, v, width, 12);
		part(g, tex, overlayU, overlayV, width, 12);
		g.pose().popMatrix();
	}

	private static void arm(GuiGraphics g, Identifier tex, float cx, int width, int u, int v, int overlayU, int overlayV, float angle, float length) {
		g.pose().pushMatrix();
		g.pose().translate(cx, 1);
		g.pose().rotate(angle);
		g.pose().scale(1f, length);
		g.pose().translate(-width / 2f, -1);
		part(g, tex, u, v, width, 12);
		part(g, tex, overlayU, overlayV, width, 12);
		g.pose().popMatrix();
	}

	/**
	 * Kopf mit Drehung: bei {@code yaw} schiebt sich eine Seitenfläche neben das Gesicht, bei {@code pitch}
	 * die Deck- oder Unterseite darüber bzw. darunter – zusammen so breit und hoch wie der gedrehte Würfel.
	 */
	private static void headTurned(GuiGraphics g, Identifier tex, float top, float yaw, float pitch) {
		float cy = (float) Math.cos(Math.toRadians(Math.abs(yaw)));
		float sy = (float) Math.sin(Math.toRadians(Math.abs(yaw)));
		float cp = (float) Math.cos(Math.toRadians(Math.abs(pitch)));
		float sp = (float) Math.sin(Math.toRadians(Math.abs(pitch)));
		for (int layer = 0; layer < 2; layer++) {
			int du = layer * 32;
			float grow = layer == 0 ? 1f : 1.125f;
			g.pose().pushMatrix();
			g.pose().translate(0, top + 4);
			g.pose().scale(grow, grow);
			float width = 8 * (cy + sy);
			float height = 8 * (cp + sp);
			float left = -width / 2f;
			float faceTop = -height / 2f + (pitch > 0 ? 8 * sp : 0);
			// positives yaw: die Figur dreht den Kopf nach rechts (für den Betrachter nach links)
			float faceLeft = yaw >= 0 ? left : left + 8 * sy;
			strip(g, tex, faceLeft, faceTop, cy, cp, 8 + du, 8);
			if (sy > 0.02f) {
				if (yaw >= 0) {
					strip(g, tex, left + 8 * cy, faceTop, sy, cp, 16 + du, 8);
				} else {
					strip(g, tex, left, faceTop, sy, cp, du, 8);
				}
			}
			if (sp > 0.02f) {
				if (pitch > 0) {
					strip(g, tex, faceLeft, -height / 2f, cy, sp, 8 + du, 0);
				} else {
					strip(g, tex, faceLeft, faceTop + 8 * cp, cy, sp, 16 + du, 0);
				}
			}
			g.pose().popMatrix();
		}
	}

	/** Eine 8 × 8 große Kopffläche, auf {@code sx} × {@code sy} gestaucht. */
	private static void strip(GuiGraphics g, Identifier tex, float x, float y, float sx, float sy, int u, int v) {
		if (sx <= 0.01f || sy <= 0.01f) {
			return;
		}
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(sx, sy);
		part(g, tex, u, v, 8, 8);
		g.pose().popMatrix();
	}

	/** Ausschnitt des 64 × 64-Skins in Originalgröße bei (0, 0) der aktuellen Matrix. */
	private static void part(GuiGraphics g, Identifier tex, int u, int v, int w, int h) {
		g.blit(GuiDraw.TEXTURED, tex, 0, 0, (float) u, (float) v, w, h, w, h, 64, 64);
	}

	private static float clamp(float value, float min, float max) {
		return Float.isNaN(value) ? 0f : Math.max(min, Math.min(max, value));
	}
}
