package dev.salamiclient.emotes;

import dev.salamiclient.gui.figure.FigureIcons;
import org.joml.Matrix4f;

import java.util.ArrayList;
import java.util.List;

/** Die Figur in der Haltung eines Emotes samt Requisiten oder Verwandlung, für die Bilder im Menü ({@link FigureIcons}). */
public final class EmotePictures {
	private EmotePictures() {}

	/** Haltung im Augenblick {@code t} (s). Nur im Render-Thread (die Haltungen teilen sich Zwischenspeicher). */
	public static List<FigureIcons.Placed> parts(Emote emote, FigureIcons.SkinModel skin, float t) {
		List<FigureIcons.Placed> parts = new ArrayList<>();
		Emote.Costume costume = emote.costume();
		if (costume != null) {
			if (costume.body() != null) {
				parts.add(new FigureIcons.Placed(costume.body(), new Matrix4f()));
			}
			for (Emote.Piece piece : costume.pieces()) {
				Matrix4f at = new Matrix4f().translate(piece.at()[0], piece.at()[1], piece.at()[2]);
				Emote.Track track = costume.track(piece.follow());
				if (track != null) {
					float[] rotation = new float[3];
					track.sample(t, rotation);
					at.rotateZYX(rotation[2], rotation[1], rotation[0]);
				}
				parts.add(new FigureIcons.Placed(piece.model(), at.rotateZYX(piece.rot()[2], piece.rot()[1], piece.rot()[0])));
			}
			return parts;
		}
		Joints.Bend[] bends = Joints.straight(skin.slim());
		EmotePoses.bend(bends, emote, t, 1F);
		for (Emote.Limb limb : Emote.Limb.values()) {
			Joints.Bend joint = limb.joint == null ? null : bends[limb.joint.ordinal()];
			parts.add(new FigureIcons.Placed(joint != null && joint.active() ? skin.bent(limb, joint) : skin.limb(limb),
				EmotePoses.limb(bends, emote, limb, false, t, 1F, 0F, 0F)));
		}
		for (Emote.Prop prop : emote.props()) {
			if (prop.visibleAt(t)) {
				parts.add(new FigureIcons.Placed(prop.model(), EmotePoses.limb(bends, emote, prop.on(), prop.other(), t, 1F, 0F, 0F)
					.translate(prop.at()[0], prop.at()[1], prop.at()[2])
					.rotateZYX(prop.rot()[2], prop.rot()[1], prop.rot()[0])
					.scale(prop.scale())));
			}
		}
		return parts;
	}
}
