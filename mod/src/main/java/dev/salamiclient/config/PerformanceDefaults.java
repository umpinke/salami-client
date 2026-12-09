package dev.salamiclient.config;

import dev.salamiclient.SalamiClient;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;

import java.nio.file.Files;

/**
 * Schnelle Voreinstellungen für ganz neue Spielstände: Gibt es beim Start noch keine options.txt,
 * stellt salami-core nach dem Laden die FPS-Grenze auf „unbegrenzt“, schaltet VSync aus und spart
 * an Dingen, die viel kosten und wenig bringen. Wer schon eine options.txt hat (auch vom Launcher
 * übernommen), behält seine Einstellungen – das hier läuft nur einmal.
 *
 * Muss in onInitializeClient aufgerufen werden: Fabric startet die Mods, bevor Minecraft die
 * options.txt liest, deshalb sieht man hier noch, ob es sie schon gab.
 */
public final class PerformanceDefaults {
	/** Wert von framerateLimit, der im Spiel als „Unbegrenzt“ gilt. */
	private static final int UNLIMITED_FPS = 260;

	private PerformanceDefaults() {}

	public static void registerIfFirstStart() {
		if (Boolean.getBoolean("salami.noPerfDefaults")) return;
		if (Files.exists(FabricLoader.getInstance().getGameDir().resolve("options.txt"))) return;
		ClientLifecycleEvents.CLIENT_STARTED.register(PerformanceDefaults::apply);
	}

	private static void apply(Minecraft client) {
		try {
			Options o = client.options;
			o.framerateLimit().set(UNLIMITED_FPS);
			o.enableVsync().set(false);
			o.cloudStatus().set(CloudStatus.FAST);
			o.entityShadows().set(false);
			o.biomeBlendRadius().set(1);
			o.save();
			SalamiClient.LOG.info("Erster Start: schnelle Voreinstellungen gesetzt (FPS unbegrenzt, VSync aus)");
		} catch (RuntimeException e) {
			SalamiClient.LOG.warn("Schnelle Voreinstellungen konnten nicht gesetzt werden", e);
		}
	}
}
