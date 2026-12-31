package dev.salamiclient.emotes;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.salamiclient.capes.EmoteSync;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.BundleCatalog;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.util.Chat;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.entity.state.LivingEntityRenderState;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.Vec3;
import org.jetbrains.annotations.Nullable;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;

/**
 * Laufende Emotes: dein eigenes und die anderer Salami-Spieler (live über den Cape-Server).
 *
 * <ul>
 *   <li>Dein Emote endet nach seiner Dauer, sobald du dich bewegst, springst, schleichst, schlägst
 *       oder etwas benutzt – endlose (Tanzen, T-Pose) spätestens nach 15 Sekunden.</li>
 *   <li>Aus der Ich-Sicht schaltet die Kamera für das Emote nach vorn und danach zurück
 *       (abschaltbar im Modul „Emotes“).</li>
 *   <li>Emotes anderer enden nach ihrer Dauer oder sobald sich der Spieler bewegt.</li>
 * </ul>
 *
 * Gezeichnet wird über {@code PlayerModelMixin} → {@link #pose}, die Bewegung der ganzen Figur über
 * {@code LivingEntityRendererMixin} → {@link #moveBody}. Was ein Emote sonst mitbringt –
 * Requisiten, einen Wurf, Geräusche, Partikel, eine Verwandlung –, lösen {@link #tick} und {@link EmoteEffects}
 * aus. Alles auf dem Client-/Render-Thread.
 */
public final class Emotes {
	/** Weiches Ein- und Ausblenden. */
	private static final float BLEND_IN_S = 0.2f;
	private static final long BLEND_OUT_MS = 200L;
	/** So weit (Blöcke, waagerecht oder nach oben) darf sich ein anderer Spieler bewegen, ohne dass sein Emote endet. */
	private static final double REMOTE_MOVE = 0.3;

	/** Ein laufendes Emote; {@code stopAt} = Beginn des Ausblendens oder -1. */
	private static final class Playing {
		final Emote emote;
		final long startAt;
		long stopAt = -1;
		@Nullable Vec3 origin;
		/** Schon geworfen, schon abgespielte Geräusche (ein Bit je Eintrag), schon verwandelt und zurück. */
		boolean thrown;
		int soundsPlayed;
		boolean poofedIn;
		boolean poofedOut;
		/** Je Partikelquelle: so viele sind schon entstanden. */
		final int[] particlesBorn;

		Playing(Emote emote, long startAt) {
			this.emote = emote;
			this.startAt = startAt;
			this.particlesBorn = new int[emote.particles().size()];
		}

		/** Beginn des Ausblendens. */
		long end() {
			long natural = startAt + emote.durationMs();
			return stopAt >= 0 ? Math.min(stopAt, natural) : natural;
		}

		/** Sekunden seit Beginn; beim Ausblenden bleibt die Zeit stehen, sonst liefe die Bewegung dabei weiter. */
		float seconds(long now) {
			return (Math.min(now, end()) - startAt) / 1000f;
		}

		/** Ende inkl. Ausblenden erreicht? */
		boolean finished(long now) {
			return now >= end() + BLEND_OUT_MS;
		}

		void stop(long now) {
			if (stopAt < 0 || stopAt > now) {
				stopAt = now;
			}
		}

		float weight(long now) {
			float in = Math.min(1f, seconds(now) / BLEND_IN_S);
			long end = end();
			return now <= end ? in : in * Math.max(0f, 1f - (now - end) / (float) BLEND_OUT_MS);
		}
	}

	private static @Nullable Playing own;
	private static final Map<UUID, Playing> others = new HashMap<>();
	/** Kamera vor dem Emote, wenn sie dafür umgeschaltet wurde. */
	private static @Nullable CameraType cameraBefore;

	private Emotes() {}

	/** Eigenes Emote starten (ersetzt ein laufendes) und – wenn eingeschaltet – mit anderen teilen. */
	public static void play(Emote emote) {
		Minecraft mc = Minecraft.getInstance();
		EmotesModule module = EmotesModule.instance();
		if (mc.player == null || module == null || !module.isEnabled()) {
			return;
		}
		if (!Rewards.has(emote.reward())) {
			// Emote aus Special Quest oder Bundle: erst nach dem Abholen
			Rewards.refresh(true);
			Chat.warn(Component.literal(emote.displayName() + ": ").append(BundleCatalog.lockedHint(emote.reward())));
			return;
		}
		own = new Playing(emote, System.currentTimeMillis());
		if (module.switchesCamera() && cameraBefore == null && mc.options.getCameraType().isFirstPerson()) {
			cameraBefore = mc.options.getCameraType();
			mc.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		}
		if (module.shares()) {
			EmoteSync.send(emote);
		}
	}

	/** Eigenes Emote (oder {@code null}). */
	public static @Nullable Emote current() {
		Playing playing = own;
		return playing == null || playing.stopAt >= 0 ? null : playing.emote;
	}

	/** Emote eines anderen Spielers kam über den Cape-Server. */
	public static void onRemote(UUID player, String id) {
		Minecraft mc = Minecraft.getInstance();
		Emote emote = EmoteCatalog.get(id);
		EmotesModule module = EmotesModule.instance();
		if (emote == null) {
			// vielleicht ein ganz neues Emote: Katalog neu laden, beim nächsten Mal ist es da
			EmoteCatalog.refreshSoon();
			return;
		}
		if (module == null || !module.isEnabled() || !module.showsOthers()
			|| (mc.player != null && mc.player.getUUID().equals(player))) {
			return;
		}
		// Der Server meldet Emotes aller Spieler weltweit; nur wer hier in der Welt steht, zählt
		if (mc.level == null || mc.level.getPlayerByUUID(player) == null) {
			return;
		}
		others.put(player, new Playing(emote, System.currentTimeMillis()));
	}

	/** Ein laufendes Emote von außen gesehen: seit {@code seconds} dabei, {@code weight} 0..1 blendet ein und aus. */
	public record Active(Emote emote, float seconds, float weight) {}

	/** Läuft überhaupt irgendein Emote? */
	public static boolean anyPlaying() {
		return own != null || !others.isEmpty();
	}

	/** Das Emote, das dieser Spieler gerade zeigt (auch während es ausblendet), oder {@code null}. */
	public static @Nullable Active activeOf(Player player) {
		if (own == null && others.isEmpty()) {
			return null;
		}
		Playing playing = player == Minecraft.getInstance().player ? own : others.get(player.getUUID());
		if (playing == null) {
			return null;
		}
		long now = System.currentTimeMillis();
		float weight = playing.weight(now);
		return weight <= 0f ? null : new Active(playing.emote, playing.seconds(now), weight);
	}

	/**
	 * Ist dieser Spieler gerade verwandelt (sein Emote hat eine Figur)? Dann zeichnet Minecraft weder
	 * sein Modell noch Rüstung, Cape und was er hält – an seiner Stelle steht die Figur.
	 */
	public static boolean transformed(LivingEntityRenderState state) {
		Active active = activeOf(state);
		return active != null && active.emote().costume() != null;
	}

	/** Das Emote dieser Figur beim Zeichnen; die Figur im Menü zeigt ihres nur zur Probe ({@link MenuFigure}). */
	public static @Nullable Active activeOf(LivingEntityRenderState state) {
		if (!(state instanceof AvatarRenderState avatar)) {
			return null;
		}
		if (avatar.id == MenuFigure.ID) {
			return MenuFigure.activeEmote();
		}
		if (own == null && others.isEmpty()) {
			return null;
		}
		Minecraft mc = Minecraft.getInstance();
		return mc.level != null && mc.level.getEntity(avatar.id) instanceof Player player ? activeOf(player) : null;
	}

	/** Vom {@code LivingEntityRendererMixin} vor dem Zeichnen: bewegt die ganze Figur samt allem, was an ihr hängt. */
	public static void moveBody(LivingEntityRenderState state, PoseStack poseStack) {
		Active active = activeOf(state);
		if (active != null && active.emote().body() != null) {
			EmotePoses.applyBody(poseStack, active.emote().body(), active.seconds(), active.weight(), 1f / 16f);
			moved++;
		}
	}

	/** Wurf, Geräusche und Rauch eines laufenden Emotes auslösen, sobald ihre Zeit gekommen ist. */
	private static void effects(Minecraft mc, Player player, Playing playing, long now) {
		Emote emote = playing.emote;
		boolean ending = now >= playing.end();
		if (emote.costume() != null) {
			if (!playing.poofedIn) {
				playing.poofedIn = true;
				EmoteEffects.poof(mc, player);
			} else if (ending && !playing.poofedOut) {
				playing.poofedOut = true;
				EmoteEffects.poof(mc, player);
			}
		}
		if (ending) {
			return;
		}
		float t = playing.seconds(now);
		Emote.Throw thrown = emote.thrown();
		if (thrown != null && !playing.thrown && t >= thrown.t()) {
			playing.thrown = true;
			EmoteEffects.launch(player, thrown);
		}
		for (int i = 0; i < emote.sounds().size(); i++) {
			Emote.Sound sound = emote.sounds().get(i);
			if ((playing.soundsPlayed & 1 << i) == 0 && t >= sound.t()) {
				playing.soundsPlayed |= 1 << i;
				EmoteEffects.sound(mc, player, sound.sound());
			}
		}
		for (int i = 0; i < playing.particlesBorn.length; i++) {
			Emote.Particles source = emote.particles().get(i);
			int born = source.bornUntil(t);
			int fresh = born - playing.particlesBorn[i];
			if (fresh > 0) {
				playing.particlesBorn[i] = born;
				EmoteEffects.particles(mc, player, emote, source, t, playing.weight(now), fresh);
			}
		}
	}

	/** Für Gametests und den Befehl: alles beenden, Kamera zurück. */
	public static void clear() {
		own = null;
		others.clear();
		EmoteEffects.clear();
		restoreCamera(Minecraft.getInstance());
		EmoteSync.reset();
	}

	public static void tick(Minecraft mc) {
		long now = System.currentTimeMillis();
		EmoteEffects.tick(mc);
		Playing playing = own;
		if (playing != null) {
			if (mc.player == null || mc.player.isRemoved() || playing.finished(now)) {
				own = null;
			} else {
				if (playing.stopAt < 0 && (movementInput(mc.options) || mc.player.hurtTime > 0)) {
					playing.stop(now);
				}
				effects(mc, mc.player, playing, now);
			}
		}
		if (own == null || now >= own.end()) {
			restoreCamera(mc);
		}

		for (Iterator<Map.Entry<UUID, Playing>> it = others.entrySet().iterator(); it.hasNext(); ) {
			Map.Entry<UUID, Playing> entry = it.next();
			Playing other = entry.getValue();
			Player player = mc.level == null ? null : mc.level.getPlayerByUUID(entry.getKey());
			if (other.finished(now) || (player == null && now - other.startAt > 5_000L)) {
				it.remove();
				continue;
			}
			if (player != null && other.stopAt < 0) {
				Vec3 position = player.position();
				if (other.origin == null) {
					other.origin = position;
				}
				if (cancelled(player, other.origin)) {
					other.stop(now);
				}
			}
			if (player != null) {
				effects(mc, player, other, now);
			}
		}
	}

	/**
	 * Hat der andere Spieler sein Emote abgebrochen? Der Abbruch selbst wird nicht übertragen – man sieht ihn
	 * aber an dem, was ihn auslöst: laufen, springen, schleichen, schlagen, etwas benutzen, getroffen werden.
	 * Ein Schlag zählt nur frisch (er kann beim Start des Emotes noch vom Schlag davor ausschwingen).
	 */
	public static boolean cancelled(Player player, Vec3 origin) {
		Vec3 moved = player.position().subtract(origin);
		//? if >=26.3 {
		/*boolean freshSwing = player.isSwinging() && player.getSwingAnimation(1f) <= 0.34f;
		*///?} else
		boolean freshSwing = player.swinging && player.swingTime <= 1;
		return moved.horizontalDistance() > REMOTE_MOVE || moved.y > REMOTE_MOVE
			|| player.isCrouching() || player.isUsingItem() || player.hurtTime > 0 || freshSwing;
	}

	private static boolean movementInput(Options options) {
		return options.keyUp.isDown() || options.keyDown.isDown() || options.keyLeft.isDown() || options.keyRight.isDown()
			|| options.keyJump.isDown() || options.keyShift.isDown() || options.keyAttack.isDown() || options.keyUse.isDown();
	}

	private static void restoreCamera(Minecraft mc) {
		if (cameraBefore != null) {
			// nur zurückschalten, wenn niemand die Kamera inzwischen selbst umgestellt hat
			if (mc.options.getCameraType() == CameraType.THIRD_PERSON_FRONT) {
				mc.options.setCameraType(cameraBefore);
			}
			cameraBefore = null;
		}
	}

	/** Vom {@code PlayerModelMixin} nach der normalen Animation: Emote-Haltung für dieses Modell. */
	public static void pose(PlayerModel model, AvatarRenderState state) {
		// dasselbe Modell zeichnet alle Spieler: die Gelenke des vorigen strecken (Platz und Drehung setzt Minecraft zurück)
		BentModel.straighten(model);
		Active active = activeOf(state);
		if (active != null) {
			EmotePoses.apply(model, active.emote(), active.seconds(), active.weight());
			posed++;
		}
	}

	/** Wie oft schon eine Emote-Haltung gezeichnet und eine ganze Figur bewegt wurde (für Gametests). */
	private static long posed;
	private static long moved;

	public static long movedCount() {
		return moved;
	}

	public static long posedCount() {
		return posed;
	}

	/** Läuft gerade ein Emote dieses anderen Spielers? */
	public static boolean playingFor(UUID player) {
		Playing playing = others.get(player);
		return playing != null && playing.stopAt < 0;
	}
}
