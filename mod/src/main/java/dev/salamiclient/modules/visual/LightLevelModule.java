package dev.salamiclient.modules.visual;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.WorldRenderListener;
import dev.salamiclient.render.WorldContext;
import dev.salamiclient.render.WorldLines;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.level.NaturalSpawner;
import net.minecraft.world.level.biome.Biomes;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;
import org.joml.Vector3fc;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Light Level: markiert Blöcke, auf denen Monster spawnen können. Rot = auch tagsüber, Gelb = nur
 * nachts. Geprüft wird wie im Spiel selbst: fester Boden, Platz für Füße und Kopf, kein Blocklicht
 * (im Nether zählt das Licht nicht – dort spawnen Piglins bei jeder Helligkeit).
 *
 * <p>Ein Suchdurchlauf ist auf eine halbe Sekunde verteilt (pro Tick nur ein paar Spalten), damit
 * kein einzelner Tick ruckelt. Sind es mehr Stellen, als gezeichnet werden, bleiben die nächsten.
 */
public final class LightLevelModule extends Module implements WorldRenderListener {
	public enum Style {
		CROSS,
		FRAME
	}

	/** So viele Markierungen werden höchstens gezeichnet (die nächsten zuerst). */
	private static final int MAX_MARKS = 3000;
	/** So viele merkt sich ein Durchlauf höchstens, bevor er sortiert. */
	private static final int MAX_FOUND = 16000;
	private static final int SCAN_TICKS = 10;
	/** Blöcke über dem Spieler; nach unten reicht die Suche so weit wie zur Seite (mindestens 8). */
	private static final int UP = 6;

	private final NumberSetting range = add(new NumberSetting("range", 12, 4, 24, 1));
	private final ModeSetting<Style> style = add(new ModeSetting<>("style", Style.CROSS));
	private final ColorSetting darkColor = add(new ColorSetting("color_dark", 0xFFFF3B3B));
	private final ColorSetting nightColor = add(new ColorSetting("color_night", 0xFFFFD23B));

	/** Eine Stelle: Block und Höhe der Markierung (über einer Schneeschicht statt darunter). */
	private record Mark(int x, int y, int z, float top, boolean alwaysDark) {}

	private List<Mark> marks = List.of();
	private List<Mark> pending = new ArrayList<>();
	/** Mitte des laufenden Durchlaufs; {@code null} = nächster Tick beginnt einen neuen. */
	private BlockPos scanCenter;
	private int scanX;

	public LightLevelModule() {
		super("light_level", Category.VISUAL);
	}

	@Override
	protected void onEnable() {
		scanCenter = null;
	}

	@Override
	protected void onDisable() {
		marks = List.of();
		pending = new ArrayList<>();
		scanCenter = null;
	}

	@Override
	public void onTick() {
		int r = range.intValue();
		if (scanCenter == null) {
			scanCenter = mc().player.blockPosition();
			scanX = -r;
			pending = new ArrayList<>();
		}
		int columnsPerTick = (2 * r + 1 + SCAN_TICKS - 1) / SCAN_TICKS;
		for (int i = 0; i < columnsPerTick && scanX <= r; i++, scanX++) {
			scanColumn(scanX, r);
		}
		if (scanX > r) {
			marks = nearest(pending, scanCenter);
			scanCenter = null;
		}
	}

	/** Zu viele Stellen: die nächsten behalten – sonst fehlte eine ganze Himmelsrichtung. */
	private static List<Mark> nearest(List<Mark> found, BlockPos center) {
		if (found.size() <= MAX_MARKS) {
			return found;
		}
		int cx = center.getX();
		int cy = center.getY();
		int cz = center.getZ();
		found.sort(Comparator.comparingInt(m -> (m.x() - cx) * (m.x() - cx) + (m.y() - cy) * (m.y() - cy) + (m.z() - cz) * (m.z() - cz)));
		return new ArrayList<>(found.subList(0, MAX_MARKS));
	}

	private final BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
	private final BlockPos.MutableBlockPos other = new BlockPos.MutableBlockPos();

	private void scanColumn(int dx, int r) {
		ClientLevel level = mc().level;
		// Im Nether (Grenze 15) spielt das Blocklicht keine Rolle, sonst muss es 0 sein
		int lightLimit = level.dimensionType().monsterSpawnBlockLightLimit();
		int x = scanCenter.getX() + dx;
		int top = scanCenter.getY() + UP;
		int bottom = scanCenter.getY() - Math.max(8, r);
		for (int dz = -r; dz <= r && pending.size() < MAX_FOUND; dz++) {
			int z = scanCenter.getZ() + dz;
			// von oben nach unten: jeder Block wird nur einmal gelesen (Kopf, Füße, Boden rücken nach)
			BlockState head = level.getBlockState(pos.set(x, top + 1, z));
			BlockState feet = level.getBlockState(pos.set(x, top, z));
			for (int y = top; y >= bottom; y--) {
				BlockState floor = level.getBlockState(pos.set(x, y - 1, z));
				if (!floor.isAir() && spawnable(level, x, y, z, floor, feet, head, lightLimit)) {
					pos.set(x, y, z);
					VoxelShape shape = feet.isAir() ? null : feet.getShape(level, pos);
					float height = shape == null || shape.isEmpty() ? 0f : (float) Math.min(1.0, shape.max(Direction.Axis.Y));
					boolean alwaysDark = lightLimit >= 15 || level.getBrightness(LightLayer.SKY, pos) < 8;
					pending.add(new Mark(x, y, z, y + height + 0.02f, alwaysDark));
				}
				head = feet;
				feet = floor;
			}
		}
	}

	/** Die Regeln des Spiels für Monster am Boden (Zombie als Beispiel), ohne den Zufall. */
	private boolean spawnable(ClientLevel level, int x, int y, int z, BlockState floor, BlockState feet, BlockState head, int lightLimit) {
		//? if >=26.2 {
		/*EntityType<?> zombie = net.minecraft.world.entity.EntityTypes.ZOMBIE;
		*///?} else
		EntityType<?> zombie = EntityType.ZOMBIE;
		pos.set(x, y, z);
		if (!emptyFor(level, pos, feet, zombie)) {
			return false;
		}
		if (!emptyFor(level, other.set(x, y + 1, z), head, zombie)) {
			return false;
		}
		if (!floor.isValidSpawn(level, other.set(x, y - 1, z), zombie)) {
			return false;
		}
		if (lightLimit < 15 && level.getBrightness(LightLayer.BLOCK, pos) > lightLimit) {
			return false;
		}
		// Pilzinseln und das Tiefe Dunkel haben keine Monster (die Spawn-Listen selbst kennt nur der Server)
		var biome = level.getBiome(pos);
		return !biome.is(Biomes.MUSHROOM_FIELDS) && !biome.is(Biomes.DEEP_DARK);
	}

	/** Platz für ein Monster: nichts, woran es anstößt, kein Wasser, keine Schiene, kein Feuer … */
	private static boolean emptyFor(ClientLevel level, BlockPos at, BlockState state, EntityType<?> type) {
		if (state.isAir()) {
			return true;
		}
		return state.getCollisionShape(level, at).isEmpty()
			&& NaturalSpawner.isValidEmptySpawnBlock(level, at, state, state.getFluidState(), type);
	}

	/** Für Tests: 0 = nicht markiert, 1 = nur nachts, 2 = immer. */
	public int markAt(int x, int y, int z) {
		for (Mark mark : marks) {
			if (mark.x() == x && mark.y() == y && mark.z() == z) {
				return mark.alwaysDark() ? 2 : 1;
			}
		}
		return 0;
	}

	/** Für Tests: Zahl der gefundenen Markierungen. */
	public int markCount() {
		return marks.size();
	}

	/** Für Tests: wie viele davon im letzten Frame wirklich gezeichnet wurden (im Sichtkegel lagen). */
	public int drawnCount() {
		return drawn;
	}

	private volatile int drawn;

	/**
	 * Direkt in einen Linienpuffer – ohne Form-Berechnung und ohne Objekte pro Linie (bei Tausenden
	 * Markierungen spürbar schneller). Markierungen außerhalb des Sichtkegels werden gar nicht erst
	 * gezeichnet (auf freier Fläche und geradeaus geschaut gut die Hälfte, siehe SalamiFpsGameTest).
	 */
	@Override
	public void renderWorld(WorldContext context) {
		if (marks.isEmpty()) {
			return;
		}
		RenderType type = WorldLines.VISIBLE;
		Vec3 cam = mc().gameRenderer.getMainCamera().position();
		Vector3fc look = WorldLines.cameraForward();
		float lx = look.x();
		float ly = look.y();
		float lz = look.z();
		int dark = darkColor.argb();
		int night = nightColor.argb();
		boolean cross = style.get() == Style.CROSS;
		float inset = cross ? 0.15f : 0.2f;
		float diagonal = 0.70710678f;
		float cone = ZoomModule.viewConeCos();
		List<Mark> snapshot = marks; // ab 26.2 erst später im Frame gezeichnet; die Liste wird nur ersetzt, nie geändert
		WorldLines.lines(context, type, 2f, (lines, pose) -> {
			int count = 0;
			for (Mark mark : snapshot) {
				float x0 = (float) (mark.x() + inset - cam.x);
				float x1 = (float) (mark.x() + 1 - inset - cam.x);
				float y = (float) (mark.top() - cam.y);
				float z0 = (float) (mark.z() + inset - cam.z);
				float z1 = (float) (mark.z() + 1 - inset - cam.z);
				// sicher außerhalb des Bildes (Kegel bis in die Bildecken, einen Block Rand um die Markierung)
				float cx = x0 + 0.3f;
				float cz = z0 + 0.3f;
				float ahead = cx * lx + y * ly + cz * lz;
				if (ahead + 1f < cone * ((float) Math.sqrt(cx * cx + y * y + cz * cz) - 1f)) {
					continue;
				}
				count++;
				int color = mark.alwaysDark() ? dark : night;
				if (cross) {
					WorldLines.line(lines, pose, x0, y, z0, x1, y, z1, diagonal, 0, diagonal, color, 2f);
					WorldLines.line(lines, pose, x0, y, z1, x1, y, z0, diagonal, 0, -diagonal, color, 2f);
				} else {
					WorldLines.line(lines, pose, x0, y, z0, x1, y, z0, 1, 0, 0, color, 2f);
					WorldLines.line(lines, pose, x0, y, z1, x1, y, z1, 1, 0, 0, color, 2f);
					WorldLines.line(lines, pose, x0, y, z0, x0, y, z1, 0, 0, 1, color, 2f);
					WorldLines.line(lines, pose, x1, y, z0, x1, y, z1, 0, 0, 1, color, 2f);
				}
			}
			drawn = count;
		});
		WorldLines.flush(context, type);
	}
}
