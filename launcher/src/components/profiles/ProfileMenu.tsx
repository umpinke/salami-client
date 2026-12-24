import { useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { createPortal } from "react-dom";
import type { Profile } from "../../types/profile";
import { SettingsContextMenu, type ContextMenuItem } from "../ui/SettingsContextMenu";

interface ProfileMenuProps {
  profile: Profile;
  isOpen: boolean;
  /** Linke obere Ecke im Fenster; das Menü rückt von selbst so weit, dass es ganz zu sehen ist. */
  position: { x: number; y: number };
  items: ContextMenuItem[];
  onClose: () => void;
  triggerButtonRef?: React.RefObject<HTMLButtonElement>;
}

const EDGE = 8;

/** Stelle für das Menü unter einem Knopf, rechtsbündig (Menübreite 200). */
export function menuBelow(button: HTMLElement) {
  const rect = button.getBoundingClientRect();
  return { x: rect.right - 200, y: rect.bottom + 4 };
}

/**
 * Das Menü eines Profils. Es liegt über der ganzen Seite, weil Band und Liste sonst Teile davon abschneiden würden.
 * Der erste Eintrag bekommt den Fokus, Pfeiltasten wandern, beim Schließen geht der Fokus zurück an den Knopf.
 */
export function ProfileMenu({ profile, isOpen, position, items, onClose, triggerButtonRef }: ProfileMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(position);

  useLayoutEffect(() => {
    const menu = ref.current?.querySelector<HTMLElement>(".look-menu");
    if (!isOpen || !menu) return;
    setPlace({
      x: Math.max(EDGE, Math.min(position.x, window.innerWidth - menu.offsetWidth - EDGE)),
      y: Math.max(EDGE, Math.min(position.y, window.innerHeight - menu.offsetHeight - EDGE)),
    });
    menu.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [isOpen, position.x, position.y]);

  if (!isOpen) return null;

  const close = () => {
    if (ref.current?.contains(document.activeElement)) triggerButtonRef?.current?.focus({ preventScroll: true });
    onClose();
  };

  // Klicks laufen in React auch durch ein Portal nach oben: sonst würde ein Menüpunkt die Zeile darunter anklicken
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();

  return createPortal(
    <div
      ref={ref}
      className="fixed left-0 top-0 z-[1001]"
      onClick={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          event.preventDefault();
          close();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const entries = [...ref.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = entries.indexOf(document.activeElement as HTMLElement) + step;
        entries[(next + entries.length) % entries.length]?.focus();
      }}
    >
      <SettingsContextMenu
        profile={profile}
        isOpen
        position={place}
        items={items}
        onClose={close}
        triggerButtonRef={triggerButtonRef}
      />
    </div>,
    document.body,
  );
}
