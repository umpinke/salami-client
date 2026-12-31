package dev.salamiclient.mixin;

import net.minecraft.client.model.geom.ModelPart;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Gelenke: die Hülle um einen Würfel ({@code BendCube}) zeigt nach außen dessen Flächen. */
@Mixin(ModelPart.Cube.class)
public interface CubeAccessor {
	@Final
	@Mutable
	@Accessor("polygons")
	void salami$setPolygons(ModelPart.Polygon[] polygons);
}
