package dev.salamiclient.emotes;

import com.mojang.blaze3d.vertex.PoseStack;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.model.geom.ModelPart;
import org.joml.Matrix4f;
import org.joml.Quaternionf;

/**
 * Setzt die Haltung eines Emotes aufs Spielermodell: dreht Arme, Beine und Kopf nach der normalen
 * Animation von Minecraft. {@code weight} (0..1) blendet weich zwischen normaler Haltung und Emote
 * über, damit Anfang und Ende nicht springen.
 *
 * <p>Richtungen im Modell: x-Drehung negativ = Arm nach vorn/oben; z-Drehung positiv hebt den
 * hängenden rechten Arm seitlich nach außen, negativ den linken (bei erhobenem Arm andersherum);
 * y-Drehung negativ dreht den nach vorn gestreckten rechten Arm zur Mitte, positiv den linken.
 */
final class EmotePoses {
	private EmotePoses() {}

	/** {@code t} = Sekunden seit Beginn. Nur im Render-Thread (gemeinsame Zwischenspeicher). */
	static void apply(PlayerModel model, Emote emote, float t, float weight) {
		// Blickrichtung vor allen Änderungen merken: Spuren mit Bezug „Kopf“ hängen daran
		float headX = model.head.xRot;
		float headY = model.head.yRot;
		for (Emote.Track track : emote.tracks()) {
			ModelPart part = switch (track.part()) {
				case HEAD -> model.head;
				case RIGHT_ARM -> model.rightArm;
				case LEFT_ARM -> model.leftArm;
				case RIGHT_LEG -> model.rightLeg;
				case LEFT_LEG -> model.leftLeg;
			};
			track.sample(t, ROTATION);
			float x = ROTATION[0];
			float y = ROTATION[1];
			float z = ROTATION[2];
			switch (track.base()) {
				case CURRENT -> {
					x += part.xRot;
					y += part.yRot;
					z += part.zRot;
				}
				case HEAD -> {
					x += headX;
					y += headY;
				}
				case NONE -> {
				}
			}
			part.xRot = blend(part.xRot, x, weight);
			part.yRot = blend(part.yRot, y, weight);
			part.zRot = blend(part.zRot, z, weight);
		}
	}

	private static final float TURN = (float) (2 * Math.PI);

	/** Winkel (Radiant) überblenden, auf dem kürzesten Weg: nach einer ganzen Umdrehung dreht sich nichts zurück. */
	static float blend(float from, float to, float weight) {
		if (weight >= 1f) {
			return to;
		}
		float way = to - from;
		return from + (way - Math.round(way / TURN) * TURN) * weight;
	}

	/** Bewegung der ganzen Figur nach {@code out}: Platz (Pixel) und Drehung (Radiant) um ({@code 0, pivot, 0}), überblendet. */
	private static void sampleBody(Emote.Body body, float t, float weight, float[] out) {
		body.sample(t, out);
		for (int i = 0; i < 3; i++) {
			out[i] *= weight;
			out[i + 3] = blend(0f, out[i + 3], weight);
		}
	}

	/** Bewegt alles danach Gezeichnete mit der ganzen Figur; {@code unit} = Länge eines Pixels in {@code poseStack}. */
	static void applyBody(PoseStack poseStack, Emote.Body body, float t, float weight, float unit) {
		sampleBody(body, t, weight, BODY);
		poseStack.translate(BODY[0] * unit, (BODY[1] + body.pivot()) * unit, BODY[2] * unit);
		poseStack.mulPose(new Quaternionf().rotationZYX(BODY[5], BODY[4], BODY[3]));
		poseStack.translate(0f, -body.pivot() * unit, 0f);
	}

	/**
	 * Lage eines Körperteils im Raum des Spielermodells (Pixel) während des Emotes – ohne das Modell
	 * selbst, das nur beim Zeichnen seine Haltung hat. {@code headX}, {@code headY}: Blickrichtung (Radiant).
	 */
	static Matrix4f limb(Emote emote, Emote.Limb limb, float t, float weight, float headX, float headY) {
		Matrix4f matrix = new Matrix4f();
		Emote.Body body = emote.body();
		if (body != null) {
			sampleBody(body, t, weight, BODY);
			matrix.translate(BODY[0], BODY[1] + body.pivot(), BODY[2]).rotateZYX(BODY[5], BODY[4], BODY[3]).translate(0f, -body.pivot(), 0f);
		}
		// Gelenke des Spielermodells von Minecraft
		switch (limb) {
			case RIGHT_ARM -> matrix.translate(-5f, 2f, 0f);
			case LEFT_ARM -> matrix.translate(5f, 2f, 0f);
			case RIGHT_LEG -> matrix.translate(-1.9f, 12f, 0f);
			case LEFT_LEG -> matrix.translate(1.9f, 12f, 0f);
			case HEAD, BODY -> {
			}
		}
		if (limb == Emote.Limb.BODY) {
			return matrix;
		}
		float x = limb == Emote.Limb.HEAD ? headX : 0f;
		float y = limb == Emote.Limb.HEAD ? headY : 0f;
		float z = 0f;
		for (Emote.Track track : emote.tracks()) {
			if (!track.part().name().equals(limb.name())) {
				continue;
			}
			track.sample(t, ROTATION);
			boolean looks = track.base() == Emote.Base.HEAD || (track.base() == Emote.Base.CURRENT && limb == Emote.Limb.HEAD);
			x = blend(x, ROTATION[0] + (looks ? headX : 0f), weight);
			y = blend(y, ROTATION[1] + (looks ? headY : 0f), weight);
			z = blend(z, ROTATION[2], weight);
		}
		return matrix.rotateZYX(z, y, x);
	}

	private static final float[] BODY = new float[6];

	private static final float[] ROTATION = new float[3];
}
