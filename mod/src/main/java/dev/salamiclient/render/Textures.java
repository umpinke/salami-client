package dev.salamiclient.render;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
//? if >=1.21.11
import com.mojang.blaze3d.textures.FilterMode;
//? if >=26.3 {
/*import com.mojang.renderpearl.api.textures.GpuTexture;
*///?} else {
import com.mojang.blaze3d.textures.GpuTexture;
//?}
import net.minecraft.client.Minecraft;
//? if >=26.4 {
/*import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureResources;
*///?} else {
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
//?}
import net.minecraft.resources.Identifier;
import org.lwjgl.system.MemoryUtil;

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
	private static final Map<Identifier, AbstractTexture> OWN = new HashMap<>();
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
	 * Leere, durchsichtige Textur mit {@code levels} Verkleinerungsstufen, die später stückweise mit
	 * {@link #write(Identifier, ByteBuffer, int, int, int, int, int)} gefüllt wird (animierte Capes).
	 * Weich gefiltert, auch zwischen den Stufen: so flimmert ein feines Bild von Weitem nicht. Wer sie
	 * füllt, muss jede Stufe selbst schreiben.
	 */
	public static void registerEmpty(Identifier id, Supplier<String> label, int width, int height, int levels) {
		var device = RenderSystem.getDevice();
		// 1 = Ziel zum Hineinschreiben, 4 = zum Zeichnen (GpuTexture.USAGE_…, je Version in einem anderen Paket)
		//? if >=26.3 {
		/*var texture = device.createTexture(label, 1 | 4, com.mojang.renderpearl.api.GpuFormat.RGBA8_UNORM, width, height, 1, levels);
		*///?} else if >=26.2 {
		/*var texture = device.createTexture(label, 1 | 4, com.mojang.blaze3d.GpuFormat.RGBA8_UNORM, width, height, 1, levels);
		*///?} else {
		var texture = device.createTexture(label, 1 | 4, com.mojang.blaze3d.textures.TextureFormat.RGBA8, width, height, 1, levels);
		//?}
		//? if >=26.4 {
		/*TextureResources resources = new TextureResources(texture, device.createTextureView(texture),
			RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR, true));
		Minecraft.getInstance().getTextureManager().registerProvider(id, new ExternalTextureProvider(resources));
		TextureResources old = OWN.put(id, resources);
		if (old != null) {
			old.close();
		}
		*///?} else {
		AbstractTexture own = new Layered(texture);
		Minecraft.getInstance().getTextureManager().register(id, own); // schließt eine alte Textur gleichen Namens
		OWN.put(id, own);
		//?}
		// was in einer neuen Textur steht, ist nicht festgelegt: alles durchsichtig machen
		ByteBuffer clear = MemoryUtil.memCalloc(width * height * 4);
		try {
			for (int level = 0; level < levels; level++) {
				write(id, clear, level, 0, 0, width >> level, height >> level);
			}
		} finally {
			MemoryUtil.memFree(clear);
		}
	}

	/** RGBA-Pixel in die linke obere Ecke einer Textur schreiben. */
	public static void write(Identifier id, ByteBuffer rgba, int width, int height) {
		write(id, rgba, 0, 0, 0, width, height);
	}

	/** RGBA-Pixel in ein Rechteck ab (x, y) der Verkleinerungsstufe {@code level} schreiben (0 = volle Größe). */
	public static void write(Identifier id, ByteBuffer rgba, int level, int x, int y, int width, int height) {
		var texture = OWN.get(id);
		if (texture == null) {
			return;
		}
		//? if >=26.4 {
		/*RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.texture(), rgba, level, 0, x, y, width, height);
		*///?} else if >=26.2 {
		/*RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.getTexture(), rgba, level, 0, x, y, width, height);
		*///?} else {
		RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture.getTexture(), rgba, NativeImage.Format.RGBA, level, 0, x, y, width, height);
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
	/** Textur mit Verkleinerungsstufen, siehe {@link #registerEmpty}. */
	private static final class Layered extends AbstractTexture {
		Layered(GpuTexture texture) {
			this.texture = texture;
			this.textureView = RenderSystem.getDevice().createTextureView(texture);
			//? if >=1.21.11 {
			this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR, true);
			//?} else {
			/*setFilter(true, true);
			setClamp(true);
			setUseMipmaps(true);
			*///?}
		}
	}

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
