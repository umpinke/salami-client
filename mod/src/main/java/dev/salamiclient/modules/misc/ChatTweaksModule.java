package dev.salamiclient.modules.misc;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import dev.salamiclient.setting.StringListSetting;
import dev.salamiclient.util.ChatStacker;
import dev.salamiclient.util.Sounds;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.network.chat.Style;
import net.minecraft.sounds.SoundEvents;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * Chat: gleiche Nachrichten stapeln („Nachricht (x3)“), Uhrzeit vor jeder Nachricht, längerer Verlauf,
 * Hervorheben (eigener Name, Wörter) und ein Wortfilter. Alles nur Anzeige – an den Server geht nichts.
 */
public final class ChatTweaksModule extends Module {
	public enum StackFormat {
		/** „(x3)“ */
		PAREN,
		/** „[3]“ */
		BRACKET,
		/** „×3“ */
		TIMES;

		public String format(int count) {
			return switch (this) {
				case PAREN -> "(x" + count + ")";
				case BRACKET -> "[" + count + "]";
				case TIMES -> "×" + count;
			};
		}
	}

	public enum TimeFormat {
		HH_MM("HH:mm"),
		HH_MM_SS("HH:mm:ss"),
		H12("h:mm a");

		private final DateTimeFormatter formatter;

		TimeFormat(String pattern) {
			this.formatter = DateTimeFormatter.ofPattern(pattern, Locale.ROOT);
		}

		public String format(LocalTime time) {
			return time.format(formatter);
		}
	}

	private static ChatTweaksModule instance;

	private final BoolSetting stack = add(new BoolSetting("stack", true));
	private final NumberSetting stackWindow = add(new NumberSetting("stack_window", 1, 1, ChatStacker.MAX_WINDOW, 1));
	private final NumberSetting stackSeconds = add(new NumberSetting("stack_seconds", 60, 0, 600, 5)).unit("s");
	private final ModeSetting<StackFormat> stackFormat = add(new ModeSetting<>("stack_format", StackFormat.PAREN));
	private final ColorSetting stackColor = add(new ColorSetting("stack_color", 0xFFAAAAAA).noAlpha().noChroma());
	private final BoolSetting timestamps = add(new BoolSetting("timestamps", true));
	private final ModeSetting<TimeFormat> timestampFormat = add(new ModeSetting<>("timestamp_format", TimeFormat.HH_MM));
	private final ColorSetting timestampColor = add(new ColorSetting("timestamp_color", 0xFF555555).noAlpha().noChroma());
	private final NumberSetting history = add(new NumberSetting("history", 500, 100, 2000, 100));
	private final BoolSetting keepOnDisconnect = add(new BoolSetting("keep_on_disconnect", false));
	private final BoolSetting mentionHighlight = add(new BoolSetting("mention_highlight", true));
	private final BoolSetting mentionSound = add(new BoolSetting("mention_sound", false));
	private final StringListSetting highlightWords = add(new StringListSetting("highlight_words", List.of()).limit(10, 24));
	private final ColorSetting highlightColor = add(new ColorSetting("highlight_color", 0xFFFFD75E).noAlpha().noChroma());
	private final StringListSetting hideWords = add(new StringListSetting("hide_words", List.of()).limit(20, 24));

	/** Zähler der letzten Nachrichten; die Marke ist die Komponente, die im Chat steht. */
	private final ChatStacker<Component> stacker = new ChatStacker<>();

	public ChatTweaksModule() {
		super("chat_tweaks", Category.MISC);
		instance = this;
		for (var setting : List.of(stackWindow, stackSeconds, stackFormat, stackColor)) {
			setting.group("stack").showIf(stack::isOn);
		}
		stack.group("stack");
		timestamps.group("time");
		timestampFormat.group("time").showIf(timestamps::isOn);
		timestampColor.group("time").showIf(timestamps::isOn);
		history.group("history");
		keepOnDisconnect.group("history");
		mentionHighlight.group("highlight");
		mentionSound.group("highlight").showIf(mentionHighlight::isOn);
		highlightWords.group("highlight");
		highlightColor.group("highlight");
		hideWords.group("filter");
	}

	private static boolean on() {
		return instance != null && instance.isEnabled();
	}

	@Override
	protected void onDisable() {
		stacker.clear();
	}

	/** Länger als das (oder aus mehr Teilen) wird eine Nachricht als gekürzter Klartext behalten. */
	private static final int MAX_CHARS = 4096;
	private static final int MAX_PARTS = 512;

	/** Was mit einer neuen Chat-Zeile geschieht: die anzuzeigende Komponente und die alte Zeile, die sie ersetzt. */
	public record Incoming(Component shown, Component replaced) {}

	/**
	 * Für {@code ChatComponentMixin}: Zähler, Hervorhebung und Uhrzeit an eine neue Nachricht setzen.
	 * {@link Incoming#replaced()} ist die bisherige Zeile derselben Nachricht (oder {@code null}); das
	 * Mixin nimmt sie aus dem Chat, damit die neue mit Zähler an ihre Stelle rückt.
	 */
	public static Incoming incoming(Component message) {
		if (!on() || message == null) {
			return new Incoming(message, null);
		}
		return instance.process(message, System.currentTimeMillis(), LocalTime.now());
	}

	/** Wie {@link #incoming}, mit fester Zeit (für Tests). Wirkt auch bei ausgeschaltetem Modul. */
	public Incoming process(Component message, long nowMs, LocalTime clock) {
		// Bis zu 20× mehr Verlauf als Vanilla: einzelne Riesen-Nachrichten (z. B. von einem
		// böswilligen Server) dürfen den Speicher nicht füllen.
		message = limit(message);
		String plain = message.getString();
		Component replaced = null;
		int count = 1;
		if (stack.isOn()) {
			ChatStacker.Result<Component> result = stacker.add(plain, stackWindow.intValue(), stackSeconds.intValue() * 1000L, nowMs);
			count = result.count();
			replaced = result.replaced();
		}
		boolean mention = mentions(plain);
		boolean highlighted = mention || containsAny(plain, highlightWords.get());
		MutableComponent shown = Component.empty();
		if (timestamps.isOn()) {
			shown.append(Component.literal("[" + timestampFormat.get().format(clock) + "] ").withStyle(color(timestampColor)));
		}
		if (highlighted) {
			shown.append(Component.literal("» ").withStyle(color(highlightColor)));
		}
		shown.append(message);
		if (count > 1) {
			shown.append(Component.literal(" " + stackFormat.get().format(count)).withStyle(color(stackColor)));
		}
		// ohne Zusätze bleibt es die Nachricht selbst (wie früher bei ausgeschalteter Uhrzeit)
		Component result = shown.getSiblings().size() == 1 ? message : shown;
		if (stack.isOn()) {
			stacker.bind(result);
		}
		if (mention && mentionSound.isOn() && count == 1) {
			try {
				Sounds.ui(SoundEvents.EXPERIENCE_ORB_PICKUP, 1.2F, 0.6F);
			} catch (RuntimeException ignored) {
				// ohne Ton weiter
			}
		}
		return new Incoming(result, replaced);
	}

	/** Für {@code ChatComponentMixin}: Uhrzeit, Zähler und Hervorhebung (ohne das Entfernen der alten Zeile). */
	public static Component decorate(Component message) {
		return incoming(message).shown();
	}

	private static Style color(ColorSetting setting) {
		return Style.EMPTY.withColor(setting.get() & 0xFFFFFF);
	}

	/** Steht der eigene Name in einer Nachricht, die man nicht selbst geschrieben hat? */
	private boolean mentions(String plain) {
		if (!mentionHighlight.isOn()) {
			return false;
		}
		Minecraft mc = Minecraft.getInstance();
		String name = mc.getUser() != null ? mc.getUser().getName() : null;
		if (mentions(plain, name)) {
			return true;
		}
		// Im Streamer-Modus steht im Chat schon der Ersatzname – nach dem muss gesucht werden
		return mentions(plain, StreamerModeModule.shownName());
	}

	/**
	 * Der Name im Text, aber nicht als Absender. Absender ist alles vor dem ersten „:“, „>“ oder „»“:
	 * „&lt;Name&gt; hallo“, „Name: hallo“ und auch „[VIP] Name » hallo“ sind eigene Nachrichten, erst ein
	 * Vorkommen danach ist eine Erwähnung. Ohne solches Zeichen (Systemmeldungen) zählt jedes Vorkommen,
	 * das nicht ganz vorn steht.
	 */
	public static boolean mentions(String plain, String name) {
		if (name == null || name.length() < 3) {
			return false;
		}
		String text = plain.toLowerCase(Locale.ROOT);
		String own = name.toLowerCase(Locale.ROOT);
		int at = text.indexOf(own);
		if (at < 0) {
			return false;
		}
		int head = senderEnd(text);
		if (head >= 0 ? at < head : at <= 1) {
			at = text.indexOf(own, Math.max(at + own.length(), head));
		}
		return at >= 0;
	}

	/** Ende des Absenders: Stelle nach dem ersten Trennzeichen in den ersten 60 Zeichen, sonst -1. */
	private static int senderEnd(String text) {
		int limit = Math.min(text.length(), 60);
		for (int i = 0; i < limit; i++) {
			char c = text.charAt(i);
			if (c == ':' || c == '>' || c == '»' || c == '➜' || c == '→') {
				// „12:34“ einer Uhrzeit vor dem Namen ist kein Absender-Ende
				if (c == ':' && i > 0 && i + 1 < text.length() && Character.isDigit(text.charAt(i - 1)) && Character.isDigit(text.charAt(i + 1))) {
					continue;
				}
				return i + 1;
			}
		}
		return -1;
	}

	private static boolean containsAny(String plain, List<String> words) {
		if (words.isEmpty()) {
			return false;
		}
		String text = plain.toLowerCase(Locale.ROOT);
		for (String word : words) {
			if (text.contains(word)) {
				return true;
			}
		}
		return false;
	}

	/** Für {@code ChatComponentMixin}: Nachricht wegen des Wortfilters gar nicht anzeigen. */
	public static boolean hides(Component message) {
		if (!on() || message == null || instance.hideWords.get().isEmpty()) {
			return false;
		}
		return containsAny(message.getString(), instance.hideWords.get());
	}

	/** Für {@code ChatComponentMixin}: der Chat wurde geleert. */
	public static void cleared() {
		if (instance != null) {
			instance.stacker.clear();
		}
	}

	/** Für {@code ChatComponentMixin}: Verlauf beim Verlassen eines Servers behalten. */
	public static boolean keepsOnDisconnect() {
		return on() && instance.keepOnDisconnect.isOn();
	}

	private static Component limit(Component message) {
		String text = message.getString();
		if (text.length() <= MAX_CHARS && parts(message, 0) <= MAX_PARTS) {
			return message;
		}
		String shown = text.length() > MAX_CHARS ? text.substring(0, MAX_CHARS) + "…" : text;
		return Component.literal(shown).withStyle(message.getStyle().getColor() == null
			? net.minecraft.network.chat.Style.EMPTY
			: net.minecraft.network.chat.Style.EMPTY.withColor(message.getStyle().getColor()));
	}

	/** Anzahl der Teile (Geschwister und Übersetzungs-Argumente), bricht über dem Limit ab. */
	private static int parts(Component component, int count) {
		count++;
		if (count > MAX_PARTS) {
			return count;
		}
		if (component.getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents translatable) {
			for (Object arg : translatable.getArgs()) {
				if (arg instanceof Component child) {
					count = parts(child, count);
					if (count > MAX_PARTS) {
						return count;
					}
				}
			}
		}
		for (Component sibling : component.getSiblings()) {
			count = parts(sibling, count);
			if (count > MAX_PARTS) {
				return count;
			}
		}
		return count;
	}

	/** Für {@code ChatComponentMixin}: wie viele Zeilen der Chat behält. */
	public static int historySize(int vanilla) {
		return on() ? instance.history.intValue() : vanilla;
	}
}
