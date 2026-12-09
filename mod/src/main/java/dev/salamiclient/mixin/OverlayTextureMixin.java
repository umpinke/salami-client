package dev.salamiclient.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.util.HurtOverlay;
//? if >=26.4 {
/*import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.GpuTextureView;
import net.minecraft.util.ARGB;
*///?} else {
import net.minecraft.client.renderer.texture.DynamicTexture;
//?}
import net.minecraft.client.renderer.texture.OverlayTexture;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

/**
 * Hit Color: Farbe, mit der getroffene Entities aufblinken. Vanilla füllt die obere
 * Hälfte der Overlay-Textur mit halbdurchsichtigem Rot – wir schreiben dort eine
 * eigene Farbe hinein (nur, wenn sie sich ändert).
 */
@Mixin(OverlayTexture.class)
public abstract class OverlayTextureMixin implements HurtOverlay {
	//? if >=26.4 {
	/*@Shadow
	@Final
	private GpuTextureView textureView;

	@Override
	public void salami$setHurtColor(int argb) {
		// ab 26.4 behält Minecraft das Bild nicht: neu aufbauen wie OverlayTexture selbst
		// (oben die Trefferfarbe, unten Weiß für das Aufblitzen von Creepern und TNT)
		try (NativeImage pixels = new NativeImage(16, 16, false)) {
			for (int y = 0; y < 16; y++) {
				for (int x = 0; x < 16; x++) {
					pixels.setPixel(x, y, y < 8 ? argb : ARGB.white((int) ((1.0F - x / 15.0F * 0.75F) * 255.0F)));
				}
			}
			pixels.writeToGpuTexture(RenderSystem.getDevice().createCommandEncoder(), textureView.texture());
		}
	}
	*///?} else {
	@Shadow
	@Final
	private DynamicTexture texture;

	@Override
	public void salami$setHurtColor(int argb) {
		NativeImage pixels = texture.getPixels();
		if (pixels == null) {
			return;
		}
		for (int y = 0; y < 8; y++) {
			for (int x = 0; x < 16; x++) {
				pixels.setPixel(x, y, argb);
			}
		}
		texture.upload();
	}
	//?}
}
