package dev.salamiclient.modules.social;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.friends.AudioDevices;
import dev.salamiclient.friends.CallMachine;
import dev.salamiclient.friends.Calls;
import dev.salamiclient.gui.CallOverlay;
import dev.salamiclient.gui.FriendsScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.setting.ActionSetting;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.DeviceSetting;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.NumberSetting;
import dev.salamiclient.setting.Setting;
import dev.salamiclient.util.KeyTrigger;
import dev.salamiclient.util.Keys;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphics;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Freunde: Salami-Spieler als Freunde hinzufügen und mit ihnen schreiben – im eigenen Menü
 * (ClickGUI → Social → Freunde → Öffnen, eigene Taste oder {@code /salami friends}).
 * Solange das Modul an ist, ist man für Freunde online und bekommt ihre Nachrichten im Chat.
 * Die Verbindung selbst hält {@link dev.salamiclient.friends.Friends}.
 */
public final class FriendsModule extends Module {
	private static FriendsModule instance;

	private final ActionSetting open = add(new ActionSetting("open", this::openScreen));
	private final KeybindSetting menuKey = add(new KeybindSetting("menu_key", KeybindSetting.NONE));
	private final BoolSetting messages = add(new BoolSetting("messages", true));
	private final BoolSetting online = add(new BoolSetting("online", true));
	private final BoolSetting sound = add(new BoolSetting("sound", true));
	// Anrufe (docs/CALLS.md): Das Mikrofon ist nur in einem angenommenen Gespräch offen
	private final BoolSetting acceptCalls = add(new BoolSetting("accept_calls", true));
	private final BoolSetting ringtone = add(new BoolSetting("ringtone", true));
	private final DeviceSetting microphone = add(new DeviceSetting("microphone", AudioDevices::microphones));
	private final NumberSetting micVolume = add(new NumberSetting("mic_volume", 100, 0, 200, 5));
	private final DeviceSetting speaker = add(new DeviceSetting("speaker", AudioDevices::speakers));
	private final NumberSetting speakerVolume = add(new NumberSetting("speaker_volume", 100, 0, 200, 5));
	private final KeybindSetting acceptKey = add(new KeybindSetting("call_accept_key", InputConstants.KEY_Y));
	private final KeybindSetting declineKey = add(new KeybindSetting("call_decline_key", InputConstants.KEY_N));
	private final KeybindSetting muteKey = add(new KeybindSetting("call_mute_key", KeybindSetting.NONE));
	private final KeybindSetting cameraKey = add(new KeybindSetting("call_camera_key", KeybindSetting.NONE));
	private final KeybindSetting hangupKey = add(new KeybindSetting("call_hangup_key", KeybindSetting.NONE));

	private boolean menuWasDown;
	private final KeyTrigger acceptTrigger = new KeyTrigger(acceptKey);
	private final KeyTrigger declineTrigger = new KeyTrigger(declineKey);
	private final KeyTrigger muteTrigger = new KeyTrigger(muteKey);
	private final KeyTrigger cameraTrigger = new KeyTrigger(cameraKey);
	private final KeyTrigger hangupTrigger = new KeyTrigger(hangupKey);

	public FriendsModule() {
		super("friends", Category.SOCIAL, true);
		instance = this;
		for (Setting<?> setting : List.of(acceptCalls, ringtone, microphone, micVolume, speaker, speakerVolume)) {
			setting.group("calls");
		}
		for (Setting<?> setting : List.of(acceptKey, declineKey, muteKey, cameraKey, hangupKey)) {
			setting.group("call_keys");
		}
	}

	public static @Nullable FriendsModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	@Override
	public void openScreen() {
		mc().setScreen(new FriendsScreen(mc().screen));
	}

	/** Nachrichten von Freunden im Chat zeigen (wenn das Menü nicht gerade offen ist). */
	public boolean showMessages() {
		return messages.isOn();
	}

	/** „X ist jetzt online/offline“ im Chat. */
	public boolean announceOnline() {
		return online.isOn();
	}

	public boolean playSound() {
		return sound.isOn();
	}

	@Override
	public void onTick() {
		// Tastenzustand immer merken, ausgelöst wird nur ohne offenes Menü
		boolean menuDown = menuKey.isBound() && Keys.isDown(menuKey.key());
		if (menuDown && !menuWasDown && mc().screen == null) {
			openScreen();
		}
		menuWasDown = menuDown;

		// Anruf-Tasten: jede Flanke abfragen (sonst stimmt sie beim nächsten Mal nicht), ausgelöst wird nur passend zum Zustand
		boolean accept = acceptTrigger.pressed();
		boolean decline = declineTrigger.pressed();
		boolean mute = muteTrigger.pressed();
		boolean camera = cameraTrigger.pressed();
		boolean hangup = hangupTrigger.pressed();
		CallMachine.Phase phase = Calls.phase();
		if (phase == CallMachine.Phase.INCOMING) {
			if (accept) {
				Calls.accept();
			} else if (decline || hangup) {
				Calls.decline();
			}
		} else if (phase != CallMachine.Phase.IDLE) {
			if (hangup) {
				Calls.hangup();
			} else if (mute) {
				Calls.toggleMute();
			} else if (camera) {
				Calls.toggleCamera();
			}
		}
	}

	/** Klingelnder Anruf und laufendes Gespräch als Hinweis im Spiel (nicht verschiebbar, kein HUD-Element). */
	@Override
	public void onHud(GuiGraphics graphics, DeltaTracker delta) {
		CallOverlay.renderHud(graphics);
	}

	// ------------------------------------------------------------------ Anrufe

	/** „Anrufe annehmen“: nur dann meldet sich das Spiel beim Server als anrufbar. */
	public boolean acceptCalls() {
		return isEnabled() && acceptCalls.isOn();
	}

	public boolean ringtone() {
		return ringtone.isOn();
	}

	/** Gewähltes Mikrofon (Name) oder leer für das Standardgerät. */
	public String microphone() {
		return microphone.get();
	}

	public String speaker() {
		return speaker.get();
	}

	public DeviceSetting microphoneSetting() {
		return microphone;
	}

	/** Mikrofon-Lautstärke als Faktor (1 = 100 %). */
	public float micGain() {
		return micVolume.get().floatValue() / 100f;
	}

	public float speakerGain() {
		return speakerVolume.get().floatValue() / 100f;
	}

	public KeybindSetting acceptKey() {
		return acceptKey;
	}

	public KeybindSetting declineKey() {
		return declineKey;
	}

	public KeybindSetting muteKey() {
		return muteKey;
	}

	public KeybindSetting cameraKey() {
		return cameraKey;
	}

	public KeybindSetting hangupKey() {
		return hangupKey;
	}
}
