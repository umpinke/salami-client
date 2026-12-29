package dev.salamiclient.mixin;

import dev.salamiclient.util.SalamiServer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.List;

/** Hält den Server zum Salami Client oben in der Liste (siehe {@link SalamiServer}). */
@Mixin(ServerList.class)
public abstract class ServerListMixin {
	@Shadow
	@Final
	private Minecraft minecraft;
	@Shadow
	@Final
	private List<ServerData> serverList;

	@Shadow
	public abstract void save();

	// RETURN statt TAIL: Fehlt servers.dat, verlässt Minecraft die Methode vorher.
	@Inject(method = "load", at = @At("RETURN"))
	private void salami$arrange(CallbackInfo ci) {
		if (SalamiServer.arrange(serverList, minecraft.gameDirectory.toPath().resolve("servers.dat"))) {
			save();
		}
	}

	@Inject(method = "remove", at = @At("HEAD"))
	private void salami$removed(ServerData server, CallbackInfo ci) {
		SalamiServer.onRemove(server);
	}

	/** Verschieben im Spiel: Den obersten Platz gibt er nicht her. */
	@Inject(method = "swap", at = @At("HEAD"), cancellable = true)
	private void salami$keepFirst(int a, int b, CallbackInfo ci) {
		if (a != b && Math.min(a, b) == 0 && !serverList.isEmpty() && SalamiServer.is(serverList.get(0))) {
			ci.cancel();
		}
	}
}
