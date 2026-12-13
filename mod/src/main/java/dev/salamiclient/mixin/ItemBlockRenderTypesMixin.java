package dev.salamiclient.mixin;

//? if <26.1 {
import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.salamiclient.modules.visual.ClearFluidModule;
import net.minecraft.client.renderer.ItemBlockRenderTypes;
import net.minecraft.client.renderer.chunk.ChunkSectionLayer;
import net.minecraft.tags.FluidTags;
import net.minecraft.world.level.material.FluidState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/** Klare Lava: als durchsichtige Schicht zeichnen. Ab 26.1 erkennt Minecraft das selbst an der Textur. */
@Mixin(ItemBlockRenderTypes.class)
public abstract class ItemBlockRenderTypesMixin {
	@ModifyReturnValue(method = "getRenderLayer", at = @At("RETURN"))
	private static ChunkSectionLayer salami$clearLava(ChunkSectionLayer layer, FluidState fluid) {
		return ClearFluidModule.Lava.seeThrough() && fluid.is(FluidTags.LAVA) ? ChunkSectionLayer.TRANSLUCENT : layer;
	}
}
//?}
