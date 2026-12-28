package dev.salamiclient.capes;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Wer auf dem Server mit dem Salami Client spielt – die Tab-Liste zeigt bei ihnen das Salami-Logo
 * ({@code PlayerTabOverlayMixin}). Fragt den Cape-Server ({@code POST v1/salami/users}) für alle Einträge der Tab-Liste,
 * neue sofort, bekannte alle paar Minuten erneut. Man selbst gilt immer als Salami-Spieler.
 */
public final class SalamiUsers {
	/** Höchstens so viele UUIDs pro Anfrage (Grenze des Servers). */
	private static final int BATCH = 200;
	/** Salami-Spieler bleiben so lange bekannt, bevor erneut gefragt wird. */
	private static final long KNOWN_MS = 10 * 60_000L;
	/** Wer (noch) keiner ist, wird früher erneut gefragt – vielleicht hat er das Spiel eben erst gestartet. */
	private static final long UNKNOWN_MS = 2 * 60_000L;
	/** Abstand zwischen zwei Anfragen, auch nach Fehlern. */
	private static final long GAP_MS = 3_000L;
	private static final long ERROR_GAP_MS = 30_000L;

	private static final Set<UUID> users = new HashSet<>();
	private static final Map<UUID, Long> checkedAt = new HashMap<>();
	private static boolean inFlight;
	private static long nextAt;
	private static @Nullable ClientPacketListener connection;

	private SalamiUsers() {}

	/** Für die Tab-Liste: spielt dieser Spieler mit dem Salami Client? */
	public static boolean isUser(UUID player) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player != null && mc.player.getUUID().equals(player)) {
			return true;
		}
		return users.contains(player);
	}

	/** Jeden Client-Tick (aus {@code SalamiClient}). */
	public static void tick(Minecraft mc) {
		ClientPacketListener current = mc.getConnection();
		if (current != connection) {
			// anderer Server: alles neu fragen (Offline-Server vergeben andere UUIDs)
			connection = current;
			users.clear();
			checkedAt.clear();
			nextAt = 0;
		}
		long now = System.currentTimeMillis();
		if (current == null || inFlight || now < nextAt) {
			return;
		}
		CapeServer cs = SharedCapes.currentServer();
		if (cs == null) {
			return;
		}
		List<UUID> ask = new ArrayList<>();
		for (PlayerInfo info : current.getListedOnlinePlayers()) {
			UUID uuid = info.getProfile().id();
			Long at = checkedAt.get(uuid);
			if (at == null || now - at > (users.contains(uuid) ? KNOWN_MS : UNKNOWN_MS)) {
				ask.add(uuid);
				if (ask.size() >= BATCH) {
					break;
				}
			}
		}
		if (ask.isEmpty()) {
			nextAt = now + 1_000L;
			return;
		}
		inFlight = true;
		ClientPacketListener asked = current;
		cs.salamiUsers(ask).whenComplete((result, error) -> mc.execute(() -> {
			inFlight = false;
			long done = System.currentTimeMillis();
			nextAt = done + (error == null ? GAP_MS : ERROR_GAP_MS);
			if (error != null || connection != asked) {
				return;
			}
			for (UUID uuid : ask) {
				checkedAt.put(uuid, done);
				if (result.contains(uuid)) {
					users.add(uuid);
				} else {
					users.remove(uuid);
				}
			}
			// Wer die Tab-Liste verlassen hat, braucht keinen Eintrag mehr
			if (checkedAt.size() > 4 * BATCH) {
				Set<UUID> listed = new HashSet<>();
				for (PlayerInfo info : asked.getListedOnlinePlayers()) {
					listed.add(info.getProfile().id());
				}
				checkedAt.keySet().retainAll(listed);
				users.retainAll(listed);
			}
		}));
	}
}
