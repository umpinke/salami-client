package dev.salamiclient.render;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
//? if >=1.21.11
import com.mojang.blaze3d.textures.FilterMode;
import net.minecraft.client.Minecraft;
//? if >=26.4 {
/*import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureResources;
*///?} else {
import net.minecraft.client.renderer.texture.DynamicTexture;
//?}
import net.minecraft.resources.Identifier;

import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Eigene Texturen aus Bildern (Capes, Symbole, Himmel …) – eine Schnittstelle für alle
 * Minecraft-Versionen. Bis 26.3 steckt dahinter eine {@code DynamicTexture}; ab 26.4 gibt es die
 * nicht mehr, dort legt Minecraft Grafikkarten-Texturen direkt an und meldet sie über einen
 * {@code TextureProvider} an.
 *
 * <p>Alles hier gehört in den Render-Thread.
 */
public final class Textures {
	/** Wie die Textur abgetastet wird. */
	public enum Filter {
		/** Harte Pixel (Minecrafts Normalfall). */
		NEAREST,
		/** Weich gefiltert, am Rand nicht wiederholt. */
		LINEAR_CLAMP,
		/** Weich gefiltert und gekachelt (Verzauberungsglanz). */
		LINEAR_REPEAT
	}

	//? if >=26.4 {
	/*private static final Map<Identifier, TextureResources> OWN = new HashMap<>();
	*///?} else {
	private static final Map<Identifier, DynamicTexture> OWN = new HashMap<>();
	//?}

	private Textures() {
	}

	/** Bild als Textur anmelden. Das Bild gehört danach dieser Klasse (nicht mehr schließen). */
	public static void register(Identifier id, Supplier<String> label, NativeImage image) {
		register(id, label, image, Filter.NEAREST);
	}

	/** Wie {@link #register(Identifier, Supplier, NativeImage)}, mit eigener Abtastung. */
	public static void register(Identifier id, Supplier<String> label, NativeImage image, Filter filter) {
		//? if >=26.4 {
		/*TextureResources resources;
		try {
			resources = switch (filter) {
				case NEAREST -> TextureResources.from2dImage(label, image);
				case LINEAR_CLAMP -> TextureResources.from2dImage(label, image, RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR));
				case LINEAR_REPEAT -> TextureResources.from2dImage(label, image, RenderSystem.getSamplerCache().getRepeat(FilterMode.LINEAR));
			};
		} finally {
			image.close(); // liegt jetzt auf der Grafikkarte
		}
		Minecraft.getInstance().getTextureManager().registerProvider(id, new ExternalTextureProvider(resources));
		TextureResources old = OWN.put(id, resources);
		if (old != null) {
			old.close();
		}
		*///?} else {
		DynamicTexture texture = new Filtered(label, image, filter);
		Minecraft.getInstance().getTextureManager().register(id, texture); // schließt eine alte Textur gleichen Namens
		OWN.put(id, texture);
		//?}
	}

	/**
	 * Leere, durchsichtige Textur, die später stückweise mit {@link #write} gefüllt wird
	 * (animierte Capes).
	 */
	public static void registerEmpty(Identifier id, Supplier<String> label, int width, int height, Filter filter) {
		//? if >=26.4 {
		/*register(id, label, new NativeImage(width, height, true), filter);
		*///?} else {
		Filtered texture = new Filtered(label, new NativeImage(width, height, true), filter);
		// einmal leer hochladen, danach kommt nur noch der benutzte Ausschnitt; das große Bild selbst
		// wird nicht mehr gebraucht. Ein winziges bleibt stehen statt keinem: in 26.3 schließen close()
		// und setPixels() das Bild ohne Prüfung – ohne Bild brach close() mit einer NullPointerException
		// ab, bevor die Textur auf der Grafikkarte frei war (jeder Wechsel von Cape oder Auflösung ließ
		// so bis zu 32 MB Grafikspeicher liegen).
		texture.upload();
		texture.setPixels(new NativeImage(1, 1, false));
		Minecraft.getInstance().getTextureManager().register(id, texture);
		OWN.put(id, texture);
		//?}
	}

	/** RGBA-Pixel in die linke obere Ecke einer mit {@link #registerEmpty} angelegten Textur schreiben. */
	public static void write(Identifier id, ByteBuffer rgba, int width, int height) {
		var texture = OWN.get(id);
		if (texture == null) {
			return;
		}
		//? if >=26.4 {
		/*RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.texture(), rgba, 0, 0, 0, 0, width, height);
		*///?} else if >=26.2 {
		/*RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.getTexture(), rgba, 0, 0, 0, 0, width, height);
		*///?} else {
		RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.getTexture(), rgba, NativeImage.Format.RGBA, 0, 0, 0, 0, width, height);
		//?}
	}

	/** Ob unter diesem Namen gerade eine Textur von hier angemeldet ist. */
	public static boolean has(Identifier id) {
		return OWN.containsKey(id);
	}

	/**
	 * Textur abmelden und freigeben. Bei einem Namen, den auch Minecraft kennt (z. B. der
	 * Verzauberungsglanz), lädt der nächste Zugriff wieder das Original. Für fremde Namen ohne Wirkung.
	 */
	public static void release(Identifier id) {
		var texture = OWN.remove(id);
		if (texture == null) {
			return;
		}
		Minecraft.getInstance().getTextureManager().release(id);
		//? if >=26.4
		/*texture.close();*/
	}

	//? if <26.4 {
	private static final class Filtered extends DynamicTexture {
		Filtered(Supplier<String> label, NativeImage image, Filter filter) {
			super(label, image);
			//? if >=1.21.11 {
			switch (filter) {
				case NEAREST -> { }
				case LINEAR_CLAMP -> this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
				case LINEAR_REPEAT -> this.sampler = RenderSystem.getSamplerCache().getRepeat(FilterMode.LINEAR);
			}
			//?} else {
			/*switch (filter) {
				case NEAREST -> { }
				case LINEAR_CLAMP -> {
					setFilter(true, false);
					setClamp(true);
				}
				case LINEAR_REPEAT -> {
					setClamp(false);
					setFilter(true, false);
				}
			}
			*///?}
		}
	}
	//?}
}
