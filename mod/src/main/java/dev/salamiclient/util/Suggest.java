package dev.salamiclient.util;

import com.mojang.brigadier.suggestion.Suggestions;
import com.mojang.brigadier.suggestion.SuggestionsBuilder;

import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;

/** Befehlsvorschläge ohne Minecrafts eigene Hilfsklasse (die gibt es ab 26.4 nicht mehr). */
public final class Suggest {
	private Suggest() {
	}

	/** Alle Wörter, die mit dem schon Getippten anfangen (Groß-/Kleinschreibung egal). */
	public static CompletableFuture<Suggestions> matching(Stream<String> words, SuggestionsBuilder builder) {
		String typed = builder.getRemaining().toLowerCase(Locale.ROOT);
		words.filter(word -> word.toLowerCase(Locale.ROOT).startsWith(typed)).forEach(builder::suggest);
		return builder.buildFuture();
	}
}
