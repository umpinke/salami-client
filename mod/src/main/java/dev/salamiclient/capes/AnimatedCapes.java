package dev.salamiclient.capes;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.art.CapeDesign;
import dev.salamiclient.capes.art.CapeDesigns;
import dev.salamiclient.capes.art.CapeRaster;
import dev.salamiclient.capes.art.Rgb;
import net.minecraft.client.Minecraft;
import dev.salamiclient.render.Textures;
import net.minecraft.core.ClientAsset;
import net.minecraft.core.component.DataComponents;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Player;
import org.jetbrains.annotations.Nullable;
import org.lwjgl.system.MemoryUtil;

import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ForkJoinPool;
import java.util.concurrent.ForkJoinWorkerThread;

/**
 * Spielt die gemalten Capes ({@link CapeDesigns}) im Spiel ab.
 *
 * <p>Die Frames werden einmal im Hintergrund gemalt – erst klein, damit sofort etwas zu sehen
 * ist, dann in der gewünschten Auflösung – und kompakt im Arbeitsspeicher gehalten: 16 Bit je
 * Pixel, in Kacheln von einer Einheit des Layouts. Nur die Außenseite hat die volle Auflösung,
 * Innenseite, Kanten und Elytra sind gröber ({@link CapeRaster.Area}); Kacheln, die sich von
 * einem Frame zum nächsten nicht ändern, gibt es nur einmal. So braucht ein Cape in 4K rund 70 MB
 * statt 300.
 *
 * <p>Auf der Grafikkarte liegt je Cape eine Textur mit Verkleinerungsstufen. Ein Hintergrund-Thread
 * bereitet den nächsten Frame samt Stufen vor, der Render-Thread lädt nur noch die geänderten
 * Zeilen hoch – er rechnet selbst nichts.
 */
public final class AnimatedCapes {
	/** Breite der Textur = 64 × Scale: 16 = 1024 px, 32 = 2048 px, 64 = 4096 px („4K“). */
	public static final int SCALE_HD = 16;
	public static final int SCALE_2K = 32;
	public static final int SCALE_4K = 64;
	/** Erster, sofort fertiger Durchgang. */
	private static final int SCALE_PREVIEW = 8;
	/** Nicht mehr benutzte Capes nach dieser Zeit wieder freigeben. */
	private static final long IDLE_NANOS = 120_000_000_000L;
	/**
	 * Wird der Arbeitsspeicher für die gemalten Bilder knapp, gehen ungesehene Capes schon nach
	 * dieser Zeit. Sonst bleiben sie länger: Neu malen kostet Sekunden auf mehreren Kernen, und auf
	 * vollen Servern dreht man sich ständig von Capes weg und wieder hin.
	 */
	private static final long IDLE_TIGHT_NANOS = 20_000_000_000L;
	/** Schaut so lange niemand auf ein Cape, das gerade gemalt wird, hört der Maler auf (etwa beim Durchblättern). */
	private static final long ABANDON_NANOS = 5_000_000_000L;
	private static final long FRAME_BUDGET = Math.min(256L << 20, Runtime.getRuntime().maxMemory() / 16);
	/** Unter knapp 3 GB Arbeitsspeicher fürs Spiel bleibt es bei 2K. */
	private static final boolean SMALL_HEAP = Runtime.getRuntime().maxMemory() < 2900L << 20;
	/** Alle benutzten Einheiten des Layouts mit ihrem Bereich. */
	private static final Tile[] TILES = tiles();
	private static final int LAYOUT = CapeRaster.UNITS_W * CapeRaster.UNITS_H;

	private static final Map<String, Entry> ENTRIES = new HashMap<>();
	private static final ExecutorService PAINTER = daemon("Salami Cape Painter");
	/** Nur für den ersten kleinen Durchgang: ein neu angelegtes Cape wartet nicht, bis ein anderes in 4K fertig ist. */
	private static final ExecutorService SKETCHER = daemon("Salami Cape Sketcher");
	private static final ExecutorService PLAYER = daemon("Salami Cape Player");
	/** Malt die Zeilen eines Frames nebeneinander, lässt dem Spiel aber die Hälfte der Kerne. */
	private static final ForkJoinPool ROWS = new ForkJoinPool(Math.max(1, Math.min(6, Runtime.getRuntime().availableProcessors() / 2)),
		pool -> {
			// hinter dem Spiel anstellen: Malen darf dauern, Ruckeln nicht
			ForkJoinWorkerThread thread = ForkJoinPool.defaultForkJoinWorkerThreadFactory.newThread(pool);
			thread.setName("Salami Cape Rows " + thread.getPoolIndex());
			thread.setPriority(Thread.MIN_PRIORITY);
			return thread;
		}, null, false);
	/** 16-Bit-Farbe → Pixel, wie sie in der Textur liegen (ABGR). */
	private static final int[] ABGR = new int[1 << 16];

	static {
		for (int i = 0; i < ABGR.length; i++) {
			int rgb = CapeRaster.rgb((short) i);
			ABGR[i] = 0xFF000000 | (rgb & 0xFF) << 16 | (rgb & 0xFF00) | rgb >> 16 & 0xFF;
		}
	}

	/** Speicher war zuletzt knapp (siehe {@link #othersScale}). */
	private static boolean tight;
	/** Ob gerade jemand Elytra trägt – sonst wird ihr Teil der Textur nicht aktualisiert. */
	private static volatile boolean wingsWorn;

	private AnimatedCapes() {}

	/** Eine Einheit des Layouts; {@code index} = ihr Platz in {@link Frames#cells}. */
	private record Tile(CapeRaster.Area area, int x, int y, int index) {}

	private static Tile[] tiles() {
		java.util.List<Tile> tiles = new java.util.ArrayList<>();
		for (CapeRaster.Area area : CapeRaster.Area.values()) {
			for (int y = area.y; y < area.y + area.h; y++) {
				for (int x = area.x; x < area.x + area.w; x++) {
					if (CapeRaster.opaque(x, y)) {
						tiles.add(new Tile(area, x, y, y * CapeRaster.UNITS_W + x));
					}
				}
			}
		}
		return tiles.toArray(new Tile[0]);
	}

	/** Höchste Auflösung bis {@code scale}, die der Arbeitsspeicher des Spiels hergibt. */
	public static int limit(int scale) {
		return SMALL_HEAP ? Math.min(scale, SCALE_2K) : scale;
	}

	/** Auflösung für die Capes anderer Spieler: bis 2K, bei knappem Speicher HD. */
	public static int othersScale(int scale) {
		return Math.min(scale, tight ? SCALE_HD : SCALE_2K);
	}

	private static ExecutorService daemon(String name) {
		return Executors.newSingleThreadExecutor(task -> {
			Thread thread = new Thread(task, name);
			thread.setDaemon(true);
			thread.setPriority(Thread.MIN_PRIORITY);
			return thread;
		});
	}

	public static boolean has(String name) {
		return CapeDesigns.byName(name) != null;
	}

	/**
	 * Textur für den aktuellen Frame. Nur im Render-Thread aufrufen.
	 *
	 * @param scale    gewünschte Auflösung ({@link #SCALE_HD} …)
	 * @param animated {@code false} = Standbild
	 * @return {@code null}, solange noch nichts gemalt ist (wenige Zehntelsekunden) oder das Motiv unbekannt ist
	 */
	public static ClientAsset.@Nullable Texture texture(String name, int scale, boolean animated) {
		return texture(name, scale, animated, true);
	}

	/**
	 * Wie {@link #texture(String, int, boolean)}. Mit {@code advance = false} bleibt das Cape beim
	 * gezeigten Bild stehen: Niemand sieht es gerade (Ich-Sicht), also wird auch nichts
	 * vorbereitet oder hochgeladen. Gemalt und einmal gezeigt wird es trotzdem.
	 */
	public static ClientAsset.@Nullable Texture texture(String name, int scale, boolean animated, boolean advance) {
		Entry entry = ENTRIES.get(name);
		if (entry == null) {
			CapeDesign design = CapeDesigns.byName(name);
			if (design == null) {
				return null;
			}
			entry = new Entry(design);
			ENTRIES.put(name, entry);
		}
		return entry.texture(limit(scale), animated, advance);
	}

	/** Jeden Client-Tick: Capes freigeben, die niemand mehr trägt. */
	public static void tick() {
		if (ENTRIES.isEmpty()) {
			return;
		}
		wingsWorn = wingsWorn();
		long now = System.nanoTime();
		long bytes = frameBytes();
		// erst deutlich unter der Grenze wieder feiner malen, sonst ginge es ständig hin und her
		tight = bytes > FRAME_BUDGET || tight && bytes > FRAME_BUDGET / 2;
		long idle = bytes > FRAME_BUDGET ? IDLE_TIGHT_NANOS : IDLE_NANOS;
		for (Iterator<Entry> it = ENTRIES.values().iterator(); it.hasNext(); ) {
			Entry entry = it.next();
			if (now - entry.usedAt > idle) {
				entry.close();
				it.remove();
			} else {
				entry.endTick();
			}
		}
	}

	private static boolean wingsWorn() {
		var level = Minecraft.getInstance().level;
		if (level != null) {
			for (Player player : level.players()) {
				if (player.getItemBySlot(EquipmentSlot.CHEST).has(DataComponents.GLIDER)) {
					return true;
				}
			}
		}
		return false;
	}

	/** Arbeitsspeicher aller gemalten Frames in Bytes. */
	public static long frameBytes() {
		long sum = 0;
		for (Entry entry : ENTRIES.values()) {
			Frames frames = entry.frames;
			if (frames != null) {
				sum += frames.bytes;
			}
		}
		return sum;
	}

	/** Für Tests: Arbeitsspeicher der Frames eines Capes in Bytes. */
	public static long frameBytes(String name) {
		Entry entry = ENTRIES.get(name);
		Frames frames = entry == null ? null : entry.frames;
		return frames == null ? 0 : frames.bytes;
	}

	/** Für Tests: Auflösung, in der das Cape gerade gezeigt wird (0 = noch nichts), und der sichtbare Frame. */
	public static int shownScale(String name) {
		Entry entry = ENTRIES.get(name);
		return entry == null || entry.screen == null ? 0 : entry.screen.frames.scale;
	}

	public static int shownFrame(String name) {
		Entry entry = ENTRIES.get(name);
		return entry == null || entry.screen == null ? -1 : entry.screen.shown;
	}

	/** Für Tests: Zeit anhalten und einen bestimmten Frame zeigen ({@code -1} = wieder laufen lassen). */
	public static void freeze(int frame) {
		frozen = frame;
	}

	private static volatile int frozen = -1;

	/**
	 * Für den Leistungstest: {Uploads, ms je Upload (Render-Thread), ms je Frame-Schreiben
	 * (Hintergrund), ms fürs letzte Malen, KB je Upload}; setzt die Zähler zurück.
	 */
	public static double[] takeStats() {
		double[] stats = {uploads, uploads == 0 ? 0 : uploadNanos / 1e6 / uploads, fills == 0 ? 0 : fillNanos / 1e6 / fills, paintMillis,
			uploads == 0 ? 0 : uploadBytes / 1024.0 / uploads};
		uploads = 0;
		uploadNanos = 0;
		uploadBytes = 0;
		fills = 0;
		fillNanos = 0;
		return stats;
	}

	private static volatile int uploads;
	private static volatile long uploadNanos;
	private static volatile long uploadBytes;
	private static volatile int fills;
	private static volatile long fillNanos;
	private static volatile long paintMillis;

	/**
	 * Fertig gemalte Frames einer Auflösung: je Frame und Einheit des Layouts eine Kachel (unbenutzte
	 * {@code null}); gleiche Kacheln aufeinanderfolgender Frames sind dasselbe Array.
	 */
	private record Frames(CapeDesign design, int scale, boolean animated, short[][][] cells, long bytes) {}

	private static final class Entry {
		private final CapeDesign design;
		/** Zuletzt fertig gemalt (vom Maler-Thread gesetzt). */
		private volatile Frames frames;
		private volatile boolean painting;
		/** Größte Auflösung, in der zu groß für den Arbeitsspeicher war. */
		private volatile int tooBig = Integer.MAX_VALUE;
		private Screen screen;
		private Screen incoming;
		private volatile long usedAt = System.nanoTime();
		/** Größter Wunsch in diesem Tick (mehrere Spieler können dasselbe Cape tragen). */
		private int wantScale;
		private int wantNext;
		private boolean wantAnimated;

		Entry(CapeDesign design) {
			this.design = design;
		}

		void endTick() {
			if (wantNext > 0) {
				wantScale = wantNext;
				wantNext = 0;
			}
		}

		ClientAsset.@Nullable Texture texture(int scale, boolean animated, boolean advance) {
			usedAt = System.nanoTime();
			wantNext = Math.max(wantNext, scale);
			wantAnimated = animated;
			if (wantScale == 0) {
				wantScale = scale;
			}
			Frames ready = frames;
			int goal = Math.min(wantScale, tooBig);
			if (goal <= 0) {
				return null;
			}
			if (!painting && (ready == null || ready.scale != goal || ready.animated != animated)) {
				painting = true;
				// in Stufen: sofort klein, vor 4K noch 2K (ein Viertel der Zeit)
				int next = ready == null ? Math.min(goal, SCALE_PREVIEW) : ready.scale < SCALE_2K ? Math.min(goal, SCALE_2K) : goal;
				(next <= SCALE_PREVIEW ? SKETCHER : PAINTER).execute(() -> paint(next, animated));
			}
			if (ready == null) {
				return null;
			}
			Screen target = incoming != null ? incoming : screen;
			if (target == null || target.frames != ready) {
				if (incoming != null) {
					incoming.close();
				}
				incoming = target = new Screen(ready);
			}
			int count = ready.cells.length;
			int frozenAt = frozen;
			int wanted = count == 1 ? 0
				: frozenAt >= 0 ? frozenAt % count
				: (int) (System.currentTimeMillis() / design.frameMs % count);
			if (target.ready) {
				target.upload();
				if (target == incoming) {
					if (screen != null) {
						screen.close();
					}
					screen = incoming;
					incoming = null;
				}
			}
			// ungesehen: beim gezeigten Bild bleiben (ein Wechsel der Auflösung läuft trotzdem durch)
			boolean hold = !advance && target == screen && target.shown >= 0;
			if (!hold && !target.busy && !target.ready && target.shown != wanted) {
				target.busy = true;
				Screen fill = target;
				PLAYER.execute(() -> fill.fill(wanted, wingsWorn));
			}
			return screen == null ? null : screen.asset;
		}

		/** Maler-Thread. */
		private void paint(int scale, boolean animated) {
			try {
				int count = animated ? design.frames : 1;
				short[][][] cells = new short[count][LAYOUT][];
				long bytes = 0;
				long start = System.nanoTime();
				for (int f = 0; f < count; f++) {
					if (scale > SCALE_PREVIEW && System.nanoTime() - usedAt > ABANDON_NANOS) {
						return;
					}
					// Standbild: nicht Frame 0, dort sind Glanzstreifen und Blitze gerade außer Sicht
					int frame = animated ? f : design.frames / 3;
					double[] pre = CapeRaster.prepare(design, frame);
					short[][] now = cells[f];
					short[][] before = f > 0 ? cells[f - 1] : null;
					ROWS.submit(() -> Arrays.stream(TILES).parallel().forEach(tile -> {
						int size = tile.area.scale(scale);
						short[] out = new short[size * size];
						CapeRaster.renderCell(design, size, frame, pre, tile.x, tile.y, out, new Rgb());
						short[] old = before == null ? null : before[tile.index];
						now[tile.index] = Arrays.equals(old, out) ? old : out;
					})).join();
					for (int i = 0; i < TILES.length; i++) {
						short[] cell = now[TILES[i].index];
						// die schmalen Kanten der Flügel sind einfarbig: eine Kachel für alle
						if (i > 0 && TILES[i].area == TILES[i - 1].area && Arrays.equals(cell, now[TILES[i - 1].index])) {
							now[TILES[i].index] = now[TILES[i - 1].index];
						} else if (before == null || cell != before[TILES[i].index]) {
							bytes += cell.length * 2L;
						}
					}
				}
				frames = new Frames(design, scale, animated, cells, bytes);
				paintMillis = (System.nanoTime() - start) / 1_000_000;
				SalamiClient.LOG.debug("Cape {} gemalt: {} px breit, {} Frames, {} MB, {} ms", design.name, 64 * scale, count, bytes >> 20,
					(System.nanoTime() - start) / 1_000_000);
			} catch (Throwable e) {
				if (outOfMemory(e)) {
					// zu wenig Arbeitsspeicher für diese Auflösung: bei der bisherigen bleiben
					tooBig = scale / 2;
					SalamiClient.LOG.warn("Cape {}: zu wenig Arbeitsspeicher für {} px, bleibe bei {} px", design.name, 64 * scale, 64 * tooBig);
				} else {
					tooBig = 0;
					SalamiClient.LOG.warn("Cape {} konnte nicht gemalt werden", design.name, e);
				}
			} finally {
				painting = false;
			}
		}

		private static boolean outOfMemory(Throwable e) {
			for (Throwable cause = e; cause != null; cause = cause.getCause()) {
				if (cause instanceof OutOfMemoryError) {
					return true;
				}
			}
			return false;
		}

		void close() {
			if (incoming != null) {
				incoming.close();
			}
			if (screen != null) {
				screen.close();
			}
			incoming = screen = null;
			frames = null;
		}
	}

	/**
	 * Die Textur eines Capes in einer Auflösung samt Zwischenspeicher für den benutzten Ausschnitt:
	 * der Spieler-Thread schreibt den nächsten Frame hinein, der Render-Thread lädt ihn hoch.
	 */
	private static final class Screen {
		private static int serial;

		private final Frames frames;
		private final Identifier id;
		private final ClientAsset.Texture asset;
		private final int scale;
		private final Part[] parts;
		/** Alle Bereiche in allen Stufen als RGBA; durchsichtige Stellen bleiben für immer 0. Nur unter {@code synchronized} benutzen. */
		private ByteBuffer buffer;
		/** Welche Kachel gerade im Zwischenspeicher steht. */
		private final short[][] have = new short[LAYOUT][];
		/** Frame in der Textur. */
		private int shown = -1;
		private volatile int filled = -1;
		private volatile boolean busy;
		private volatile boolean ready;

		Screen(Frames frames) {
			this.frames = frames;
			scale = frames.scale;
			id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "cape/" + frames.design.name + "/" + serial++);
			// bis hinunter zu einem Pixel je Einheit: kleiner gerechnet liefen die Bereiche ineinander
			int levels = Integer.numberOfTrailingZeros(scale) + 1;
			String name = frames.design.name;
			Textures.registerEmpty(id, () -> "salami cape " + name, CapeRaster.LAYOUT_W * scale, CapeRaster.LAYOUT_H * scale, levels);
			asset = new ClientAsset.ResourceTexture(id, id);
			CapeRaster.Area[] areas = CapeRaster.Area.values();
			parts = new Part[areas.length];
			int size = 0;
			for (int i = 0; i < areas.length; i++) {
				parts[i] = new Part(areas[i], scale, levels, size);
				size = parts[i].end;
			}
			buffer = MemoryUtil.memCalloc(size);
		}

		/** Spieler-Thread: Frame in den Zwischenspeicher schreiben, nur geänderte Kacheln. */
		synchronized void fill(int frame, boolean wings) {
			try {
				if (buffer == null) {
					return;
				}
				long start = System.nanoTime();
				long base = MemoryUtil.memAddress(buffer);
				for (Part part : parts) {
					// Elytra trägt gerade niemand: ihr Teil bleibt beim zuletzt gezeigten Bild
					if (filled < 0 || wings || !part.area.elytra()) {
						part.fill(base, frames.cells[frame], have);
					}
				}
				fillNanos += System.nanoTime() - start;
				fills++;
				filled = frame;
				ready = true;
			} finally {
				busy = false;
			}
		}

		/** Render-Thread: geschriebenen Frame in die Textur laden – nur die geänderten Zeilen je Bereich. */
		synchronized void upload() {
			if (buffer == null) {
				return;
			}
			long start = System.nanoTime();
			for (Part part : parts) {
				uploadBytes += part.upload(id, buffer);
			}
			uploadNanos += System.nanoTime() - start;
			uploads++;
			shown = filled;
			ready = false;
		}

		void close() {
			synchronized (this) {
				if (buffer != null) {
					MemoryUtil.memFree(buffer);
					buffer = null;
				}
			}
			Textures.release(id);
		}
	}

	/**
	 * Ein Bereich des Capes im Zwischenspeicher, je Verkleinerungsstufe lückenlos hintereinander –
	 * so lassen sich ganze Zeilen ohne Umkopieren hochladen.
	 */
	private static final class Part {
		private static final int LOW = 0x00FF00FF;

		private final CapeRaster.Area area;
		private final int scale;
		/** Auflösung der Kacheln; gröbere als die Textur werden beim Schreiben weich vergrößert. */
		private final int source;
		/** Anfang jeder Stufe im Zwischenspeicher. */
		private final int[] offsets;
		private final int end;
		/** Eine Kachel samt einem Pixel Rand von den Nachbarn, zum Vergrößern. */
		private final int[] padded;
		/** Geänderte Reihen von Einheiten, die noch nicht hochgeladen sind. */
		private int dirtyFrom = Integer.MAX_VALUE;
		private int dirtyTo = -1;

		Part(CapeRaster.Area area, int scale, int levels, int offset) {
			this.area = area;
			this.scale = scale;
			source = area.scale(scale);
			offsets = new int[levels];
			for (int level = 0; level < levels; level++) {
				offsets[level] = offset;
				int size = scale >> level;
				offset += area.w * size * area.h * size * 4;
			}
			end = offset;
			padded = source < scale ? new int[(source + 2) * (source + 2)] : null;
		}

		private static int index(int cx, int cy) {
			return cy * CapeRaster.UNITS_W + cx;
		}

		void fill(long base, short[][] cells, short[][] have) {
			int from = Integer.MAX_VALUE;
			int to = -1;
			for (int cy = 0; cy < area.h; cy++) {
				for (int cx = 0; cx < area.w; cx++) {
					int i = index(area.x + cx, area.y + cy);
					if (cells[i] != have[i]) {
						from = Math.min(from, cy);
						to = cy;
					}
				}
			}
			if (to < 0) {
				return;
			}
			boolean enlarge = padded != null;
			if (enlarge) {
				// die Ränder jeder Kachel hängen von den Nachbarn ab: immer den ganzen Bereich
				from = 0;
				to = area.h - 1;
			}
			for (int cy = from; cy <= to; cy++) {
				for (int cx = 0; cx < area.w; cx++) {
					int i = index(area.x + cx, area.y + cy);
					short[] cell = cells[i];
					if (cell == null || !enlarge && cell == have[i]) {
						continue;
					}
					if (enlarge) {
						enlarge(base, cells, cell, cx, cy);
					} else {
						copy(base, cell, cx, cy);
					}
					shrink(base, cx, cy);
				}
			}
			for (int cy = from; cy <= to; cy++) {
				for (int cx = 0; cx < area.w; cx++) {
					int i = index(area.x + cx, area.y + cy);
					have[i] = cells[i];
				}
			}
			dirtyFrom = Math.min(dirtyFrom, from);
			dirtyTo = Math.max(dirtyTo, to);
		}

		private void copy(long base, short[] cell, int cx, int cy) {
			int from = 0;
			for (int y = 0; y < scale; y++) {
				long at = base + offsets[0] + ((long) (cy * scale + y) * area.w * scale + cx * scale) * 4;
				for (int x = 0; x < scale; x++) {
					MemoryUtil.memPutInt(at + x * 4L, ABGR[cell[from++] & 0xFFFF]);
				}
			}
		}

		/** Gröbere Kachel weich auf die Auflösung der Textur vergrößern. */
		private void enlarge(long base, short[][] cells, short[] cell, int cx, int cy) {
			int s = source;
			int row = s + 2;
			for (int y = -1; y <= s; y++) {
				for (int x = -1; x <= s; x++) {
					boolean inside = x >= 0 && y >= 0 && x < s && y < s;
					padded[(y + 1) * row + x + 1] = ABGR[(inside ? cell[y * s + x] : neighbour(cells, cell, cx, cy, x, y)) & 0xFFFF];
				}
			}
			int k = scale / s;
			int unit = 2 * k;
			int shift = 2 * Integer.numberOfTrailingZeros(unit);
			for (int y = 0; y < scale; y++) {
				int ny = 2 * y + 1 + k;
				int py = ny / unit * row;
				int wy = ny % unit;
				long at = base + offsets[0] + ((long) (cy * scale + y) * area.w * scale + cx * scale) * 4;
				for (int x = 0; x < scale; x++) {
					int nx = 2 * x + 1 + k;
					int o = py + nx / unit;
					int wx = nx % unit;
					int a = padded[o];
					int b = padded[o + 1];
					int c = padded[o + row];
					int d = padded[o + row + 1];
					int wa = (unit - wx) * (unit - wy);
					int wb = wx * (unit - wy);
					int wc = (unit - wx) * wy;
					int wd = wx * wy;
					long low = (long) (a & LOW) * wa + (long) (b & LOW) * wb + (long) (c & LOW) * wc + (long) (d & LOW) * wd;
					int green = (a >> 8 & 0xFF) * wa + (b >> 8 & 0xFF) * wb + (c >> 8 & 0xFF) * wc + (d >> 8 & 0xFF) * wd;
					MemoryUtil.memPutInt(at + x * 4L, 0xFF000000 | (int) (low >>> shift) & LOW | green >>> shift << 8);
				}
			}
		}

		/** Pixel neben der Kachel: aus der Nachbareinheit desselben Bereichs, sonst der eigene am Rand. */
		private short neighbour(short[][] cells, short[] cell, int cx, int cy, int x, int y) {
			int s = source;
			int dx = x < 0 ? -1 : x >= s ? 1 : 0;
			int dy = y < 0 ? -1 : y >= s ? 1 : 0;
			if (cx + dx >= 0 && cy + dy >= 0 && cx + dx < area.w && cy + dy < area.h) {
				short[] next = cells[index(area.x + cx + dx, area.y + cy + dy)];
				if (next != null) {
					return next[(y - dy * s) * s + x - dx * s];
				}
			}
			return cell[Math.max(0, Math.min(s - 1, y)) * s + Math.max(0, Math.min(s - 1, x))];
		}

		/** Verkleinerungsstufen einer Einheit: je vier Pixel werden einer. */
		private void shrink(long base, int cx, int cy) {
			for (int level = 1; level < offsets.length; level++) {
				int size = scale >> level;
				int above = size * 2;
				long wide = (long) area.w * above * 4;
				for (int y = 0; y < size; y++) {
					long from = base + offsets[level - 1] + (cy * above + y * 2) * wide + cx * above * 4L;
					long to = base + offsets[level] + ((long) (cy * size + y) * area.w * size + cx * size) * 4;
					for (int x = 0; x < size; x++) {
						int a = MemoryUtil.memGetInt(from + x * 8L);
						int b = MemoryUtil.memGetInt(from + x * 8L + 4);
						int c = MemoryUtil.memGetInt(from + wide + x * 8L);
						int d = MemoryUtil.memGetInt(from + wide + x * 8L + 4);
						int low = (a & LOW) + (b & LOW) + (c & LOW) + (d & LOW) + 0x00020002 >>> 2 & LOW;
						int high = (a >>> 8 & LOW) + (b >>> 8 & LOW) + (c >>> 8 & LOW) + (d >>> 8 & LOW) + 0x00020002 >>> 2 & LOW;
						MemoryUtil.memPutInt(to + x * 4L, high << 8 | low);
					}
				}
			}
		}

		/** Geänderte Reihen in allen Stufen hochladen; liefert die Menge in Bytes. */
		long upload(Identifier id, ByteBuffer buffer) {
			if (dirtyTo < dirtyFrom) {
				return 0;
			}
			long sum = 0;
			int rows = dirtyTo - dirtyFrom + 1;
			for (int level = 0; level < offsets.length; level++) {
				int size = scale >> level;
				int width = area.w * size;
				int bytes = width * rows * size * 4;
				Textures.write(id, MemoryUtil.memSlice(buffer, offsets[level] + dirtyFrom * size * width * 4, bytes),
					level, area.x * size, (area.y + dirtyFrom) * size, width, rows * size);
				sum += bytes;
			}
			dirtyFrom = Integer.MAX_VALUE;
			dirtyTo = -1;
			return sum;
		}
	}
}
