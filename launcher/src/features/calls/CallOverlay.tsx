/**
 * App-weite Anzeige der Anrufe (sitzt in `AppLayout`, bleibt beim Seitenwechsel):
 * eingehender Anruf als Banner oben, laufender Anruf als kleine Leiste unten rechts
 * (Name, Dauer, Stumm, Kamera, Ton und Geräte, Auflegen), danach kurz der Grund des Endes.
 *
 * Die Leiste sitzt etwas über dem unteren Rand, damit sie Eingabezeilen (Chat) und eine untere Navigation
 * nicht verdeckt.
 *
 * Aussehen: `schnitt-call…` in freunde.css. Annehmen ist grün, Auflegen rot, unabhängig vom Akzent.
 */
import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { ToggleSwitch } from "../../components/ui/ToggleSwitch";
import { PlayerFace } from "../friends/PlayerFace";
import { CallFigure } from "./CallFigure";
import { useCallStore } from "./call-store";
import type { CallState } from "./call-machine";
import "./i18n";

export function CallOverlay() {
  const init = useCallStore((s) => s.init);
  const call = useCallStore((s) => s.call);

  useEffect(() => {
    init();
  }, [init]);

  if (call.phase === "idle" || !call.peer) return null;
  if (call.phase === "incoming") return <IncomingBanner call={call} />;
  if (call.phase === "ended") return <EndedNotice call={call} />;
  return <CallBar call={call} />;
}

function RoundButton({
  icon,
  label,
  onClick,
  tone,
  active,
  disabled,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  tone?: "accept" | "hangup";
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="schnitt-icon-btn" data-tone={tone} title={label} aria-label={label} aria-pressed={active} onClick={onClick} disabled={disabled}>
      <Icon icon={icon} />
    </button>
  );
}

function IncomingBanner({ call }: { call: CallState }) {
  const { t } = useTranslation();
  const accept = useCallStore((s) => s.accept);
  const decline = useCallStore((s) => s.decline);
  const ringtone = useCallStore((s) => s.ringtone);
  const setRingtone = useCallStore((s) => s.setRingtone);
  const peer = call.peer!;

  return (
    <div className="schnitt-call-top">
      <div role="alertdialog" aria-label={`${peer.name} ${t("salami.calls.incoming")}`} className="schnitt-call schnitt-call--incoming">
        <PlayerFace uuid={peer.uuid} size={48} />
        <div className="schnitt-call-name">
          <b title={peer.name}>{peer.name}</b>
          <span>{t("salami.calls.incoming")}</span>
        </div>
        <RoundButton
          icon={ringtone ? "solar:bell-linear" : "solar:bell-off-linear"}
          label={t("salami.calls.ringtone")}
          onClick={() => setRingtone(!ringtone)}
        />
        <RoundButton icon="solar:end-call-linear" label={t("salami.calls.decline")} onClick={decline} tone="hangup" />
        <RoundButton icon="solar:phone-linear" label={t("salami.calls.accept")} onClick={accept} tone="accept" />
      </div>
    </div>
  );
}

function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function CallBar({ call }: { call: CallState }) {
  const { t } = useTranslation();
  const hangup = useCallStore((s) => s.hangup);
  const toggleMute = useCallStore((s) => s.toggleMute);
  const toggleCam = useCallStore((s) => s.toggleCam);
  const micError = useCallStore((s) => s.micError);
  const ownUuid = useMinecraftAuthStore((s) => s.activeAccount?.id ?? null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const active = call.phase === "active";
  const now = useNow(active);
  const peer = call.peer!;

  const status = active
    ? formatDuration(now - (call.connectedAt ?? now))
    : t(call.phase === "outgoing" ? "salami.calls.ringing" : "salami.calls.connecting");
  const showStage = active && (call.peerCam || call.camOn);

  return (
    <div className="schnitt-call-corner">
      {showStage && (
        <div className="schnitt-call schnitt-call--stage">
          <CallFigure uuid={peer.uuid} source="peer" figure={call.peerCam} width={220} height={250} />
          <b title={peer.name}>{peer.name}</b>
          {call.camOn && ownUuid && (
            <div className="schnitt-call-self" title={t("salami.calls.cam_hint")}>
              <CallFigure uuid={ownUuid} source="own" figure width={72} height={86} />
              <span>{t("salami.calls.you")}</span>
            </div>
          )}
        </div>
      )}

      {settingsOpen && <DeviceMenu onClose={() => setSettingsOpen(false)} />}

      <div className="schnitt-call schnitt-call--bar" role="region" aria-label={peer.name}>
        <PlayerFace uuid={peer.uuid} />
        <div className="schnitt-call-name">
          <b title={peer.name}>{peer.name}</b>
          <span>
            {call.peerMuted && <Icon icon="mdi:microphone-off" aria-label={t("salami.calls.peer_muted", { name: peer.name })} />}
            {status}
          </span>
        </div>
        <RoundButton
          icon={call.muted ? "mdi:microphone-off" : "solar:microphone-linear"}
          label={micError ? t("salami.calls.mic_error", { error: micError }) : t(call.muted ? "salami.calls.unmute" : "salami.calls.mute")}
          onClick={toggleMute}
          active={call.muted}
          disabled={!active}
        />
        <RoundButton
          icon={call.camOn ? "solar:videocamera-record-linear" : "mdi:video-off"}
          label={call.camOn ? t("salami.calls.cam_on", { name: peer.name }) : `${t("salami.calls.cam_off")} – ${t("salami.calls.cam_hint")}`}
          onClick={toggleCam}
          active={call.camOn}
          disabled={!active}
        />
        <RoundButton icon="solar:tuning-2-linear" label={t("salami.calls.settings")} onClick={() => setSettingsOpen((v) => !v)} active={settingsOpen} />
        <RoundButton icon="solar:end-call-linear" label={t("salami.calls.hangup")} onClick={hangup} tone="hangup" />
      </div>
      {micError && active && <p className="schnitt-call schnitt-call--note">{t("salami.calls.mic_error", { error: micError })}</p>}
    </div>
  );
}

/** Mikrofon, Lautsprecher, Lautstärke und Klingelton. */
function DeviceMenu({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const devices = useCallStore((s) => s.devices);
  const micId = useCallStore((s) => s.micId);
  const speakerId = useCallStore((s) => s.speakerId);
  const volume = useCallStore((s) => s.volume);
  const ringtone = useCallStore((s) => s.ringtone);
  const setMic = useCallStore((s) => s.setMic);
  const setSpeaker = useCallStore((s) => s.setSpeaker);
  const setVolume = useCallStore((s) => s.setVolume);
  const setRingtone = useCallStore((s) => s.setRingtone);
  const refreshDevices = useCallStore((s) => s.refreshDevices);

  useEffect(() => {
    void refreshDevices();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refreshDevices, onClose]);

  const select = (label: string, value: string | null, list: { id: string; label: string }[], onChange: (id: string | null) => void) => (
    <label className="schnitt-call-field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="look-input">
        <option value="">{t("salami.calls.default_device")}</option>
        {list.map((device, i) => (
          <option key={device.id} value={device.id}>
            {device.label || t("salami.calls.device", { n: i + 1 })}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="look-menu schnitt-call-menu">
      <h3>{t("salami.calls.settings")}</h3>
      {select(t("salami.calls.microphone"), micId, devices.mics, setMic)}
      {devices.canPickSpeaker && select(t("salami.calls.speaker"), speakerId, devices.speakers, setSpeaker)}
      <label className="schnitt-call-field">
        <span>
          {t("salami.calls.volume")}
          <span>{Math.round(volume * 100)} %</span>
        </span>
        <input
          type="range"
          className="look-range-native"
          min={0}
          max={150}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
        />
      </label>
      <ToggleSwitch label={t("salami.calls.ringtone")} checked={ringtone} onChange={setRingtone} size="sm" />
    </div>
  );
}

function EndedNotice({ call }: { call: CallState }) {
  const { t } = useTranslation();
  const dismiss = useCallStore((s) => s.dismiss);
  const peer = call.peer!;
  const reason = call.reason ?? "unknown";
  const key = reason === "timeout" && call.direction === "out" ? "timeout_out" : reason;
  const missed = call.direction === "in" && (reason === "timeout" || reason === "canceled");

  return (
    <div className="schnitt-call-corner">
      <button type="button" onClick={dismiss} className="schnitt-call schnitt-call--ended" data-missed={missed || undefined}>
        <PlayerFace uuid={peer.uuid} size={32} />
        <Icon icon={missed ? "solar:phone-calling-rounded-linear" : "solar:end-call-linear"} aria-hidden="true" />
        <span>{t(`salami.calls.reason.${key}`, { name: peer.name })}</span>
      </button>
    </div>
  );
}
