package dev.salamiclient.mixin;

import com.mojang.blaze3d.buffers.GpuBuffer;
//? if >=26.3 {
/*import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.renderpearl.api.commands.RenderPass;
*///?}
import dev.salamiclient.modules.visual.CustomSkyModule;
import dev.salamiclient.render.SkyBox;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SkyRenderer;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Custom Sky: statt der einfarbigen Himmelsscheibe ein Würfel mit einem Bild. Gezeichnet mit
 * Minecrafts eigenem Code für den End-Himmel – dafür werden dessen Würfel und Bild für den Aufruf
 * ausgetauscht. So bleibt alles, was sich zwischen den Versionen ändert (Render-Pass, Pipeline,
 * Uniforms), bei Minecraft.
 */
@Mixin(SkyRenderer.class)
public abstract class SkyRendererMixin {
	@Shadow @Final @Mutable private GpuBuffer endSkyBuffer;
	//? if >=1.21.11 {
	@Shadow @Final @Mutable private AbstractTexture endSkyTexture;
	//?} else
	/*@Shadow private AbstractTexture endSkyTexture;*/

	/** Was dieser Frame zeichnet – einmal bestimmt, bevor gezeichnet wird (das eigene Bild lädt dabei). */
	@Unique private Identifier salami$day;
	@Unique private Identifier salami$night;
	@Unique private float salami$amount;

	@Unique
	private void salami$prepare() {
		salami$amount = CustomSkyModule.dayAmount();
		salami$day = CustomSkyModule.dayTexture();
		salami$night = CustomSkyModule.nightTexture();
	}

	// Bilder und Würfel vor dem Render-Pass bereitstellen: solange er offen ist, darf nichts auf die
	// Grafikkarte geladen werden (das erste Zeichnen eines Himmels lädt sein Bild).
	// Ab 26.4 bekommt render den schon offenen Render-Pass; davor läuft prepare.
	//? if >=26.4 {
	/*@Inject(method = "prepare", at = @At("HEAD"))
	*///?} else if >=26.3 {
	/*@Inject(method = "render", at = @At("HEAD"))
	*///?}
	//? if >=26.3 {
	/*private void salami$prepareCustomSky(CallbackInfo ci) {
		if (CustomSkyModule.active()) {
			salami$prepare();
			Minecraft.getInstance().getTextureManager().getTexture(salami$night);
			Minecraft.getInstance().getTextureManager().getTexture(salami$day);
			SkyBox.buffer(1.0F);
			SkyBox.buffer(salami$amount);
		}
	}

	@Shadow private void renderEndSky(RenderPass renderPass) {}

	@Inject(method = "renderSkyDisc", at = @At("HEAD"), cancellable = true)
	private void salami$customSky(CallbackInfo ci, @Local(argsOnly = true) RenderPass renderPass) {
		if (!CustomSkyModule.active() || salami$day == null) {
			return;
		}
		GpuBuffer buffer = endSkyBuffer;
		AbstractTexture texture = endSkyTexture;
		try {
			if (salami$amount < 1.0F) {
				salami$use(salami$night, 1.0F);
				renderEndSky(renderPass);
			}
			if (salami$amount > 0.0F) {
				salami$use(salami$day, salami$amount);
				renderEndSky(renderPass);
			}
		} finally {
			endSkyBuffer = buffer;
			endSkyTexture = texture;
		}
		ci.cancel();
	}
	*///?} else {
	@Shadow public abstract void renderEndSky();

	// ohne die Parameter der Scheibe – Farbe als drei Zahlen (1.21.10) oder als eine
	@Inject(method = "renderSkyDisc", at = @At("HEAD"), cancellable = true)
	private void salami$customSky(CallbackInfo ci) {
		if (!CustomSkyModule.active()) {
			return;
		}
		salami$prepare();
		GpuBuffer buffer = endSkyBuffer;
		AbstractTexture texture = endSkyTexture;
		try {
			if (salami$amount < 1.0F) {
				salami$use(salami$night, 1.0F);
				renderEndSky();
			}
			if (salami$amount > 0.0F) {
				salami$use(salami$day, salami$amount);
				renderEndSky();
			}
		} finally {
			endSkyBuffer = buffer;
			endSkyTexture = texture;
		}
		ci.cancel();
	}
	//?}

	@Unique
	private void salami$use(Identifier image, float alpha) {
		endSkyTexture = Minecraft.getInstance().getTextureManager().getTexture(image);
		endSkyBuffer = SkyBox.buffer(alpha);
	}

	/** Die dunkle Scheibe unter dem Horizont würde den unteren Teil des Bilds verdecken. */
	//? if >=26.4 {
	/*@Inject(method = "renderSkyOccluder", at = @At("HEAD"), cancellable = true)
	*///?} else
	@Inject(method = "renderDarkDisc", at = @At("HEAD"), cancellable = true)
	private void salami$noDarkDisc(CallbackInfo ci) {
		if (CustomSkyModule.active()) {
			ci.cancel();
		}
	}

	@Inject(method = "renderStars", at = @At("HEAD"), cancellable = true)
	private void salami$noStars(CallbackInfo ci) {
		if (CustomSkyModule.hidesStars()) {
			ci.cancel();
		}
	}

	@Inject(method = {"renderSun", "renderMoon"}, at = @At("HEAD"), cancellable = true)
	private void salami$noSunAndMoon(CallbackInfo ci) {
		if (CustomSkyModule.hidesSunAndMoon()) {
			ci.cancel();
		}
	}
}
