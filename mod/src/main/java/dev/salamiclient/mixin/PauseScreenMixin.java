package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import dev.salamiclient.modules.misc.ConfirmDisconnectModule;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
//? if >=26.4 {
/*import net.minecraft.client.gui.components.Tooltip;
import org.spongepowered.asm.mixin.injection.ModifyArg;
*///?}

/** Confirm Disconnect: den Trennen-Knopf mit einer Rückfrage umhüllen. */
@Mixin(PauseScreen.class)
public abstract class PauseScreenMixin {
	@WrapOperation(method = "createPauseMenu",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/Button;builder(Lnet/minecraft/network/chat/Component;Lnet/minecraft/client/gui/components/Button$OnPress;)Lnet/minecraft/client/gui/components/Button$Builder;"))
	private Button.Builder salami$confirmDisconnect(Component label, Button.OnPress onPress, Operation<Button.Builder> original) {
		return original.call(label, ConfirmDisconnectModule.wrap((Screen) (Object) this, label, onPress));
	}

	//? if >=26.4 {
	/*// ab 26.4 ist „Trennen“ ein DraftIconButton (mit Hinweis auf Meldungsentwürfe) statt Button.builder
	@ModifyArg(method = "createPauseMenu",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/reporting/DraftIconButton;<init>(IILnet/minecraft/network/chat/Component;Lnet/minecraft/client/gui/components/Button$OnPress;Lnet/minecraft/client/gui/components/Tooltip;Ljava/util/function/Predicate;)V"),
		index = 3)
	private Button.OnPress salami$confirmDisconnectDraft(int width, int height, Component label, Button.OnPress onPress, Tooltip tooltip, java.util.function.Predicate<?> relevant) {
		return ConfirmDisconnectModule.wrap((Screen) (Object) this, label, onPress);
	}
	*///?}
}
