/**
 * Anruf-Teile für den Freunde-Reiter: Anrufen-Knopf je Freund und das Menü im Band
 * (Anrufe annehmen, Klingelton, Freunde ausschalten).
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { ToggleSwitch } from "../../components/ui/ToggleSwitch";
import { errorText, type Friend } from "../friends/friends-service";
import { useFriendsStore } from "../friends/friends-store";
import { useCallStore } from "./call-store";
import "./i18n";

/** Anrufen-Knopf: nur sichtbar, wenn dieses Fenster telefonieren kann und der Freund anrufbar ist. */
export function CallButton({ friend }: { friend: Friend }) {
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
      className="schnitt-icon-btn"
    >
      <Icon icon="solar:phone-linear" />
    </button>
  );
}

/** „Verbunden, Anrufe an“ als Knopf. Im Menü: Anrufe annehmen (Backend, `calls=1`), Klingelton, Freunde ausschalten. */
export function ConnectionMenu({ connected, onDisable }: { connected: boolean; onDisable: () => void }) {
  const { t } = useTranslation();
  const supported = useCallStore((s) => s.supported);
  const ringtone = useCallStore((s) => s.ringtone);
  const setRingtone = useCallStore((s) => s.setRingtone);
  const acceptCalls = useFriendsStore((s) => s.acceptCalls);
  const setAcceptCalls = useFriendsStore((s) => s.setAcceptCalls);
  /** Lage des offenen Menüs. Es hängt am `body`: im Band gälten dessen rote Flächen. */
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null);
  const open = place !== null;
  const [busy, setBusy] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setPlace(null);
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      buttonRef.current?.focus();
    };
    // Das Menü steht im Dokument weit hinter dem Knopf: ohne das käme man mit Tab nicht hinein
    menuRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [open]);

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

  const toggle = () => {
    const box = buttonRef.current?.getBoundingClientRect();
    setPlace(open || !box ? null : { top: box.bottom + 8, right: window.innerWidth - box.right });
  };

  return (
    <>
      <button ref={buttonRef} type="button" className="schnitt-connection" aria-expanded={open} onClick={toggle}>
        <span className="schnitt-status" data-status={connected ? "game" : "launcher"} aria-hidden="true" />
        {t(connected ? "salami.friends.connected" : "salami.friends.connecting")}
        {supported && <span>{t(acceptCalls ? "salami.calls.on" : "salami.calls.off")}</span>}
        <Icon icon="solar:alt-arrow-down-linear" aria-hidden="true" />
      </button>
      {place &&
        createPortal(
          <div ref={menuRef} className="look-menu schnitt-call-menu" role="group" aria-label={t("salami.friends.title")} style={{ position: "fixed", ...place }}>
            {supported && (
              <>
                <ToggleSwitch label={t("salami.calls.accept_calls")} checked={acceptCalls} disabled={busy} onChange={(on) => void toggleAccept(on)} size="sm" />
                <p>{t("salami.calls.accept_calls_hint")}</p>
                <ToggleSwitch label={t("salami.calls.ringtone")} checked={ringtone} onChange={setRingtone} size="sm" />
              </>
            )}
            <button
              type="button"
              className="look-menu-item"
              onClick={() => {
                setPlace(null);
                onDisable();
              }}
            >
              <Icon icon="solar:power-linear" />
              {t("salami.friends.disable")}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
