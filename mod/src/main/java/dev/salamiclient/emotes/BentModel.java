package dev.salamiclient.emotes;

//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}

/**
 * Jedes Spielermodell hat Gelenke ({@code PlayerModelMixin}) – auch die der Rüstung und des Capes, die Minecraft mit derselben
 * Haltung zeichnet. Sie gelten von einem {@code setupAnim} bis zum nächsten, wie die Haltung der Modellteile selbst.
 */
public interface BentModel {
	/** Geordnet wie {@link Joints.Part}. */
	Joints.Bend[] salami$bends();

	static Joints.Bend of(PlayerModel model, Joints.Part part) {
		return ((BentModel) model).salami$bends()[part.ordinal()];
	}

	static void straighten(PlayerModel model) {
		for (Joints.Bend bend : ((BentModel) model).salami$bends()) {
			bend.straighten();
		}
	}
}
