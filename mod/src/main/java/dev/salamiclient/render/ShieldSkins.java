package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.capes.ShieldTextures;
import dev.salamiclient.cosmetics.ShieldCatalog.Shield;
import dev.salamiclient.modules.visual.ShieldsModule;
import net.minecraft.client.Minecraft;
//? if >=1.21.11 {
import net.minecraft.client.model.object.equipment.ShieldModel;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
//?} else {
/*import net.minecraft.client.model.ShieldModel;
import net.minecraft.client.renderer.RenderType;
*///?}
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.core.component.DataComponentMap;
import net.minecraft.core.component.DataComponentType;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.ItemOwner;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.jetbrains.annotations.Nullable;

import java.util.Set;

/**
 * Zeichnet Salami-Schilde ({@link ShieldsModule}) statt des normalen Schildes. Minecraft weiß beim Zeichnen nicht
 * mehr, wem ein Schild gehört. Deshalb merkt sich {@code ItemModelResolverMixin}, für wen gerade ein Schild
 * vorbereitet wird, und {@code ShieldSpecialRendererMixin} hängt das Cosmetic an die Item-Daten ({@link Skinned}),
 * die beim Zeichnen wieder ankommen.
 *
 * <p>Nur in der Hand: Symbole im Inventar, Rahmen und liegende Schilde bleiben normal.
 */
public final class ShieldSkins {
	/** Item-Daten eines Schildes mit dem Cosmetic seines Trägers. */
	public record Skinned(DataComponentMap components, Shield shield) implements DataComponentMap {
		@Override
		public <T> @Nullable T get(DataComponentType<? extends T> type) {
			return components.get(type);
		}

		@Override
		public Set<DataComponentType<?>> keySet() {
			return components.keySet();
		}
	}

	/** Cosmetic des Schildes, das gerade vorbereitet wird. Nur Render-Thread. */
	private static @Nullable Shield current;

	private ShieldSkins() {}

	/** Gleich wird dieses Item vorbereitet; der Rückgabewert gehört danach an {@link #exit}. */
	public static @Nullable Shield enter(ItemStack stack, ItemDisplayContext context, @Nullable ItemOwner owner) {
		Shield before = current;
		current = stack.is(Items.SHIELD) && inHand(context) && owner instanceof Player player && Minecraft.getInstance().isSameThread()
			? ShieldsModule.shieldOf(player) : null;
		return before;
	}

	public static void exit(@Nullable Shield before) {
		current = before;
	}

	private static boolean inHand(ItemDisplayContext context) {
		return switch (context) {
			case FIRST_PERSON_LEFT_HAND, FIRST_PERSON_RIGHT_HAND, THIRD_PERSON_LEFT_HAND, THIRD_PERSON_RIGHT_HAND -> true;
			default -> false;
		};
	}

	public static DataComponentMap mark(DataComponentMap components) {
		Shield shield = current;
		return shield == null ? components : new Skinned(components, shield);
	}

	/** Zeichnet das Cosmetic; {@code false}, wenn keins dranhängt oder es noch lädt – dann gilt das normale Schild. */
	public static boolean submit(@Nullable DataComponentMap components, ShieldModel model, PoseStack poseStack, SubmitNodeCollector collector,
			int light, int overlay, boolean foil, int outline) {
		if (!(components instanceof Skinned skinned)) {
			return false;
		}
		Identifier texture = ShieldTextures.texture(skinned.shield(), ShieldsModule.animationsOn());
		if (texture == null) {
			return false;
		}
		int brightness = skinned.shield().glow() ? BoxRender.FULL_BRIGHT : light;
		poseStack.pushPose();
		//? if <26.1
		poseStack.scale(1.0F, -1.0F, -1.0F); // ab 26.1 steckt das schon im Item-Modell
		part(model.handle(), texture, poseStack, collector, brightness, overlay, foil, outline);
		part(model.plate(), texture, poseStack, collector, brightness, overlay, foil, outline);
		poseStack.popPose();
		return true;
	}

	private static void part(ModelPart part, Identifier texture, PoseStack poseStack, SubmitNodeCollector collector, int light, int overlay,
			boolean foil, int outline) {
		//? if >=26.3 {
		/*RenderType type = foil ? RenderTypes.entitySolidGlint(texture) : RenderTypes.entitySolid(texture);
		collector.submitModelPart(part, poseStack, type, light, overlay, null, -1, outline);
		*///?} else if >=26.2 {
		/*collector.submitModelPart(part, poseStack, RenderTypes.entitySolid(texture), light, overlay, null, -1, null, outline);
		if (foil) {
			collector.order(1).submitModelPart(part, poseStack, RenderTypes.entityGlint(), light, overlay, null);
		}
		*///?} else if >=1.21.11 {
		collector.submitModelPart(part, poseStack, RenderTypes.entitySolid(texture), light, overlay, null, false, foil, -1, null, outline);
		//?} else
		/*collector.submitModelPart(part, poseStack, RenderType.entitySolid(texture), light, overlay, null, false, foil, -1, null, outline);*/
	}
}
