package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.salamiclient.capes.SalamiUsers;
import dev.salamiclient.modules.misc.StreamerModeModule;
import dev.salamiclient.modules.misc.TabTweaksModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Streamer Mode (eigener Name), Salami-Logo und Tab Tweaks (Ping als Zahl) in der Tab-Liste. */
@Mixin(PlayerTabOverlay.class)
public abstract class PlayerTabOverlayMixin {
	/** Salamischeibe (Schrift {@code salami:tab_logo}) vor dem Namen aller, die mit dem Salami Client spielen. */
	@Unique
	private static final Component SALAMI_LOGO = Component.literal("\uE000")
		.withStyle(Style.EMPTY.withFont(new FontDescription.Resource(Identifier.fromNamespaceAndPath("salami", "tab_logo"))));

	@ModifyReturnValue(method = "getNameForDisplay", at = @At("RETURN"))
	private Component salami$streamerName(Component name, PlayerInfo info) {
		// nur der eigene Eintrag – andere Namen nicht pro Frame durchsuchen
		var player = Minecraft.getInstance().player;
		Component shown = player != null && info.getProfile().id().equals(player.getUUID()) ? StreamerModeModule.hideName(name) : name;
		return SalamiUsers.isUser(info.getProfile().id()) ? Component.empty().append(SALAMI_LOGO).append(shown) : shown;
	}

	@Inject(method = "renderPingIcon", at = @At("HEAD"), cancellable = true)
	private void salami$numericPing(GuiGraphics graphics, int width, int x, int y, PlayerInfo info, CallbackInfo ci) {
		if (TabTweaksModule.renderPing(graphics, width, x, y, info)) {
			ci.cancel();
		}
	}
}
