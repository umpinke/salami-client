package dev.salamiclient.render;

import dev.salamiclient.gui.figure.MenuFigure;
import org.jetbrains.annotations.Nullable;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.cosmetics.BuddyFollowers;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.MiniMeModule;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.joml.Quaternionf;

/**
 * Buddys am Spielermodell (Cosmetics → Buddys), je Platz einer: hängt an der linken Hand, schwebt über der linken
 * Schulter oder steht auf dem Kopf. Den hinterherlaufenden Buddy zeichnet {@link BuddyFollowers} in
 * der Welt.
 *
 * <ul>
 * <li>Schulter: wie ein Schulter-Hut – hockt links ein Papagei, schwebt er rechts (gespiegelt), mit
 * zwei Papageien bleibt er weg.</li>
 * <li>Kopf: steht oben auf dem Kopf oder auf dem Hut, den der Spieler trägt.</li>
 * <li>Hand: baumelt unter der linken Hand; hängt dort schon ein Mini Me, unter der rechten.</li>
 * </ul>
 *
 * <p>An Hand und Kopf bleibt er aufrecht ({@link ModelAnchor#upright}): die Stelle wandert mit, er
 * selbst schlägt aber nicht jeden Armschwung und jedes Nicken mit.
 */
public final class BuddyLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
	/** So weit (0..1) kippt eine Figur auf dem Kopf beim Nicken mit; ganz mit kippt sie bis 90° weg. */
	static final float HEAD_TILT = 0.35f;

	public BuddyLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
		super(parent);
	}

	@Override
	public void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, float yRot, float xRot) {
		if (state.isInvisible || BoxRender.tooFar(state.distanceToCameraSq, BoxRender.FAR_SMALL)) {
			return;
		}
		if (state.id == MenuFigure.ID) {
			for (BuddyModule.Wish wish : MenuFigure.buddies()) {
				submit(poseStack, collector, light, state, MenuFigure.miniMe(), wish);
			}
			return;
		}
		Minecraft mc = Minecraft.getInstance();
		Entity entity = mc.level == null ? null : mc.level.getEntity(state.id);
		if (!(entity instanceof Player player)) {
			return;
		}
		for (BuddyModule.Wish wish : BuddyModule.allOf(player)) {
			if (wish.place() != BuddyModule.Place.FOLLOW) {
				submit(poseStack, collector, light, state, MiniMeModule.of(player), wish);
			}
		}
	}

	private void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, MiniMeModule.@Nullable Wish mini, BuddyModule.Wish wish) {
		Hat buddy = wish.buddy();
		PlayerModel parent = getParentModel();
		boolean mirror = false;
		poseStack.pushPose();
		switch (wish.place()) {
			case SHOULDER -> {
				boolean leftFree = state.parrotOnLeftShoulder == null;
				if (!leftFree && state.parrotOnRightShoulder != null) {
					poseStack.popPose();
					return;
				}
				mirror = !leftFree;
				// sanftes Schweben: etwa alle drei Sekunden auf und ab, langsam ein wenig pendeln
				float bob = (float) Math.sin(state.ageInTicks * 0.1f) * buddy.bob();
				ModelAnchor.to(poseStack, parent, parent.body);
				poseStack.translate((leftFree ? 1f : -1f) * HatLayer.SHOULDER_X / 16f, (-HatLayer.SHOULDER_FLOAT - bob) / 16f, 0f);
				float sway = (float) Math.sin(state.ageInTicks * 0.07f) * buddy.sway();
				if (sway != 0f) {
					poseStack.mulPose(new Quaternionf().rotationY(sway));
				}
			}
			case HEAD -> {
				// steht oben auf dem Kopf (oder dem höchsten Hut) und schaut mit ihm, kippt beim Nicken aber nur ein wenig mit
				ModelAnchor.upright(poseStack, parent, parent.head, 0f, HatLayer.headTop(state), 0f, parent.head, HEAD_TILT);
			}
			case HAND -> {
				// hängt unter dem Handende (10 Pixel unter der Schulter) – aufrecht, statt jeden Armschwung
				// mitzumachen – und baumelt leicht hin und her
				boolean left = mini == null || mini.place() != MiniMeModule.Place.HAND;
				ModelAnchor.upright(poseStack, parent, left ? parent.leftArm : parent.rightArm, left ? 1f : -1f, 10.3f, 0f, parent.body, 0f);
				poseStack.mulPose(new Quaternionf().rotationZ((float) Math.sin(state.ageInTicks * 0.1f) * 0.12f));
				// der Nullpunkt des Buddys ist unten: um seine Höhe nach unten, dann hängt er an seinem Scheitel
				poseStack.translate(0f, -buddy.model().top() * buddy.scale() / 16f, 0f);
			}
			// nur an der Figur im Menü: steht neben ihr auf dem Boden (in der Welt zeichnet ihn BuddyFollowers)
			case FOLLOW -> poseStack.translate(13f / 16f, 24f / 16f, -3f / 16f);
		}
		// die Flächen stehen in Spieler-Pixeln
		float scale = buddy.scale() / 16f;
		poseStack.scale(scale, scale, scale);
		BoxRender.submit(collector, poseStack, BoxRender.detail(buddy.model(), state.distanceToCameraSq), mirror, buddy.glow() ? BoxRender.FULL_BRIGHT : light);
		poseStack.popPose();
	}
}
