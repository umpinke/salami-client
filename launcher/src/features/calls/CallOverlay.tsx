/**
 * App-weite Anzeige der Anrufe (sitzt in `AppLayout`, bleibt beim Seitenwechsel):
 * eingehender Anruf als Banner oben, laufender Anruf als kleine Leiste unten rechts
 * (Name, Dauer, Stumm, Kamera, Ton und Geräte, Auflegen), danach kurz der Grund des Endes.
 *
 * Die Leiste sitzt etwas über dem unteren Rand, damit sie Eingabezeilen (Chat) und eine untere Navigation
 * nicht verdeckt.
 *
 * Ansatzpunkte für die Looks: `look-call` + `look-call--incoming | bar | ended`, `look-menu` (Geräte).
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";
import { useThemeStore } from "../../store/useThemeStore";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { KANTE_SOFT, SURFACE, hexAlpha, kante, mixHex, readableOn } from "../../components/ui/design-system";
import { SALAMI_COLORS } from "../../themes/salami/salami-theme";
import { CallFigure } from "./CallFigure";
import { useCallStore } from "./call-store";
import type { CallState } from "./call-machine";
import "./i18n";

const ACCEPT = "#3f8f4a";
const HANGUP = "#c0392b";

const card = {
  backgroundColor: SURFACE.solid,
  borderColor: SURFACE.lineStrong,
  borderRadius: "var(--border-radius)",
  boxShadow: "0 12px 32px rgba(0, 0, 0, 0.45)",
} as const;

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

function Avatar({ uuid, size }: { uuid: string; size: number }) {
  const url = usePlayerAvatar({ uuid, size: 64, overlay: true });
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden border-2"
      style={{ width: size, height: size, borderColor: SALAMI_COLORS.fat, backgroundColor: SURFACE.raised, borderRadius: "calc(var(--border-radius) * 0.8)" }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full" style={{ imageRendering: "pixelated" }} draggable={false} />
      ) : (
        <Icon icon="solar:user-bold" className="h-1/2 w-1/2 text-white/30" />
      )}
    </span>
  );
}

function RoundButton({
  icon,
  label,
  onClick,
  color,
  active,
  size = 40,
  disabled,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  color?: string;
  active?: boolean;
  size?: number;
  disabled?: boolean;
}) {
  const accent = useThemeStore((s) => s.accentColor.value);
  const fill = color ?? (active ? accent : null);
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      className="flex shrink-0 items-center justify-center transition-[filter,transform,background-color] duration-150 hover:brightness-110 active:translate-y-px disabled:opacity-40 motion-reduce:transition-none"
      style={{
        width: size,
        height: size,
        borderRadius: "var(--border-radius)",
        backgroundColor: fill ?? SURFACE.raised,
        color: fill ? readableOn(fill) : "rgba(255,255,255,0.85)",
        // Feste Signalfarben (Annehmen grün, Auflegen rot) mit eigener Kante: Knöpfe mit kante() färben die
        // Looks im Akzent um – dann sähen Annehmen und Ablehnen gleich aus.
        boxShadow: color ? `0 3px 0 ${mixHex(color, "#000000", 0.45)}` : fill ? kante(fill) : KANTE_SOFT,
      }}
    >
      <Icon icon={icon} className="h-5 w-5" />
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
    <div className="pointer-events-none fixed inset-x-0 top-14 z-[1100] flex justify-center px-4">
      <div
        role="alertdialog"
        aria-label={`${peer.name} ${t("salami.calls.incoming")}`}
        className="look-call look-call--incoming pointer-events-auto flex w-full max-w-md items-center gap-3 border p-3 animate-in fade-in slide-in-from-top-2 duration-200 motion-reduce:animate-none"
        style={card}
      >
        <Avatar uuid={peer.uuid} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-minecraft text-xl leading-none text-white">{peer.name}</p>
          <p className="mt-1.5 flex items-center gap-1.5 font-minecraft text-xs text-white/70">
            <Icon icon="solar:phone-calling-bold" className="h-3.5 w-3.5 motion-safe:animate-pulse" />
            {t("salami.calls.incoming")}
          </p>
        </div>
        <RoundButton
          icon={ringtone ? "solar:bell-bold" : "solar:bell-off-bold"}
          label={t("salami.calls.ringtone")}
          onClick={() => setRingtone(!ringtone)}
          active={false}
          size={34}
        />
        <RoundButton icon="solar:end-call-bold" label={t("salami.calls.decline")} onClick={decline} color={HANGUP} />
        <RoundButton icon="solar:phone-bold" label={t("salami.calls.accept")} onClick={accept} color={ACCEPT} />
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
    <div className="pointer-events-none fixed bottom-[76px] right-4 z-[1100] flex flex-col items-end gap-2">
      {showStage && (
        <div className="look-call look-call--stage pointer-events-auto relative overflow-hidden border" style={card}>
          <CallFigure uuid={peer.uuid} source="peer" figure={call.peerCam} width={220} height={250} />
          <span className="absolute left-2 top-2 bg-black/45 px-2 py-0.5 font-minecraft text-xs text-white" style={{ borderRadius: "var(--border-radius)" }}>
            {peer.name}
          </span>
          {call.camOn && ownUuid && (
            <div
              className="absolute bottom-2 right-2 overflow-hidden border"
              style={{ borderColor: SURFACE.lineStrong, borderRadius: "var(--border-radius)", backgroundColor: SURFACE.solidRaised }}
              title={t("salami.calls.cam_hint")}
            >
              <CallFigure uuid={ownUuid} source="own" figure width={72} height={86} />
              <span className="absolute inset-x-0 bottom-0 bg-black/45 text-center font-minecraft text-[10px] text-white/80">{t("salami.calls.you")}</span>
            </div>
          )}
        </div>
      )}

      {settingsOpen && <DeviceMenu onClose={() => setSettingsOpen(false)} />}

      <div className="look-call look-call--bar pointer-events-auto flex items-center gap-2 border p-2 pl-2.5" style={card} role="region" aria-label={peer.name}>
        <Avatar uuid={peer.uuid} size={36} />
        <div className="mr-1 min-w-0 w-[118px]">
          <p className="truncate font-minecraft text-base leading-tight text-white">{peer.name}</p>
          <p className="flex items-center gap-1 font-minecraft text-[11px] tabular-nums text-white/60">
            {call.peerMuted && <Icon icon="mdi:microphone-off" className="h-3 w-3" aria-label={t("salami.calls.peer_muted", { name: peer.name })} />}
            {status}
          </p>
        </div>
        <RoundButton
          icon={call.muted ? "mdi:microphone-off" : "solar:microphone-bold"}
          label={micError ? t("salami.calls.mic_error", { error: micError }) : t(call.muted ? "salami.calls.unmute" : "salami.calls.mute")}
          onClick={toggleMute}
          color={call.muted ? SALAMI_COLORS.fat : undefined}
          disabled={!active}
        />
        <RoundButton
          icon={call.camOn ? "solar:videocamera-record-bold" : "mdi:video-off"}
          label={call.camOn ? t("salami.calls.cam_on", { name: peer.name }) : `${t("salami.calls.cam_off")} – ${t("salami.calls.cam_hint")}`}
          onClick={toggleCam}
          active={call.camOn}
          disabled={!active}
        />
        <RoundButton icon="solar:tuning-2-bold" label={t("salami.calls.settings")} onClick={() => setSettingsOpen((v) => !v)} active={settingsOpen} />
        <RoundButton icon="solar:end-call-bold" label={t("salami.calls.hangup")} onClick={hangup} color={HANGUP} />
      </div>
      {micError && active && (
        <p className="pointer-events-auto max-w-[360px] border px-3 py-1.5 font-minecraft text-[11px] text-amber-200/90" style={card}>
          {t("salami.calls.mic_error", { error: micError })}
        </p>
      )}
    </div>
  );
}

/** Mikrofon, Lautsprecher, Lautstärke und Klingelton. */
function DeviceMenu({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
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
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void refreshDevices();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refreshDevices, onClose]);

  const select = (label: string, value: string | null, list: { id: string; label: string }[], onChange: (id: string | null) => void) => (
    <label className="block">
      <span className="mb-1 block font-minecraft text-xs text-white/55">{label}</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="look-input h-9 w-full border bg-black/30 px-2 font-minecraft text-sm text-white outline-none"
        style={{ borderColor: SURFACE.line, borderRadius: "var(--border-radius)" }}
      >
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
    <div ref={ref} className="look-menu pointer-events-auto w-[300px] space-y-3 border p-3" style={card}>
      <p className="font-minecraft text-sm text-white">{t("salami.calls.settings")}</p>
      {select(t("salami.calls.microphone"), micId, devices.mics, setMic)}
      {devices.canPickSpeaker && select(t("salami.calls.speaker"), speakerId, devices.speakers, setSpeaker)}
      <label className="block">
        <span className="mb-1 flex justify-between font-minecraft text-xs text-white/55">
          {t("salami.calls.volume")}
          <span className="tabular-nums">{Math.round(volume * 100)} %</span>
        </span>
        <input
          type="range"
          min={0}
          max={150}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          className="w-full"
          style={{ accentColor: accent }}
        />
      </label>
      <label className="flex cursor-pointer items-center gap-2 font-minecraft text-sm text-white/85">
        <input type="checkbox" checked={ringtone} onChange={(e) => setRingtone(e.target.checked)} style={{ accentColor: accent }} />
        {t("salami.calls.ringtone")}
      </label>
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
    <div className="pointer-events-none fixed bottom-[76px] right-4 z-[1100]">
      <button
        type="button"
        onClick={dismiss}
        className={cn(
          "look-call look-call--ended pointer-events-auto flex max-w-[360px] items-center gap-3 border p-2.5 pr-4 text-left animate-in fade-in duration-150 motion-reduce:animate-none",
        )}
        style={card}
      >
        <Avatar uuid={peer.uuid} size={32} />
        <span className="flex items-center gap-2 font-minecraft text-sm text-white/85">
          <Icon
            icon={missed ? "solar:phone-calling-rounded-bold" : "solar:end-call-bold"}
            className="h-4 w-4 shrink-0"
            style={{ color: missed ? hexAlpha(SALAMI_COLORS.fat, 0.9) : HANGUP }}
          />
          {t(`salami.calls.reason.${key}`, { name: peer.name })}
        </span>
      </button>
    </div>
  );
}
