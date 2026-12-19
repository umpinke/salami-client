package dev.salamiclient.util;

import dev.salamiclient.gui.Popups;
import dev.salamiclient.modules.client.PopupsModule;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;

/**
 * Meldungen der Mod an den Spieler (gehen nie an den Server). Mit dem Modul „Meldungen als Popup“ (Standard)
 * erscheinen sie als Karte oben rechts ({@link Popups}), sonst wie früher mit Salami-Präfix im Chat.
 * Nur {@link #raw} schreibt immer in den Chat – das ist für Unterhaltung (Nachrichten von Freunden).
 */
public final class Chat {
	private Chat() {}

	public static void info(String key, Object... args) {
		show(Popups.Kind.INFO, Component.translatable(key, args), 1);
	}

	/** Hinweis, der doppelt so lange stehen bleibt (z. B. ein Anruf, der gerade klingelt). */
	public static void infoLong(String key, Object... args) {
		show(Popups.Kind.INFO, Component.translatable(key, args), 2);
	}

	/** Etwas hat geklappt (im Chat wie {@link #info}). */
	public static void success(String key, Object... args) {
		show(Popups.Kind.SUCCESS, Component.translatable(key, args), 1);
	}

	public static void warn(String key, Object... args) {
		show(Popups.Kind.WARN, Component.translatable(key, args), 1);
	}

	/** Fehlermeldung, z. B. als Antwort auf einen Chat-Befehl. */
	public static void error(Component message) {
		show(Popups.Kind.ERROR, message, 1);
	}

	public static void warn(Component message) {
		show(Popups.Kind.WARN, message, 1);
	}

	/** Fertige Zeile mit Salami-Präfix, immer im Chat (z. B. Nachrichten von Freunden – anklickbar zum Antworten). */
	public static void raw(Component message) {
		send(message);
	}

	public static Component translated(String key) {
		return Component.translatable(key);
	}

	/** Meldung mit „[Salami]“ davor (z. B. für Antworten auf Chat-Befehle). */
	public static MutableComponent prefixed(Component message) {
		return Component.literal("[")
			.withStyle(ChatFormatting.DARK_GRAY)
			.append(Component.literal("Salami").withStyle(ChatFormatting.RED))
			.append(Component.literal("] ").withStyle(ChatFormatting.DARK_GRAY))
			.append(message);
	}

	private static void show(Popups.Kind kind, Component message, int durationFactor) {
		if (PopupsModule.on()) {
			Popups.push(kind, message, PopupsModule.durationMs() * durationFactor);
			return;
		}
		ChatFormatting color = switch (kind) {
			case INFO, SUCCESS -> ChatFormatting.GRAY;
			case WARN -> ChatFormatting.GOLD;
			case ERROR -> ChatFormatting.RED;
		};
		send(message.copy().withStyle(color));
	}

	private static void send(Component message) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.gui == null) {
			return;
		}
		//? if >=26.1 {
		/*mc.gui.getChat().addClientSystemMessage(prefixed(message));
		*///?} else
		mc.gui.getChat().addMessage(prefixed(message));
	}
}
