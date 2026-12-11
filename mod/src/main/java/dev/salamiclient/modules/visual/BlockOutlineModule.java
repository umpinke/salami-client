package dev.salamiclient.modules.visual;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.render.WorldContext;
import dev.salamiclient.render.WorldLines;
import dev.salamiclient.render.WorldQuads;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.state.BlockOutlineRenderState;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.Shapes;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Block Outline: eigener Umriss für den anvisierten Block statt des schwarzen Vanilla-Rahmens – Farbe
 * mit Effekten (Regenbogen, Verlauf, Pulsieren über {@link ColorSetting}), auf Wunsch als Verlauf um die
 * Kanten, mit Füllung (ganzer Block oder nur die angesehene Seite), Pulsieren der Deckkraft und Breite,
 * Färbung nach Abbau-Fortschritt und durch Wände sichtbar.
 */
public final class BlockOutlineModule extends Module {
	public enum FillMode { BLOCK, FACE }

	private final ColorSetting color = add(new ColorSetting("color", 0xFFB23A3A));
	private final BoolSetting themeColor = add(new BoolSetting("theme_color", true));
	private final NumberSetting width = add(new NumberSetting("width", 2.5, 0.5, 10, 0.5));
	private final BoolSetting outline = add(new BoolSetting("outline", true));
	private final BoolSetting gradientAlongEdges = add(new BoolSetting("gradient_along_edges", false));
	private final BoolSetting fill = add(new BoolSetting("fill", false));
	private final ColorSetting fillColor = add(new ColorSetting("fill_color", 0xFFB23A3A).noAlpha());
	private final NumberSetting fillOpacity = add(new NumberSetting("fill_opacity", 25, 5, 100, 5).unit("%"));
	private final ModeSetting<FillMode> fillMode = add(new ModeSetting<>("fill_mode", FillMode.BLOCK));
	private final BoolSetting pulse = add(new BoolSetting("pulse", false));
	private final NumberSetting pulseSpeed = add(new NumberSetting("pulse_speed", 1.5, 0.5, 5, 0.5).unit("s"));
	private final NumberSetting pulseStrength = add(new NumberSetting("pulse_strength", 40, 10, 100, 10).unit("%"));
	private final BoolSetting throughWalls = add(new BoolSetting("through_walls", false));
	private final BoolSetting fullCube = add(new BoolSetting("full_cube", false));
	private final NumberSetting expand = add(new NumberSetting("expand", 0.002, 0, 0.05, 0.002));
	private final BoolSetting breakProgress = add(new BoolSetting("break_progress", false));

	public BlockOutlineModule() {
		super("block_outline", Category.VISUAL);
		color.group("lines");
		themeColor.group("lines");
		width.group("lines").showIf(outline::isOn);
		outline.group("lines");
		gradientAlongEdges.group("lines").showIf(outline::isOn);
		throughWalls.group("lines").showIf(outline::isOn);
		fill.group("fill");
		fillColor.group("fill").showIf(fill::isOn);
		fillOpacity.group("fill").showIf(fill::isOn);
		fillMode.group("fill").showIf(fill::isOn);
		pulse.group("effects");
		pulseSpeed.group("effects").showIf(pulse::isOn);
		pulseStrength.group("effects").showIf(pulse::isOn);
		breakProgress.group("effects");
		fullCube.group("shape");
		expand.group("shape");
	}

	/** Linienfarbe ohne Effekte der Kante (Theme oder eigene Farbe samt Regenbogen …). */
	private int lineColor(float offset) {
		if (themeColor.isOn() && SalamiClient.get().theme().isSalami()) {
			return 0xFFF3E3D3;
		}
		return color.argbAt(offset);
	}

	/** Puls von jetzt: 0 (ruhig) bis 1 (voller Ausschlag), weich hin und zurück. */
	public float pulseAmount(long nowMs) {
		if (!pulse.isOn()) {
			return 0F;
		}
		long period = Math.max(1, Math.round(pulseSpeed.get() * 1000));
		double phase = Math.floorMod(nowMs, period) / (double) period;
		return (float) (0.5 - 0.5 * Math.cos(phase * Math.PI * 2)) * pulseStrength.floatValue() / 100F;
	}

	/** Deckkraft einer ARGB-Farbe mit einem Faktor (0..1) multiplizieren. */
	static int scaleAlpha(int argb, float factor) {
		int alpha = Math.round((argb >>> 24) * Math.clamp(factor, 0F, 1F));
		return alpha << 24 | (argb & 0xFFFFFF);
	}

	/** Abbau-Fortschritt am Block (0..1) oder -1, wenn er nicht gerade abgebaut wird. */
	private static float breaking(BlockPos pos) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.gameMode == null || !mc.gameMode.isDestroying()
			|| !(mc.hitResult instanceof BlockHitResult hit) || !hit.getBlockPos().equals(pos)) {
			return -1F;
		}
		int stage = mc.gameMode.getDestroyStage();
		return stage < 0 ? 0F : Math.min(1F, stage / 9F);
	}

	/** Grün → Gelb → Rot je nach Fortschritt (0..1), volle Deckkraft. */
	public static int progressColor(float progress) {
		float p = Math.clamp(progress, 0F, 1F);
		return ColorSetting.fromHsv((1F - p) / 3F, 0.85F, 1F, 255);
	}

	/**
	 * Aus {@code WorldRenderEvents.BEFORE_BLOCK_OUTLINE}.
	 *
	 * @return {@code true}, wenn der Vanilla-Umriss trotzdem gezeichnet werden soll
	 */
	public boolean render(WorldContext context, BlockOutlineRenderState state) {
		if (!isEnabled()) {
			return true;
		}
		BlockPos pos = state.pos();
		VoxelShape shape = fullCube.isOn() ? Shapes.block() : state.shape();
		if (shape.isEmpty()) {
			return false;
		}
		float pulsed = pulseAmount(System.currentTimeMillis());
		float progress = breakProgress.isOn() ? breaking(pos) : -1F;
		double grow = expand.get();

		if (fill.isOn()) {
			int base = progress >= 0 ? progressColor(progress) : fillColor.argb();
			int argb = scaleAlpha(base | 0xFF000000, fillOpacity.floatValue() / 100F * (1F - pulsed));
			if (fillMode.get() == FillMode.FACE && Minecraft.getInstance().hitResult instanceof BlockHitResult hit
				&& hit.getBlockPos().equals(pos)) {
				AABB box = shape.bounds().move(pos).inflate(grow);
				WorldQuads.face(context, box, hit.getDirection(), argb);
			} else {
				for (AABB part : shape.toAabbs()) {
					WorldQuads.box(context, part.move(pos).inflate(grow), argb);
				}
			}
		}

		if (outline.isOn()) {
			var type = throughWalls.isOn() ? WorldLines.THROUGH_WALLS : WorldLines.VISIBLE;
			float lineWidth = width.floatValue() * (1F + pulsed * 0.6F);
			float alpha = 1F - pulsed * 0.5F;
			if (progress >= 0) {
				int argb = scaleAlpha(progressColor(progress), alpha);
				WorldLines.edges(context, type, pos, shape, lineWidth, grow, (i, n) -> argb);
			} else if (gradientAlongEdges.isOn() || grow > 0.0021 || pulsed > 0) {
				boolean wave = gradientAlongEdges.isOn();
				WorldLines.edges(context, type, pos, shape, lineWidth, grow,
					(i, n) -> scaleAlpha(lineColor(wave ? i / (float) n : 0F), alpha));
			} else {
				// wie vor dem Update: Minecrafts eigener Umriss in der Linienfarbe
				WorldLines.shape(context, type, pos, shape, lineColor(0F), lineWidth);
			}
		}
		return false;
	}

	/** Für Tests: alle Kanten-Farben, wie {@link #render} sie bei einer Welle über {@code count} Kanten nähme. */
	public int edgeColorForTest(int index, int count) {
		return lineColor(gradientAlongEdges.isOn() ? index / (float) count : 0F);
	}
}
