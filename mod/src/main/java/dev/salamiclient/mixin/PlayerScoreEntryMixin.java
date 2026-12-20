package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.salamiclient.modules.misc.StreamerModeModule;
import net.minecraft.network.chat.Component;
import net.minecraft.world.scores.PlayerScoreEntry;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Streamer Mode: der eigene Name in den Zeilen der Seitenleiste. Die Zeilen baut Minecraft in einer
 * namenlosen Hilfsmethode zusammen, die in jeder Version anders heißt – der Name selbst kommt aber immer
 * von hier.
 */
@Mixin(PlayerScoreEntry.class)
public abstract class PlayerScoreEntryMixin {
	@ModifyReturnValue(method = "ownerName", at = @At("RETURN"))
	private Component salami$streamerSidebar(Component name) {
		return StreamerModeModule.hideName(name);
	}
}
