/**
 * Anruf-Teile für den Freunde-Reiter: Anrufen-Knopf je Freund und das kleine Menü „Anrufe“
 * (Anrufe annehmen, Klingelton) im Kopf der Liste.
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useThemeStore } from "../../store/useThemeStore";
import { KANTE_SOFT, SURFACE } from "../../components/ui/design-system";
import { errorText, type Friend } from "../friends/friends-service";
import { useFriendsStore } from "../friends/friends-store";
import { useCallStore } from "./call-store";
import "./i18n";

/** Anrufen-Knopf: nur sichtbar, wenn dieses Fenster telefonieren kann und der Freund anrufbar ist. */
export function CallButton({ friend, size = 32 }: { friend: Friend; size?: number }) {
  const { t } = useTranslation();
  const supported = useCallStore((s) => s.supported);
  const busy = useCallStore((s) => s.call.phase !== "idle" && s.call.phase !== "ended");
  const dial = useCallStore((s) => s.dial);
  if (!supported || !friend.callable || !friend.online) return null;
  const label = t("salami.calls.call_name", { name: friend.name });
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={busy}
      onClick={(event) => {
        event.stopPropagation();
        dial({ uuid: friend.uuid, name: friend.name });
      }}
      className="flex shrink-0 items-center justify-center bg-black/30 text-white/80 transition-colors duration-150 hover:bg-black/50 hover:text-white disabled:opacity-40 motion-reduce:transition-none"
      style={{ width: size, height: size }}
    >
      <Icon icon="solar:phone-bold" className="h-[18px] w-[18px]" />
    </button>
  );
}

/** Menü „Anrufe“: Anrufe annehmen (Backend, `calls=1`) und Klingelton. */
export function CallSettingsButton() {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
  const supported = useCallStore((s) => s.supported);
  const ringtone = useCallStore((s) => s.ringtone);
  const setRingtone = useCallStore((s) => s.setRingtone);
  const acceptCalls = useFriendsStore((s) => s.acceptCalls);
  const setAcceptCalls = useFriendsStore((s) => s.setAcceptCalls);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!supported) return null;

  const toggleAccept = async (accept: boolean) => {
    setBusy(true);
    try {
      await setAcceptCalls(accept);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={t("salami.calls.menu")}
        aria-label={t("salami.calls.menu")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 w-7 items-center justify-center bg-black/30 text-white/70 transition-colors hover:bg-black/50 hover:text-white"
      >
        <Icon icon={acceptCalls ? "solar:phone-bold" : "solar:phone-rounded-linear"} className="h-4 w-4" />
      </button>
      {open && (
        <div
          className="look-menu absolute right-0 top-9 z-50 w-[270px] space-y-2.5 border p-3"
          style={{ backgroundColor: SURFACE.solid, borderColor: SURFACE.lineStrong, borderRadius: "var(--border-radius)", boxShadow: KANTE_SOFT }}
        >
          <label className="flex cursor-pointer items-center gap-2 font-minecraft text-sm text-white">
            <input
              type="checkbox"
              checked={acceptCalls}
              disabled={busy}
              onChange={(e) => void toggleAccept(e.target.checked)}
              style={{ accentColor: accent }}
            />
            {t("salami.calls.accept_calls")}
          </label>
          <p className="text-xs leading-relaxed text-white/55">{t("salami.calls.accept_calls_hint")}</p>
          <label className="flex cursor-pointer items-center gap-2 font-minecraft text-sm text-white">
            <input type="checkbox" checked={ringtone} onChange={(e) => setRingtone(e.target.checked)} style={{ accentColor: accent }} />
            {t("salami.calls.ringtone")}
          </label>
        </div>
      )}
    </div>
  );
}
