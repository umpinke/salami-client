package dev.salamiclient.util;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.nbt.NbtIo;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;

/**
 * Der Server zum Salami Client steht in der Serverliste ganz oben – bis ihn jemand löscht, dann kommt er nicht wieder.
 * Erkannt wird er an der Adresse, umbenennen darf man ihn also.
 */
public final class SalamiServer {
	public static final String NAME = "Salami Client";
	public static final String ADDRESS = "minecraft.umpinke.de:25584";

	private SalamiServer() {}

	public static boolean is(ServerData server) {
		return server != null && server.ip != null && ADDRESS.equals(server.ip.trim().toLowerCase(Locale.ROOT));
	}

	/**
	 * Nach dem Laden der Liste: den Server eintragen oder nach oben holen.
	 *
	 * @param file servers.dat
	 * @return ob sich die Liste geändert hat und gespeichert werden muss
	 */
	public static boolean arrange(List<ServerData> servers, Path file) {
		for (int i = 0; i < servers.size(); i++) {
			if (is(servers.get(i))) {
				mark(added());
				if (i == 0) {
					return false;
				}
				servers.add(0, servers.remove(i));
				return true;
			}
		}
		// Stand er schon einmal da, hat ihn jemand gelöscht, vielleicht auch im Launcher.
		if (Files.exists(added()) || Files.exists(removed()) || !readable(file)) {
			return false;
		}
		// Ohne den Vermerk käme er nach dem Löschen wieder, dann lieber gar nicht eintragen.
		if (!mark(added())) {
			return false;
		}
		servers.add(0, new ServerData(NAME, ADDRESS, ServerData.Type.OTHER));
		return true;
	}

	/** Gelöscht: gilt für alle Profile des Launchers. */
	public static void onRemove(ServerData server) {
		if (is(server)) {
			mark(added());
			mark(removed());
		}
	}

	/** Eine kaputte Liste lädt Minecraft als leere. Die darf hier nicht überschrieben werden. */
	private static boolean readable(Path file) {
		if (!Files.exists(file)) {
			return true;
		}
		try {
			return NbtIo.read(file) != null;
		} catch (IOException | RuntimeException e) {
			return false;
		}
	}

	private static Path added() {
		return FabricLoader.getInstance().getConfigDir().resolve(SalamiClient.MOD_ID).resolve("server-added");
	}

	private static Path removed() {
		return SettingsProfiles.dir().resolve("server-removed");
	}

	private static boolean mark(Path file) {
		if (Files.exists(file)) {
			return true;
		}
		try {
			Files.createDirectories(file.getParent());
			Files.writeString(file, "");
			return true;
		} catch (IOException e) {
			SalamiClient.LOG.warn("Could not write {}", file, e);
			return false;
		}
	}
}
