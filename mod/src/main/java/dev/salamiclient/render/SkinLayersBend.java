package dev.salamiclient.render;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.mixin.CubeAccessor;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.core.Direction;
import org.jetbrains.annotations.Nullable;
import org.joml.Matrix4f;
import org.joml.Vector3f;
import org.joml.Vector4f;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.EnumSet;
import java.util.List;

/**
 * „3D Skin Layers“ zeichnet Ärmel, Hosenbeine und Jacke als eigenes Netz statt der Würfel: außen ein Würfel von Minecraft, dazu die
 * Ränder der Bildpunkte als einzelne Flächen. Damit sich beides mit dem Körper biegt, melden wir uns über die Schnittstelle der Mod
 * ({@code SkinLayersAPI}) an und schieben jede Ecke mit. Die Mod ist nur manchmal da, darum über Reflection. Passt eine Version der Mod
 * nicht dazu, bleibt die zweite Lage gebogener Teile solange aus ({@link #broken}) – die Haut darunter ist richtig.
 */
public final class SkinLayersBend {
	private static final String PACKAGE = "dev.tr7zw.skinlayers.";

	private static long bent;
	private static boolean broken;

	private final Object previous;
	private final Method prepare;
	private final Class<?> transformer;
	private final Method mesh;
	private final Method offset;
	private final Method applyOffset;
	private final Field cubes;
	private final Method translate;

	private SkinLayersBend(Class<?> api, Class<?> provider) throws ReflectiveOperationException {
		transformer = Class.forName(PACKAGE + "api.MeshTransformer");
		prepare = provider.getMethod("prepareTransformer", ModelPart.class);
		previous = api.getMethod("getMeshTransformerProvider").invoke(null);
		Class<?> injector = Class.forName(PACKAGE + "accessor.ModelPartInjector");
		mesh = injector.getMethod("getInjectedMesh");
		offset = injector.getMethod("getOffsetProvider");
		applyOffset = Class.forName(PACKAGE + "api.OffsetProvider").getMethod("applyOffset", PoseStack.class, Class.forName(PACKAGE + "api.Mesh"));
		Class<?> net = Class.forName(PACKAGE + "render.CustomizableModelPart");
		translate = net.getMethod("translateAndRotate", PoseStack.class);
		cubes = net.getDeclaredField("cubes");
		cubes.setAccessible(true);
	}

	/** Wie oft bisher ein Netz mitgebogen wurde (für die Tests). */
	public static long bentCount() {
		return bent;
	}

	/** Lässt sich das Netz der Mod nicht biegen? Dann blendet das Modell die zweite Lage gebogener Teile aus. */
	public static boolean broken() {
		return broken;
	}

	/** Meldet sich an, wenn die Mod da ist. */
	public static void register() {
		if (!FabricLoader.getInstance().isModLoaded("skinlayers3d")) {
			return;
		}
		broken = false;
		try {
			Class<?> api = Class.forName(PACKAGE + "api.SkinLayersAPI");
			Class<?> provider = Class.forName(PACKAGE + "api.MeshTransformerProvider");
			SkinLayersBend bend = new SkinLayersBend(api, provider);
			api.getMethod("setupMeshTransformerProvider", provider).invoke(null, proxy(provider, bend::prepare));
		} catch (ReflectiveOperationException | RuntimeException | LinkageError e) {
			fail(e);
		}
	}

	private static void fail(Throwable e) {
		if (!broken) {
			broken = true;
			SalamiClient.LOG.warn("3D Skin Layers: Netz lässt sich nicht biegen, zweite Hautlage bleibt bei Emotes an gebogenen Teilen aus", e);
		}
	}

	/** Für ein gebogenes Teil unsere Umrechnung, sonst die der Mod, die vor uns da war. */
	private Object prepare(Object proxy, Method method, Object[] args) throws Throwable {
		BendCube cube = args[0] instanceof ModelPart part ? BendCube.bentIn(part) : null;
		if (cube != null) {
			try {
				Matrix4f toPart = place(args[0]);
				bent++;
				return proxy(transformer, new Bent(cube, toPart));
			} catch (ReflectiveOperationException | RuntimeException e) {
				fail(e);
			}
		}
		try {
			return prepare.invoke(previous, args);
		} catch (InvocationTargetException e) {
			throw e.getCause();
		}
	}

	/** Wo das Netz im Körperteil sitzt (Blöcke): die Mod macht es etwas größer und schiebt es zurecht. */
	@SuppressWarnings("unchecked")
	private Matrix4f place(Object part) throws ReflectiveOperationException {
		Object injected = mesh.invoke(part);
		((List<ModelPart.Cube>) cubes.get(injected)).replaceAll(cube -> cube instanceof Outside ? cube : new Outside(cube));
		PoseStack stack = new PoseStack();
		applyOffset.invoke(offset.invoke(part), stack, injected);
		translate.invoke(injected, stack);
		return new Matrix4f(stack.last().pose());
	}

	private static Object proxy(Class<?> type, InvocationHandler handler) {
		return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (proxy, method, args) -> {
			if (method.getDeclaringClass() != Object.class) {
				return handler.invoke(proxy, method, args);
			}
			return switch (method.getName()) {
				case "equals" -> proxy == args[0];
				case "hashCode" -> System.identityHashCode(proxy);
				default -> "Salami " + type.getSimpleName();
			};
		});
	}

	/** Biegt ein Netz ({@code MeshTransformer} der Mod). */
	private static final class Bent implements InvocationHandler, BentFaces.Shape {
		private final BendCube cube;
		private final Matrix4f toPart;
		private final Matrix4f back;
		private final Vector3f at = new Vector3f();

		Bent(BendCube cube, Matrix4f toPart) {
			this.cube = cube;
			this.toPart = toPart;
			back = toPart.invertAffine(new Matrix4f());
		}

		@Override
		public Object invoke(Object proxy, Method method, Object[] args) {
			if (args != null && args.length == 1 && args[0] instanceof Outside outside) {
				outside.next = this;
			} else if (args != null && args.length == 2 && args[0] instanceof Vector3f normal && args[1] instanceof Vector4f[] corners) {
				float height = 0f;
				for (Vector4f corner : corners) {
					height += corner.y * 16f / corners.length;
					point(at.set(corner.x, corner.y, corner.z).mul(16f));
					corner.set(at.x / 16f, at.y / 16f, at.z / 16f, 1f);
				}
				normal(height, normal);
			}
			return null;
		}

		@Override
		public void point(Vector3f v) {
			toPart.transformPosition(v.div(16f)).mul(16f);
			cube.point(v);
			back.transformPosition(v.div(16f)).mul(16f);
		}

		/** Die Mod streckt in jeder Richtung fast gleich und dreht nichts: für die Normale zählt nur die Biegung. */
		@Override
		public void normal(float height, Vector3f v) {
			cube.normal((toPart.m11() * height / 16f + toPart.m31()) * 16f, v);
		}
	}

	/** Hülle um einen Würfel des Netzes. Die Mod fragt vor jedem Zeichnen, ob er sich biegen soll. */
	private static final class Outside extends ModelPart.Cube {
		private final ModelPart.Cube straight;
		private final BentFaces faces;
		private @Nullable Bent next;

		Outside(ModelPart.Cube straight) {
			super(0, 0, straight.minX, straight.minY, straight.minZ, straight.maxX - straight.minX, straight.maxY - straight.minY,
				straight.maxZ - straight.minZ, 0f, 0f, 0f, false, 64f, 64f, EnumSet.noneOf(Direction.class));
			((CubeAccessor) (Object) this).salami$setPolygons(straight.polygons);
			this.straight = straight;
			// geteilt wie die Ränder, an jedem Bildpunkt: mit weniger Reihen reißen zwischen Rand und Außenseite Ritzen auf
			float[] ends = BentFaces.ends(straight);
			float[] rows = new float[Math.max(1, Math.round(straight.maxY - straight.minY)) + 1];
			for (int i = 0; i < rows.length; i++) {
				rows[i] = ends[0] + (ends[1] - ends[0]) * i / (rows.length - 1);
			}
			faces = new BentFaces(straight, rows);
		}

		@Override
		public void compile(PoseStack.Pose pose, VertexConsumer buffer, int light, int overlay, int color) {
			Bent shape = next;
			next = null;
			if (shape == null) {
				straight.compile(pose, buffer, light, overlay, color);
			} else {
				faces.draw(shape, pose, buffer, light, overlay, color);
			}
		}
	}
}
