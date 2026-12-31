package dev.salamiclient.emotes;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.render.SkinLayersBend;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.model.geom.ModelPart;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;
import org.joml.Quaternionf;

/**
 * Setzt die Haltung eines Emotes aufs Spielermodell: dreht Arme, Beine und Kopf nach der normalen
 * Animation von Minecraft. {@code weight} (0..1) blendet weich zwischen normaler Haltung und Emote
 * über, damit Anfang und Ende nicht springen. Gebogene Gelenke rechnet {@link Joints}.
 *
 * <p>Richtungen im Modell: x-Drehung negativ = Arm nach vorn/oben; z-Drehung positiv hebt den
 * hängenden rechten Arm seitlich nach außen, negativ den linken (bei erhobenem Arm andersherum);
 * y-Drehung negativ dreht den nach vorn gestreckten rechten Arm zur Mitte, positiv den linken.
 */
final class EmotePoses {
	private EmotePoses() {}

	/** {@code t} = Sekunden seit Beginn. Nur im Render-Thread (gemeinsame Zwischenspeicher). */
	static void apply(PlayerModel model, Emote emote, float t, float weight) {
		turn(model, emote, t, weight);
		Joints.Bend[] bends = ((BentModel) model).salami$bends();
		bend(bends, emote, t, weight);
		settle(model, bends);
		if (SkinLayersBend.broken()) {
			ModelPart[] overlays = {model.jacket, model.rightSleeve, model.leftSleeve, model.rightPants, model.leftPants};
			for (int i = 0; i < overlays.length; i++) {
				// Minecraft stellt es vor jeder Haltung neu ein
				overlays[i].visible &= !bends[i].active();
			}
		}
	}

	private static void turn(PlayerModel model, Emote emote, float t, float weight) {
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

	/** Stellt die Gelenke, wie das Emote sie zur Zeit {@code t} hat. */
	static void bend(Joints.Bend[] bends, Emote emote, float t, float weight) {
		for (Joints.Bend bend : bends) {
			bend.straighten();
		}
		for (Emote.Track track : emote.tracks()) {
			if (track.bends() && track.part().joint != null) {
				track.sample(t, VALUES);
				bends[track.part().joint.ordinal()].limb(VALUES[3] * weight, VALUES[4] * weight);
			}
		}
		if (emote.waist() != null) {
			emote.waist().sample(t, ROTATION);
			bends[Joints.Part.BODY.ordinal()].waist(ROTATION[0] * weight, ROTATION[1] * weight, ROTATION[2] * weight);
		}
	}

	/** Bringt die Modellteile an den Platz ihrer Haupthälfte: Unterarm, Unterschenkel, Brust. */
	private static void settle(PlayerModel model, Joints.Bend[] bends) {
		Joints.Bend torso = bends[Joints.Part.BODY.ordinal()];
		if (torso.active()) {
			// der Rumpf kann schon geneigt sein (Schleichen, Schlag): die Taille sitzt in ihm, die Hüfte bleibt, wo sie ist
			Matrix4f body = pose(model.body);
			torso.chest.set(body).mul(torso.main).mul(body.invertAffine(new Matrix4f()));
			place(model.body, torso.chest.mul(body, body));
			place(model.head, torso.chest.mul(pose(model.head), new Matrix4f()));
		}
		settle(model.rightArm, bends[Joints.Part.RIGHT_ARM.ordinal()], torso, 0.03f);
		settle(model.leftArm, bends[Joints.Part.LEFT_ARM.ordinal()], torso, 0.05f);
		settle(model.rightLeg, bends[Joints.Part.RIGHT_LEG.ordinal()], null, -0.03f);
		settle(model.leftLeg, bends[Joints.Part.LEFT_LEG.ordinal()], null, -0.05f);
	}

	/**
	 * {@code nudge}: winziger Versatz (Pixel) nach hinten, für jedes Glied ein anderer. Seitlich gebeugte Glieder lägen sonst mit Vorder- und
	 * Rückseite genau in der Fläche des Rumpfs oder des anderen Beins, und wo sie ineinander stecken, flimmert es.
	 */
	private static void settle(ModelPart part, Joints.Bend bend, Joints.@Nullable Bend torso, float nudge) {
		boolean carried = torso != null && torso.active();
		if (!carried && !bend.active()) {
			return;
		}
		Matrix4f pose = pose(part).translate(0f, 0f, nudge).mul(bend.main);
		place(part, carried ? torso.chest.mul(pose, pose) : pose);
	}

	private static Matrix4f pose(ModelPart part) {
		return new Matrix4f().translation(part.x, part.y, part.z).rotateZYX(part.zRot, part.yRot, part.xRot);
	}

	private static void place(ModelPart part, Matrix4f pose) {
		part.setPos(pose.m30(), pose.m31(), pose.m32());
		Joints.angles(pose, ROTATION);
		part.setRotation(ROTATION[0], ROTATION[1], ROTATION[2]);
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

	/** Gelenke für {@link #limb} zur Zeit {@code t}, ohne ein Modell. Gilt bis zum nächsten Aufruf. */
	static Joints.Bend[] joints(Emote emote, float t, float weight) {
		bend(JOINTS, emote, t, weight);
		return JOINTS;
	}

	/**
	 * Lage eines Körperteils (seiner Haupthälfte, mit {@code other} der anderen) im Raum des Spielermodells (Pixel) während des
	 * Emotes – ohne das Modell selbst, das nur beim Zeichnen seine Haltung hat. {@code bends}: Gelenke zur selben Zeit
	 * ({@link #bend}). {@code headX}, {@code headY}: Blickrichtung (Radiant).
	 */
	static Matrix4f limb(Joints.Bend[] bends, Emote emote, Emote.Limb limb, boolean other, float t, float weight, float headX, float headY) {
		Matrix4f matrix = new Matrix4f();
		Emote.Body body = emote.body();
		if (body != null) {
			sampleBody(body, t, weight, BODY);
			matrix.translate(BODY[0], BODY[1] + body.pivot(), BODY[2]).rotateZYX(BODY[5], BODY[4], BODY[3]).translate(0f, -body.pivot(), 0f);
		}
		Joints.Bend torso = bends[Joints.Part.BODY.ordinal()];
		if (torso.active() && limb != Emote.Limb.RIGHT_LEG && limb != Emote.Limb.LEFT_LEG) {
			matrix.mul(torso.main);
		}
		Joints.Bend joint = limb.joint == null ? null : bends[limb.joint.ordinal()];
		if (limb.joint != null) {
			// Ansatz am Spielermodell von Minecraft
			matrix.translate(limb.joint.x, limb.joint.y, 0f);
		}
		if (limb != Emote.Limb.BODY) {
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
			matrix.rotateZYX(z, y, x);
			if (joint != null && joint.active()) {
				matrix.mul(joint.main);
			}
		}
		return other && joint != null && joint.active() ? matrix.mul(joint.other) : matrix;
	}

	private static final Joints.Bend[] JOINTS = Joints.straight(false);

	private static final float[] VALUES = new float[Emote.TRACK_VALUES];

	private static final float[] BODY = new float[6];

	private static final float[] ROTATION = new float[3];
}
