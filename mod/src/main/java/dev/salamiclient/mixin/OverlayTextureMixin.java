package dev.salamiclient.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.util.HurtOverlay;
//? if >=26.4 {
/*import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.GpuFormat;
import com.mojang.renderpearl.api.textures.GpuTexture;
import com.mojang.renderpearl.api.textures.GpuTextureView;
import org.spongepowered.asm.mixin.Mutable;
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
	@Mutable
	private GpuTextureView textureView;

	@Override
	public void salami$setHurtColor(int argb) {
		// Ab 26.4 schließt Minecraft die Textur gleich nach dem Hochladen (nur die Ansicht hält
		// sie am Leben), hineinschreiben geht nicht mehr. Deshalb eine neue Textur aufbauen wie
		// OverlayTexture selbst (oben die Trefferfarbe, unten Weiß für das Aufblitzen von Creepern
		// und TNT) und die Ansicht austauschen.
		var device = RenderSystem.getDevice();
		GpuTexture texture = device.createTexture(() -> "Entity Color Overlay",
				GpuTexture.USAGE_COPY_DST | GpuTexture.USAGE_TEXTURE_BINDING, GpuFormat.RGBA8_UNORM, 16, 16, 1, 1);
		GpuTextureView view = device.createTextureView(texture);
		try (NativeImage pixels = new NativeImage(16, 16, false)) {
			for (int y = 0; y < 16; y++) {
				for (int x = 0; x < 16; x++) {
					pixels.setPixel(x, y, y < 8 ? argb : ARGB.white((int) ((1.0F - x / 15.0F * 0.75F) * 255.0F)));
				}
			}
			pixels.writeToGpuTexture(device.createCommandEncoder(), texture);
		} finally {
			texture.close();
		}
		GpuTextureView old = textureView;
		textureView = view;
		old.close();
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
