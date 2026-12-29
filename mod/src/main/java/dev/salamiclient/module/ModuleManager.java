package dev.salamiclient.module;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.render.BoxRender;
import dev.salamiclient.render.WorldContext;
import dev.salamiclient.util.Chat;
import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.util.Keys;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.entity.Entity;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Registriert alle Module, schaltet sie um und verteilt
 * Tick-/HUD-Aufrufe ausschließlich an aktive Module.
 */
public final class ModuleManager {
	private final Map<String, Module> byId = new LinkedHashMap<>();
	private final Map<Class<?>, Module> byClass = new LinkedHashMap<>();
	/** Gecachte Liste aktiver Module; wird nur beim Umschalten neu gebaut. */
	private List<Module> active = List.of();
	/** Tasten, die im letzten Tick gedrückt waren (Flankenerkennung für Modul-Keybinds). */
	private final Set<Integer> keysDownLastTick = new HashSet<>();
	private Runnable changeListener = () -> {};
	/** Gemessene Zeit der Module (für den Benchmark-Test und zur Fehlersuche). */
	private long hudNanos;
	private long hudFrames;
	private long tickNanos;
	private long tickCount;
	private long worldNanos;
	private long worldFrames;
	/** Zeit pro Modul in ns {HUD, Welt, Tick}; nur im Benchmark an, sonst {@code null}. */
	private Map<Module, long[]> profile;

	public <M extends Module> M register(M module) {
		if (byId.putIfAbsent(module.id(), module) != null) {
			throw new IllegalStateException("Duplicate module id: " + module.id());
		}
		byClass.put(module.getClass(), module);
		module.bindChangeHook(() -> changeListener.run());
		return module;
	}

	public void setChangeListener(Runnable listener) {
		this.changeListener = listener;
	}

	// --- Abfragen ---

	public List<Module> all() {
		return Collections.unmodifiableList(new ArrayList<>(byId.values()));
	}

	public List<Module> byCategory(Category category) {
		List<Module> result = new ArrayList<>();
		for (Module module : byId.values()) {
			if (module.category() == category) {
				result.add(module);
			}
		}
		return result;
	}

	public Optional<Module> get(String id) {
		return Optional.ofNullable(byId.get(id));
	}

	public <M extends Module> M get(Class<M> type) {
		Module module = byClass.get(type);
		if (module == null) {
			throw new IllegalArgumentException("Module not registered: " + type.getSimpleName());
		}
		return type.cast(module);
	}

	// --- Umschalten ---

	/**
	 * Schaltet ein Modul an/aus.
	 *
	 * @return {@code true}, wenn der gewünschte Zustand jetzt gilt
	 */
	public boolean setEnabled(Module module, boolean enabled) {
		if (module.isEnabled() == enabled) {
			return true;
		}
		applySafely(module, enabled);
		rebuildActive();
		changeListener.run();
		return true;
	}

	public boolean toggle(Module module) {
		return setEnabled(module, !module.isEnabled());
	}

	/** Setzt den Zustand ohne Rückmeldung an die Config – nur für das Laden der Config. */
	public void restoreState(Module module, boolean enabled) {
		applySafely(module, enabled);
		rebuildActive();
	}

	// --- Laufzeit ---

	public void tick(Minecraft client) {
		if (client.player == null || client.level == null) {
			keysDownLastTick.clear();
			return;
		}
		if (client.screen == null) {
			handleKeybinds(client);
		}
		long start = System.nanoTime();
		for (Module module : active) {
			long moduleStart = profile != null ? System.nanoTime() : 0L;
			try {
				module.onTick();
			} catch (Throwable t) {
				crash(module, "tick", t);
			}
			record(module, 2, moduleStart);
		}
		tickNanos += System.nanoTime() - start;
		tickCount++;
	}

	public void renderHud(GuiGraphics graphics, DeltaTracker delta) {
		long start = System.nanoTime();
		// Während der F3-Anzeige keine Salami-HUD-Elemente darüber (Anzeigen an Spielern bleiben).
		// Nicht showDebugScreen(): seit 1.21.9 ist das auch wahr, wenn nur ein einzelner Debug-Eintrag
		// dauerhaft eingeblendet ist (z. B. FPS „immer anzeigen“) – dann war das ganze Salami-HUD weg.
		//? if >=1.21.11 {
		boolean debugScreen = Minecraft.getInstance().debugEntries.isOverlayVisible();
		//?} else
		/*boolean debugScreen = Minecraft.getInstance().debugEntries.isF3Visible();*/
		for (Module module : active) {
			if (debugScreen && module instanceof HudModule hud && hud.hidesInF3()) {
				continue;
			}
			if (module instanceof HudModule hud && SalamiWindow.covers(hud, graphics.guiWidth(), graphics.guiHeight())) {
				continue;
			}
			long moduleStart = profile != null ? System.nanoTime() : 0L;
			try {
				module.onHud(graphics, delta);
			} catch (Throwable t) {
				crash(module, "hud", t);
			}
			record(module, 0, moduleStart);
		}
		hudNanos += System.nanoTime() - start;
		hudFrames++;
	}

	/** Vor jedem Angriff (siehe {@link AttackListener}). */
	public void beforeAttack(Entity target) {
		for (Module module : active) {
			if (module instanceof AttackListener listener) {
				try {
					listener.beforeAttack(target);
				} catch (Throwable t) {
					crash(module, "attack", t);
				}
			}
		}
	}

	/** Weltrendering (siehe {@link WorldRenderListener}). */
	public void renderWorld(WorldContext context) {
		long start = System.nanoTime();
		renderWorldListeners(context, false);
		worldNanos += System.nanoTime() - start;
		worldFrames++;
	}

	/** Feste Figuren, früher im selben Bild als {@link #renderWorld} (siehe {@link WorldRenderListener#solid}). */
	public void renderSolids(WorldContext context) {
		long start = System.nanoTime();
		renderWorldListeners(context, true);
		BoxRender.flush(context);
		worldNanos += System.nanoTime() - start;
	}

	private void renderWorldListeners(WorldContext context, boolean solid) {
		for (Module module : active) {
			if (module instanceof WorldRenderListener listener && listener.solid() == solid) {
				long moduleStart = profile != null ? System.nanoTime() : 0L;
				try {
					listener.renderWorld(context);
				} catch (Throwable t) {
					crash(module, "render", t);
				}
				record(module, 1, moduleStart);
			}
		}
	}

	// --- Messung ---

	/** Setzt die Zeitmessung zurück. */
	public void resetTimings() {
		hudNanos = hudFrames = tickNanos = tickCount = worldNanos = worldFrames = 0;
		if (profile != null) {
			profile.clear();
		}
	}

	/** Zeit pro Modul mitschreiben (Benchmark); kostet sonst nichts. */
	public void setProfiling(boolean on) {
		profile = on ? new HashMap<>() : null;
	}

	/** Gemessene Zeit pro Modul seit {@link #resetTimings()} in ns: {HUD, Welt, Tick}. */
	public Map<Module, long[]> profile() {
		return profile == null ? Map.of() : Collections.unmodifiableMap(profile);
	}

	/** Anzahl der Aufrufe seit {@link #resetTimings()}: {HUD-Frames, Welt-Frames, Ticks}. */
	public long[] profileCounts() {
		return new long[] {hudFrames, worldFrames, tickCount};
	}

	private void record(Module module, int slot, long start) {
		if (profile != null) {
			profile.computeIfAbsent(module, m -> new long[3])[slot] += System.nanoTime() - start;
		}
	}

	/** Durchschnittliche Zeit pro Frame im HUD aller Module (ms). */
	public double averageHudMillis() {
		return hudFrames == 0 ? 0 : hudNanos / 1_000_000.0 / hudFrames;
	}

	/** Durchschnittliche Zeit pro Frame beim Zeichnen in die Welt (ms). */
	public double averageWorldMillis() {
		return worldFrames == 0 ? 0 : worldNanos / 1_000_000.0 / worldFrames;
	}

	/** Durchschnittliche Zeit pro Client-Tick aller Module (ms). */
	public double averageTickMillis() {
		return tickCount == 0 ? 0 : tickNanos / 1_000_000.0 / tickCount;
	}

	private void handleKeybinds(Minecraft client) {
		Set<Integer> downNow = new HashSet<>();
		for (Module module : byId.values()) {
			int key = module.keybind.key();
			if (!module.keybind.isBound()) {
				continue;
			}
			if (Keys.isDown(key)) {
				downNow.add(key);
				if (!keysDownLastTick.contains(key)) {
					toggle(module);
				}
			}
		}
		keysDownLastTick.clear();
		keysDownLastTick.addAll(downNow);
	}

	private void applySafely(Module module, boolean enabled) {
		try {
			module.applyEnabled(enabled);
		} catch (Throwable t) {
			SalamiClient.LOG.error("Module '{}' failed to {}", module.id(), enabled ? "enable" : "disable", t);
		}
	}

	/** Ein fehlerhaftes Modul wird abgeschaltet, statt das Spiel abstürzen zu lassen. */
	private void crash(Module module, String phase, Throwable t) {
		SalamiClient.LOG.error("Module '{}' threw in {} – disabling it", module.id(), phase, t);
		applySafely(module, false);
		rebuildActive();
		Chat.warn("salami.module.crashed", Chat.translated(module.translationKey()));
	}

	private void rebuildActive() {
		List<Module> list = new ArrayList<>();
		for (Module module : byId.values()) {
			if (module.isEnabled()) {
				list.add(module);
			}
		}
		active = List.copyOf(list);
	}
}
