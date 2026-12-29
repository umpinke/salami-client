package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.util.SalamiServer;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;

/** Der Server zum Salami Client: steht oben, lässt sich nicht verdrängen, und gelöscht bleibt er weg. */
public final class SalamiServerListGameTest implements FabricClientGameTest {
	private static final String OURS = SalamiServer.ADDRESS;

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		context.runOnClient(c -> {
			Path file = c.gameDirectory.toPath().resolve("servers.dat");
			Path added = FabricLoader.getInstance().getConfigDir().resolve(SalamiClient.MOD_ID).resolve("server-added");
			Path removed = SettingsProfiles.dir().resolve("server-removed");
			byte[] before = read(file);
			try {
				clear(file, added, removed);
				// ganz neu, ohne Datei
				expect(list(c), OURS);
				expect(list(c), OURS);

				// dazu kommen andere, verdrängen können sie ihn nicht
				ServerList list = list(c);
				list.add(server("a.example"), false);
				list.add(server("b.example"), false);
				list.swap(0, 1);
				list.swap(2, 0);
				expect(list, OURS, "a.example", "b.example");
				list.swap(1, 2);
				expect(list, OURS, "b.example", "a.example");
				list.save();

				// umbenannt bleibt er derselbe, und von unten kommt er wieder hoch
				list.replace(0, server("c.example"));
				list.replace(2, new ServerData("Mein Name", " " + OURS.toUpperCase(java.util.Locale.ROOT), ServerData.Type.OTHER));
				list.save();
				list = list(c);
				check(SalamiServer.is(list.get(0)) && list.get(0).name.equals("Mein Name") && list.size() == 3, "not moved to the top");

				// gelöscht bleibt gelöscht, auch in einem Profil, das ihn noch nie hatte
				list.remove(list.get(0));
				list.save();
				expect(list(c), "c.example", "b.example");
				Files.delete(added);
				expect(list(c), "c.example", "b.example");

				// im Launcher gelöscht: Dort gibt es nur die Datei
				Files.delete(removed);
				expect(list(c), OURS, "c.example", "b.example");
				list = new ServerList(c);
				list.add(server("c.example"), false);
				list.save();
				expect(list(c), "c.example");

				// eine kaputte Liste bleibt unangetastet
				clear(file, added, removed);
				byte[] broken = {10, 0, 0, 9, 0};
				Files.write(file, broken);
				expect(list(c));
				check(Arrays.equals(broken, Files.readAllBytes(file)), "a broken list was overwritten");
				SalamiClient.LOG.info("[Gametest] Server list: ok");
			} catch (IOException e) {
				throw new AssertionError(e);
			} finally {
				try {
					clear(file, added, removed);
					if (before != null) {
						Files.write(file, before);
					}
				} catch (IOException e) {
					SalamiClient.LOG.warn("[Gametest] cleanup", e);
				}
			}
		});
	}

	private static byte[] read(Path file) {
		try {
			return Files.exists(file) ? Files.readAllBytes(file) : null;
		} catch (IOException e) {
			throw new AssertionError(e);
		}
	}

	private static void clear(Path... files) throws IOException {
		for (Path f : files) {
			Files.deleteIfExists(f);
		}
	}

	private static ServerList list(Minecraft c) {
		ServerList list = new ServerList(c);
		list.load();
		return list;
	}

	private static ServerData server(String address) {
		return new ServerData(address, address, ServerData.Type.OTHER);
	}

	private static void expect(ServerList list, String... addresses) {
		List<String> is = IntStream.range(0, list.size()).mapToObj(i -> list.get(i).ip).toList();
		check(is.equals(List.of(addresses)), "is " + is + " instead of " + List.of(addresses));
	}

	private static void check(boolean ok, String message) {
		if (!ok) {
			throw new AssertionError("Server list: " + message);
		}
	}
}
