package dev.salamiclient.capes;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Eigene Bilder, die der Cape-Server schon einmal freigegeben hat, über den Spielstart hinaus: Sonst wäre das
 * eigene Cape bei jedem Start erst zu sehen, wenn der Server geantwortet hat. Sein nächstes Urteil geht vor.
 * Die Datei {@code approved-capes} liegt im gemeinsamen Profilordner, eine Zeile je Bild:
 * {@code <Konto> <Schlüssel> <Bild-ID>}. Nur auf dem Client-Thread.
 */
final class ApprovedCapes {
	private static final int MAX = 50;

	private static @Nullable Path loadedFrom;
	private static final Map<String, String> ids = new LinkedHashMap<>();

	private ApprovedCapes() {}

	/** Bild-ID auf dem Server oder {@code null}, wenn das Bild für dieses Konto nie freigegeben war. */
	static @Nullable String id(CapeShare share) {
		load();
		return ids.get(entry(share));
	}

	static void remember(CapeShare share, String id) {
		load();
		String entry = entry(share);
		if (id.equals(ids.get(entry))) {
			return;
		}
		ids.remove(entry);
		ids.put(entry, id);
		while (ids.size() > MAX) {
			ids.remove(ids.keySet().iterator().next());
		}
		save();
	}

	static void forget(CapeShare share) {
		load();
		if (ids.remove(entry(share)) != null) {
			save();
		}
	}

	private static String entry(CapeShare share) {
		return Minecraft.getInstance().getUser().getProfileId() + " " + share.key();
	}

	private static Path file() {
		return SettingsProfiles.dir().resolve("approved-capes");
	}

	private static void load() {
		Path file = file();
		if (file.equals(loadedFrom)) {
			return;
		}
		loadedFrom = file;
		ids.clear();
		if (!Files.isRegularFile(file)) {
			return;
		}
		try {
			for (String line : Files.readAllLines(file)) {
				String[] parts = line.split(" ");
				if (parts.length == 3) {
					ids.put(parts[0] + " " + parts[1], parts[2]);
				}
			}
		} catch (IOException e) {
			SalamiClient.LOG.warn("Freigegebene Capes nicht lesbar: {}", e.getClass().getSimpleName());
		}
	}

	private static void save() {
		StringBuilder text = new StringBuilder();
		ids.forEach((entry, id) -> text.append(entry).append(' ').append(id).append('\n'));
		try {
			Files.createDirectories(file().getParent());
			Files.writeString(file(), text);
		} catch (IOException e) {
			SalamiClient.LOG.warn("Freigegebene Capes nicht gespeichert: {}", e.getClass().getSimpleName());
		}
	}
}
