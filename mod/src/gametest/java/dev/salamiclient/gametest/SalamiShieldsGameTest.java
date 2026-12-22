package dev.salamiclient.gametest;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import com.sun.net.httpserver.HttpServer;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.ShieldTextures;
import dev.salamiclient.cosmetics.ShieldCatalog;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.modules.visual.ShieldsModule;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Schilde (Cosmetics → Schilde): Katalog und Bilder kommen über das Netz, das gewählte Schild ist in Ich- und
 * Außenansicht zu sehen, auch beim Blocken, verzaubert und nachts; abgewählt ist alles wie vorher.
 *
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=Shields</pre>
 */
public final class SalamiShieldsGameTest implements FabricClientGameTest {
	private static final String URL = "salami.capes.url";
	private static final String ID = "umpinke_deepdark";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		String oldUrl = System.getProperty(URL);
		ShieldsModule shields = SalamiClient.get().modules().get(ShieldsModule.class);
		HttpServer server = null;
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			server = catalogServer(Path.of(System.getProperty("salami.repoDir"), "server", "capes"));
			String url = "http://127.0.0.1:" + server.getAddress().getPort();
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			world.getServer().runCommand("gamerule advance_time false");
			world.getServer().runCommand("tp @p 0.5 -60 0.5 0 0");
			world.getServer().runCommand("item replace entity @p weapon.offhand with minecraft:shield");
			context.runOnClient(c -> {
				SalamiClient.get().modules().setEnabled(shields, true);
				shields.choose(null);
				System.setProperty(URL, url);
				ShieldCatalog.refreshSoon();
			});
			context.waitFor(c -> ShieldCatalog.all().size() == 2, 400);
			check(ShieldCatalog.available().size() == 1, "an exclusive shield of somebody else is offered");
			context.waitTicks(20);
			context.takeScreenshot("salami-shields-0-normal-first");
			long before = teal(context, "salami-shields-0b-normal-block", true);

			// fremdes exklusives Schild: weder wählbar noch geteilt
			context.runOnClient(c -> shields.choose("fremd"));
			check(ShieldsModule.sharedShield() == null && context.computeOnClient(c -> ShieldsModule.shieldOf(c.player)) == null,
				"an exclusive shield of somebody else can be worn");

			CosmeticsScreen screen = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.SHIELDS));
			context.setScreen(() -> screen);
			context.runOnClient(c -> screen.pick("shield:" + ID));
			context.waitFor(c -> ShieldTextures.shownFrame(ID) >= 0, 400);
			context.waitTicks(2);
			context.takeScreenshot("salami-shields-1-menu");
			context.setScreen(() -> null);
			check(ID.equals(ShieldsModule.sharedShield()), "picking in the menu did nothing");

			context.runOnClient(c -> ShieldTextures.freeze(5));
			context.waitTicks(3);
			context.takeScreenshot("salami-shields-2-first");
			long after = teal(context, "salami-shields-3-first-block", true);
			check(after > before + 1_500, "the shield does not show in first person (" + before + " -> " + after + ")");

			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_FRONT));
			long front = teal(context, "salami-shields-4-third-block", true);
			check(front > 300, "the shield does not show in third person (" + front + ")");
			context.waitTicks(3);
			context.takeScreenshot("salami-shields-5-third");
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
			context.waitTicks(3);
			context.takeScreenshot("salami-shields-6-back");

			// verzaubert, dann nachts
			context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
			world.getServer().runCommand("item replace entity @p weapon.offhand with minecraft:shield[enchantment_glint_override=true]");
			context.waitTicks(15);
			teal(context, "salami-shields-7-enchanted", true);
			world.getServer().runCommand("item replace entity @p weapon.offhand with minecraft:shield");
			world.getServer().runCommand("time set midnight");
			context.waitTicks(15);
			teal(context, "salami-shields-8-night", true);

			// die Animation läuft von selbst; ausgeschaltet bleibt sie stehen
			context.runOnClient(c -> ShieldTextures.freeze(-1));
			int start = context.computeOnClient(c -> ShieldTextures.shownFrame(ID));
			context.waitFor(c -> ShieldTextures.shownFrame(ID) != start, 200);

			// wieder das normale Schild
			world.getServer().runCommand("time set noon");
			CosmeticsScreen again = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.SHIELDS));
			context.setScreen(() -> again);
			context.runOnClient(c -> again.pick("shield:none"));
			context.setScreen(() -> null);
			check(ShieldsModule.sharedShield() == null, "taking the shield off did nothing");
			context.waitTicks(15);
			long off = teal(context, "salami-shields-9-off", true);
			check(off < before + 1_000, "the shield stays after taking it off (" + off + ")");
			SalamiClient.LOG.info("[Gametest] Shields: ok ({} / {} / {} / {})", before, after, front, off);
		} catch (IOException e) {
			throw new AssertionError(e);
		} finally {
			if (server != null) {
				server.stop(0);
			}
			context.runOnClient(c -> {
				shields.choose(null);
				ShieldTextures.freeze(-1);
				ShieldCatalog.clearRemote();
				if (oldUrl == null) {
					System.clearProperty(URL);
				} else {
					System.setProperty(URL, oldUrl);
				}
			});
		}
	}

	/** Blockt (oder nicht), fotografiert und zählt die türkisen Pixel. */
	private static long teal(ClientGameTestContext context, String name, boolean block) {
		if (block) {
			context.getInput().holdKey(options -> options.keyUse);
			context.waitTicks(10);
		}
		Path shot = context.takeScreenshot(name);
		if (block) {
			context.getInput().releaseKey(options -> options.keyUse);
			context.waitTicks(3);
		}
		long count = 0;
		try (InputStream in = Files.newInputStream(shot); NativeImage image = NativeImage.read(in)) {
			for (int argb : image.getPixels()) {
				int r = argb >> 16 & 0xFF;
				int g = argb >> 8 & 0xFF;
				int b = argb & 0xFF;
				if (g > 90 && b > 90 && r < g - 50 && Math.abs(g - b) < 40) {
					count++;
				}
			}
		} catch (IOException e) {
			throw new AssertionError(e);
		}
		return count;
	}

	/** Liefert die echten Schilde aus {@code server/capes} aus, das erste ohne Besitzer, dazu eins, das anderen gehört. */
	private static HttpServer catalogServer(Path capes) throws IOException {
		JsonObject source = JsonParser.parseString(Files.readString(capes.resolve("shields.json"))).getAsJsonObject();
		JsonArray list = new JsonArray();
		for (JsonElement element : source.getAsJsonArray("shields")) {
			JsonObject shield = element.getAsJsonObject().deepCopy();
			if (shield.get("id").getAsString().equals(ID)) {
				shield.remove("owners");
				shield.addProperty("v", "test1");
				list.add(shield);
			}
		}
		list.add(JsonParser.parseString("{\"id\":\"fremd\",\"names\":{\"en_us\":\"Not yours\"},\"v\":\"x\",\"exclusive\":true}"));
		JsonObject catalog = new JsonObject();
		catalog.addProperty("version", "s1");
		catalog.add("shields", list);
		HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			byte[] body = switch (exchange.getRequestURI().getPath()) {
				case "/v1/shields/catalog" -> catalog.toString().getBytes(StandardCharsets.UTF_8);
				case "/v1/shields/img/" + ID + ".png" -> Files.readAllBytes(capes.resolve("shields/" + ID + ".png"));
				case "/v1/shields/anim/" + ID + ".png" -> Files.readAllBytes(capes.resolve("shields/" + ID + ".anim.png"));
				default -> null;
			};
			exchange.sendResponseHeaders(body == null ? 404 : 200, body == null ? -1 : body.length);
			if (body != null) {
				exchange.getResponseBody().write(body);
			}
			exchange.close();
		});
		server.start();
		return server;
	}

	private static void check(boolean ok, String message) {
		if (!ok) {
			throw new AssertionError("Shields: " + message);
		}
	}
}
