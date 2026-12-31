package dev.salamiclient.gui.figure;

import dev.salamiclient.emotes.Emote;

/**
 * Welcher Augenblick eines Emotes auf seiner Karte steht und von wo man ihn sieht. Bei den meisten reicht der Augenblick
 * aus dem Katalog; hier stehen die, bei denen man darauf nichts erkennen würde.
 *
 * @param lower so weit (Pixel) rückt die Requisite für das Bild an die Figur heran: Ballon und Schild wären sonst nicht ganz zu sehen
 */
record EmoteShot(float time, float yaw, float pitch, float lower) {
	private static final float YAW = (float) Math.toRadians(-28);
	private static final float PITCH = (float) Math.toRadians(12);

	static EmoteShot of(Emote emote) {
		return switch (emote.id()) {
			case "backflip" -> at(emote, 0.88F, -2.25F, -0.22F, 0F);
			case "pushups" -> at(emote, 2.65F, -1.15F, 0.1F, 0F);
			case "void_step" -> at(emote, 0.6F, -0.35F, 0.06F, 0F);
			case "salami_boxing" -> at(emote, 2.06F, -0.45F, 0.06F, 0F);
			case "balloon" -> at(emote, 2.6F, -0.35F, 0.06F, 9F);
			case "merry_christmas" -> at(emote, 0.6F, -0.35F, 0.06F, 6F);
			case "idea" -> at(emote, 2.1F, -0.35F, 0.06F, 1.5F);
			default -> new EmoteShot(emote.iconTime(), YAW, PITCH, 0F);
		};
	}

	/** Ein vom Server gekürztes Emote darf nicht hinter seinem Ende stehen. */
	private static EmoteShot at(Emote emote, float time, float yaw, float pitch, float lower) {
		return new EmoteShot(Math.min(time, emote.durationMs() / 1000F), yaw, pitch, lower);
	}
}
