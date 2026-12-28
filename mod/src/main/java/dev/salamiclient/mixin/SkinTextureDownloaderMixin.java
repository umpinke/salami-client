package dev.salamiclient.mixin;

import dev.salamiclient.gui.figure.SkinPixels;
import net.minecraft.client.renderer.texture.SkinTextureDownloader;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;

/** Merkt sich, in welcher Datei Minecraft einen Skin ablegt: daraus zeichnet das Cosmetics-Menü seine kleinen Bilder. */
@Mixin(SkinTextureDownloader.class)
public abstract class SkinTextureDownloaderMixin {
	@Inject(method = "downloadAndRegisterSkin", at = @At("HEAD"))
	private void salami$rememberFile(Identifier id, Path file, String url, boolean legacy,
			CallbackInfoReturnable<CompletableFuture<ClientAsset.Texture>> cir) {
		SkinPixels.remember(id, file);
	}
}
