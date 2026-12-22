package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import dev.salamiclient.cosmetics.ShieldCatalog.Shield;
import dev.salamiclient.render.ShieldSkins;
import net.minecraft.client.renderer.item.ItemModelResolver;
import net.minecraft.client.renderer.item.ItemStackRenderState;
import net.minecraft.world.entity.ItemOwner;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.jetbrains.annotations.Nullable;
import org.spongepowered.asm.mixin.Mixin;

// Salami-Schilde: merken, für wen gerade ein Schild vorbereitet wird (siehe ShieldSkins).
@Mixin(ItemModelResolver.class)
public abstract class ItemModelResolverMixin {
	@WrapMethod(method = "appendItemLayers")
	private void salami$shieldOwner(ItemStackRenderState state, ItemStack stack, ItemDisplayContext context, @Nullable Level level,
			@Nullable ItemOwner owner, int seed, Operation<Void> original) {
		Shield before = ShieldSkins.enter(stack, context, owner);
		try {
			original.call(state, stack, context, level, owner, seed);
		} finally {
			ShieldSkins.exit(before);
		}
	}
}
