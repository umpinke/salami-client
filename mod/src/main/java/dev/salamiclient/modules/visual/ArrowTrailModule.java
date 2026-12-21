package dev.salamiclient.modules.visual;

import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.ModeSetting;
import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.world.entity.projectile.arrow.AbstractArrow;
import net.minecraft.world.phys.AABB;

/** Arrow Trail: fliegende Pfeile ziehen eine Partikelspur hinter sich her (nur bei dir sichtbar). */
public final class ArrowTrailModule extends Module {
	public enum Particle {
		FLAME,
		HEART,
		CRIT,
		END_ROD,
		NOTE,
		CLOUD,
		/** Farbiger Staub in der eigenen Farbe (auch als Regenbogen). */
		COLOR
	}

	/** Pfeile weiter weg als das bekommen keine Spur (spart Leistung). */
	private static final double RANGE = 64.0;

	private final ModeSetting<Particle> particle = add(new ModeSetting<>("particle", Particle.FLAME));
	private final BoolSetting onlyOwn = add(new BoolSetting("only_own", true));
	private final ColorSetting color = add(new ColorSetting("color", 0xFFB23A3A).noAlpha());

	{
		color.showIf(() -> particle.get() == Particle.COLOR);
	}

	/** Abstand der Partikel entlang der Flugbahn und Obergrenze pro Pfeil und Tick. */
	private static final double STEP = 0.4;
	private static final int MAX_STEPS = 10;

	public ArrowTrailModule() {
		super("arrow_trail", Category.VISUAL);
	}

	@Override
	public void onTick() {
		var player = mc().player;
		var level = mc().level;
		AABB area = player.getBoundingBox().inflate(RANGE);
		ParticleOptions type = type();
		for (AbstractArrow arrow : level.getEntitiesOfClass(AbstractArrow.class, area)) {
			if (onlyOwn.isOn() && arrow.getOwner() != player) {
				continue;
			}
			// steckt im Boden oder in einem Block: keine Spur mehr
			if (arrow.getDeltaMovement().lengthSqr() < 1.0E-4) {
				continue;
			}
			// Ein Pfeil fliegt bis zu drei Blöcke pro Tick: die Strecke seit dem letzten Tick füllen,
			// sonst besteht die Spur aus einzelnen, weit auseinanderliegenden Punkten.
			double dx = arrow.getX() - arrow.xo;
			double dy = arrow.getY() - arrow.yo;
			double dz = arrow.getZ() - arrow.zo;
			int steps = Math.max(1, Math.min(MAX_STEPS, (int) Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / STEP)));
			for (int i = 0; i < steps; i++) {
				double t = (double) i / steps;
				level.addParticle(type, arrow.getX() - dx * t, arrow.getY() - dy * t, arrow.getZ() - dz * t, 0.0, 0.0, 0.0);
			}
		}
	}

	private ParticleOptions type() {
		return switch (particle.get()) {
			case FLAME -> ParticleTypes.FLAME;
			case HEART -> ParticleTypes.HEART;
			case CRIT -> ParticleTypes.CRIT;
			case END_ROD -> ParticleTypes.END_ROD;
			case NOTE -> ParticleTypes.NOTE;
			case CLOUD -> ParticleTypes.CLOUD;
			case COLOR -> new DustParticleOptions(color.argb() & 0x00FFFFFF, 1.0F);
		};
	}
}
