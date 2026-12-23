"use client";

import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";
import { IconButton } from "./buttons/IconButton";

interface ModalProps {
  title: string;
  titleIcon?: React.ReactNode;
  titleSubtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: "sm" | "md" | "lg" | "xl" | "full";
  closeOnClickOutside?: boolean;
  headerActions?: React.ReactNode;
  variant?: "default" | "flat" | "3d";
  className?: string;
  contentClassName?: string;
}

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Einheitliches Dialogfenster: Titel links, Schließen rechts, Knöpfe unten rechts (Hauptaktion zuletzt, `variant="3d"`). */
export function Modal({
  title,
  titleIcon,
  titleSubtitle,
  onClose,
  children,
  footer,
  width = "md",
  closeOnClickOutside = true,
  headerActions,
  variant = "default",
  className,
  contentClassName,
}: ModalProps) {
  const { t } = useTranslation();
  const modalRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const mouseDownTargetRef = useRef<EventTarget | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isClosing) {
        handleClose();
      }
    };
    
    if (closeOnClickOutside !== false) {
      window.addEventListener("keydown", handleEscape);
    }

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [closeOnClickOutside, isClosing]);

  useEffect(() => {
    const recordMouseDownTarget = (event: MouseEvent) => {
      mouseDownTargetRef.current = event.target;
    };

    document.addEventListener('mousedown', recordMouseDownTarget, true);

    return () => {
      document.removeEventListener('mousedown', recordMouseDownTarget, true);
      mouseDownTargetRef.current = null;
    };
  }, []);

  // Tastatur: Der Fokus springt in den Dialog und geht beim Schließen zurück, wo er war
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(before)) panel.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected && (!document.activeElement || document.activeElement === document.body)) {
        before.focus({ preventScroll: true });
      }
    };
  }, []);

  // Nächster Schritt im selben Fenster: der gedrückte Knopf ist weg, der Fokus soll trotzdem im Dialog bleiben
  useEffect(() => {
    if (document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true });
  }, [title]);

  // Wird der gedrückte Knopf beim Laden gesperrt oder ersetzt, fällt der Fokus aus dem Dialog; Tab holt ihn zurück
  useEffect(() => {
    const recoverFocus = (e: KeyboardEvent) => {
      const open = document.querySelectorAll(".look-modal");
      if (e.key === "Tab" && document.activeElement === document.body && open[open.length - 1] === panelRef.current) {
        panelRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", recoverFocus);
    return () => window.removeEventListener("keydown", recoverFocus);
  }, []);

  // Tab läuft im Kreis durch den Dialog, nicht in die Seite dahinter
  const keepFocusInside = (e: React.KeyboardEvent) => {
    const panel = panelRef.current;
    const active = document.activeElement;
    if (e.key !== "Tab" || !panel || !panel.contains(active)) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
    if (items.length === 0) return;
    const last = items[items.length - 1];
    if (e.shiftKey && (active === items[0] || active === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      items[0].focus();
    }
  };

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    onClose();
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (
      closeOnClickOutside &&
      e.target === modalRef.current &&
      mouseDownTargetRef.current === modalRef.current &&
      !isClosing
    ) {
      e.stopPropagation();
      handleClose();
    }
  };

  const widthClasses = {
    sm: "max-w-lg",
    md: "max-w-2xl",
    lg: "max-w-3xl",
    xl: "max-w-5xl",
    full: "max-w-[95vw] w-full",
  };

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/70"
      onClick={handleBackdropClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={keepFocusInside}
        className={cn(
          "look-modal relative flex flex-col w-full overflow-hidden max-h-[90vh]",
          widthClasses[width],
          className,
        )}
      >
        <div
          className="look-modal-head flex flex-shrink-0 items-center justify-between gap-4"
        >
          <div className="flex min-w-0 items-center space-x-3">
            {titleIcon && <span className="look-modal-icon flex flex-shrink-0 items-center">{titleIcon}</span>}
            <div className="flex min-w-0 flex-col">
              <h2 id={titleId}>{title}</h2>
              {titleSubtitle && <div className="mt-0.5">{titleSubtitle}</div>}
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center space-x-2">
            {headerActions}
            <IconButton
              icon={<Icon icon="lucide:x" />}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              variant="ghost"
              size="sm"
              className="look-modal-close"
              aria-label={t('common.close_modal')}
            />
          </div>
        </div>

        <div
          className={cn("look-modal-body flex-1 overflow-y-auto custom-scrollbar", contentClassName)}
        >
          {children}
        </div>

        {footer && (
          <div className="look-modal-foot flex-shrink-0">{footer}</div>
        )}
      </div>
    </div>
  );
}
