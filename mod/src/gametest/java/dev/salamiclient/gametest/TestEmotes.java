package dev.salamiclient.gametest;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/**
 * Eigene Emotes für die Tests ({@code salami-gametest/emotes.json}), als kämen sie vom Server. Welche Emotes
 * der echte Katalog hat, darf sich so jederzeit ändern. Zurück geht es mit {@link EmoteCatalog#clearRemote}.
 */
final class TestEmotes {
	private TestEmotes() {}

	static void install(ClientGameTestContext context) {
		JsonObject catalog;
		try (InputStream in = TestEmotes.class.getResourceAsStream("/salami-gametest/emotes.json")) {
			if (in == null) {
				throw new AssertionError("test file emotes.json missing");
			}
			catalog = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		int size = catalog.getAsJsonArray("emotes").size();
		if (!context.computeOnClient(c -> EmoteCatalog.applyRemote(catalog) && EmoteCatalog.all().size() == size)) {
			throw new AssertionError("Test emotes: some were rejected");
		}
	}

	static Emote get(String id) {
		Emote emote = EmoteCatalog.get(id);
		if (emote == null) {
			throw new AssertionError("Test emotes: " + id + " is missing");
		}
		return emote;
	}
}
