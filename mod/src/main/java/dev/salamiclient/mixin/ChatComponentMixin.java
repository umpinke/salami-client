package dev.salamiclient.mixin;

import com.llamalad7.mixinextras.sugar.Local;
import dev.salamiclient.modules.misc.ChatTweaksModule;
import dev.salamiclient.modules.misc.NoAdvancementModule;
import dev.salamiclient.modules.misc.StreamerModeModule;
//? if >=26.1 {
/*import net.minecraft.client.multiplayer.chat.GuiMessage;
*///?} else
import net.minecraft.client.GuiMessage;
import net.minecraft.client.gui.components.ChatComponent;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyConstant;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.List;

/** Chat: Fortschritts-Meldungen ausblenden, Streamer-Name, Zeitstempel, gleiche Nachrichten stapeln, längerer Verlauf. */
@Mixin(ChatComponent.class)
public abstract class ChatComponentMixin implements dev.salamiclient.util.ChatLines {
	/** Die Methode, durch die jede Chat-Zeile läuft (ab 26.1 privat, mit Quelle). */
	//? if >=26.1 {
	/*private static final String ADD_MESSAGE = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/multiplayer/chat/GuiMessageSource;Lnet/minecraft/client/multiplayer/chat/GuiMessageTag;)V";
	*///?} else
	private static final String ADD_MESSAGE = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V";

	/** So weit zurück wird die alte Zeile einer gestapelten Nachricht gesucht (neueste zuerst). */
	@Unique
	private static final int SALAMI_STACK_SEARCH = 64;

	@Shadow
	@Final
	private List<GuiMessage> allMessages;

	@Shadow
	@Final
	private List<GuiMessage.Line> trimmedMessages;

	@Shadow
	private int chatScrollbarPos;

	@Shadow
	private void refreshTrimmedMessages() {
	}

	@Inject(method = ADD_MESSAGE, at = @At("HEAD"), cancellable = true)
	private void salami$dropMessage(CallbackInfo ci, @Local(argsOnly = true) Component message) {
		if (NoAdvancementModule.blocksChat(message) || ChatTweaksModule.hides(message)) {
			ci.cancel();
		}
	}

	@ModifyVariable(method = ADD_MESSAGE, at = @At("HEAD"), argsOnly = true)
	private Component salami$decorateMessage(Component message) {
		if (NoAdvancementModule.blocksChat(message) || ChatTweaksModule.hides(message)) {
			return message; // wird gleich verworfen: nicht mitzählen
		}
		ChatTweaksModule.Incoming incoming = ChatTweaksModule.incoming(StreamerModeModule.hideName(message));
		if (incoming.replaced() != null) {
			salami$removeStacked(incoming.replaced());
		}
		return incoming.shown();
	}

	/**
	 * Nimmt die bisherige Zeile einer wiederholten Nachricht aus dem Chat; die neue (mit Zähler) kommt
	 * gleich danach unten dazu. Signaturen bleiben unberührt, es geht nur um die Anzeige.
	 */
	@Unique
	private void salami$removeStacked(Component old) {
		int index = -1;
		for (int i = 0; i < allMessages.size() && i < SALAMI_STACK_SEARCH; i++) {
			if (allMessages.get(i).content() == old) {
				index = i;
				break;
			}
		}
		if (index < 0) {
			return;
		}
		GuiMessage removed = allMessages.remove(index);
		//? if >=26.1 {
		/*int start = -1;
		int count = 0;
		for (int i = 0; i < trimmedMessages.size(); i++) {
			if (trimmedMessages.get(i).parent() == removed) {
				if (start < 0) {
					start = i;
				}
				count++;
			}
		}
		if (count > 0) {
			trimmedMessages.removeIf(line -> line.parent() == removed);
			salami$keepScroll(start, count);
		}
		*///?} else {
		// Die Zeilen kennen ihre Nachricht nicht. Jede Nachricht liegt als Block vorn eingefügt da:
		// erst ihre letzte Zeile (endOfEntry), dann die Zeilen davor. Block Nummer index heraussuchen.
		int start = -1;
		int seen = -1;
		for (int i = 0; i < trimmedMessages.size(); i++) {
			if (trimmedMessages.get(i).endOfEntry() && ++seen == index) {
				start = i;
				break;
			}
		}
		if (start < 0 || trimmedMessages.get(start).addedTime() != removed.addedTime()) {
			refreshTrimmedMessages(); // passt nicht zusammen (z. B. fremde Mod): sicherer Weg
			return;
		}
		int end = start + 1;
		while (end < trimmedMessages.size() && !trimmedMessages.get(end).endOfEntry()) {
			end++;
		}
		trimmedMessages.subList(start, end).clear();
		salami$keepScroll(start, end - start);
		//?}
	}

	/** Hochgescrollt: Zeilen, die unterhalb der Ansicht wegfallen, vom Scroll-Abstand abziehen, damit nichts springt. */
	@Unique
	private void salami$keepScroll(int start, int count) {
		if (chatScrollbarPos > start) {
			chatScrollbarPos = Math.max(0, chatScrollbarPos - Math.min(count, chatScrollbarPos - start));
		}
	}

	@Override
	public List<String> salami$messages() {
		return allMessages.stream().map(message -> message.content().getString()).toList();
	}

	@Override
	public int[] salami$lineCounts() {
		int ends = 0;
		for (GuiMessage.Line line : trimmedMessages) {
			if (line.endOfEntry()) {
				ends++;
			}
		}
		return new int[] {trimmedMessages.size(), ends};
	}

	@Inject(method = "clearMessages", at = @At("HEAD"), cancellable = true)
	private void salami$keepHistory(boolean clearSentMsgHistory, CallbackInfo ci) {
		// true = Verbindung getrennt (F3+D leert mit false und bleibt, wie es ist)
		if (clearSentMsgHistory && ChatTweaksModule.keepsOnDisconnect()) {
			ci.cancel();
			return;
		}
		ChatTweaksModule.cleared();
	}

	@ModifyConstant(method = {"addMessageToDisplayQueue", "addMessageToQueue"}, constant = @Constant(intValue = 100))
	private int salami$historySize(int vanilla) {
		return ChatTweaksModule.historySize(vanilla);
	}
}
