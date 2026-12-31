package dev.salamiclient.mixin;

import dev.salamiclient.emotes.BentModel;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.emotes.Joints;
import dev.salamiclient.render.BendCube;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Emotes: nach der normalen Animation Arme, Beine und Kopf in die Emote-Haltung drehen und die Gelenke biegen. Dafür bekommen
 * Arme, Beine und Rumpf samt ihrer zweiten Lage biegbare Würfel – bei jedem Spielermodell, also auch bei der Rüstung.
 */
@Mixin(PlayerModel.class)
public abstract class PlayerModelMixin implements BentModel {
	@Unique
	private Joints.Bend[] salami$bends;

	@Inject(method = "<init>", at = @At("RETURN"))
	private void salami$joints(ModelPart root, boolean slim, CallbackInfo ci) {
		salami$bends = Joints.straight(slim);
		PlayerModel model = (PlayerModel) (Object) this;
		salami$wrap(Joints.Part.BODY, model.body, model.jacket);
		salami$wrap(Joints.Part.RIGHT_ARM, model.rightArm, model.rightSleeve);
		salami$wrap(Joints.Part.LEFT_ARM, model.leftArm, model.leftSleeve);
		salami$wrap(Joints.Part.RIGHT_LEG, model.rightLeg, model.rightPants);
		salami$wrap(Joints.Part.LEFT_LEG, model.leftLeg, model.leftPants);
	}

	@Unique
	private void salami$wrap(Joints.Part joint, ModelPart part, ModelPart overlay) {
		BendCube.wrap(part, salami$bends[joint.ordinal()]);
		BendCube.wrap(overlay, salami$bends[joint.ordinal()]);
	}

	@Override
	public Joints.Bend[] salami$bends() {
		return salami$bends;
	}

	@Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;)V", at = @At("TAIL"))
	private void salami$emote(AvatarRenderState state, CallbackInfo ci) {
		Emotes.pose((PlayerModel) (Object) this, state);
	}
}
