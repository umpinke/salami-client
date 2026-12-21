package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import dev.salamiclient.modules.visual.WeatherChangerModule;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import net.minecraft.core.BlockPos;
import org.spongepowered.asm.mixin.Unique;

/**
 * Weather Changer: Regen/Gewitter der Client-Welt. Die Welt des eingebauten Servers
 * (Einzelspieler) bleibt unverändert – nur die Anzeige ändert sich.
 */
@Mixin(Level.class)
public abstract class LevelMixin {
	/** Größer 0, solange das Spiel fragt, ob es an einer Stelle wirklich regnet (nur Render-Thread). */
	@Unique
	private static int salami$realWeather;

	@ModifyReturnValue(method = "getRainLevel", at = @At("RETURN"))
	private float salami$rain(float rain) {
		return (Object) this instanceof ClientLevel && salami$realWeather == 0 ? WeatherChangerModule.rain(rain) : rain;
	}

	@ModifyReturnValue(method = "getThunderLevel", at = @At("RETURN"))
	private float salami$thunder(float thunder) {
		return (Object) this instanceof ClientLevel && salami$realWeather == 0 ? WeatherChangerModule.thunder(thunder) : thunder;
	}

	/**
	 * „Regnet es an diesem Block?“ ist Spielmechanik, keine Anzeige: der Sog-Dreizack fragt das auf dem
	 * Client, bevor er dich losschleudert. Hier gilt deshalb das echte Wetter des Servers – sonst ginge
	 * Sog bei eingestelltem Sonnenschein im Regen nicht und bei eingestelltem Regen ohne Regen.
	 */
	@WrapMethod(method = "isRainingAt")
	private boolean salami$realRainAt(BlockPos pos, Operation<Boolean> original) {
		if (!((Object) this instanceof ClientLevel)) {
			return original.call(pos);
		}
		salami$realWeather++;
		try {
			return original.call(pos);
		} finally {
			salami$realWeather--;
		}
	}
}
