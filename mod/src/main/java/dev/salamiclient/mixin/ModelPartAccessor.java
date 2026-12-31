package dev.salamiclient.mixin;

import net.minecraft.client.model.geom.ModelPart;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.gen.Accessor;

import java.util.List;

/** Gelenke: Würfel von Armen, Beinen und Rumpf durch biegbare ersetzen ({@code BendCube}). */
@Mixin(ModelPart.class)
public interface ModelPartAccessor {
	@Accessor("cubes")
	List<ModelPart.Cube> salami$cubes();

	@Final
	@Mutable
	@Accessor("cubes")
	void salami$setCubes(List<ModelPart.Cube> cubes);
}
