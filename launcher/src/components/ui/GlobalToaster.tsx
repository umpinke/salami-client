"use client";

import type React from "react";
import { useEffect, useRef } from "react";
import { toast as hotToast, Toaster as HotToaster } from "react-hot-toast";
import { gsap } from "gsap";
import { useThemeStore } from "../../store/useThemeStore";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";
import {
  getBorderRadiusClass,
  createRadiusStyle,
  getToastVariantStyles,
  getToastBaseStyles,
  TOAST_BASE_CLASSES
} from "./design-system";

function PlayerToastContent({ message, uuid }: { message: string; uuid: string }) {
  const avatarUrl = usePlayerAvatar({ uuid, size: 32 });

  return (
    <div className="flex items-center gap-3">
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          className="w-8 h-8 rounded flex-shrink-0"
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        <div className="w-8 h-8 rounded flex-shrink-0 bg-white/20 animate-pulse" />
      )}
      <span>{message}</span>
    </div>
  );
}

export const toast = {
  success: (message: string) => {
    const id = hotToast.success(message);
    animateToast(id);
    return id;
  },
  error: (message: string) => {
    const id = hotToast.error(message);
    animateToast(id);
    return id;
  },
  loading: (message: string) => {
    const id = hotToast.loading(message);
    animateToast(id);
    return id;
  },
  info: (message: string) => {
    const id = hotToast(message);
    animateToast(id);
    return id;
  },
  player: (message: string, uuid: string) => {
    const id = hotToast(
      (t) => <PlayerToastContent message={message} uuid={uuid} />,
      { duration: 3000 }
    );
    animateToast(id);
    return id;
  },
  custom: (message: string, icon?: React.ReactNode) => {
    const id = hotToast.custom((t) => (
      <div className="flex items-center gap-3">
        {icon && <div className="flex-shrink-0">{icon}</div>}
        <span>{message}</span>
      </div>
    ));
    animateToast(id);
    return id;
  },
  dismiss: (id?: string) => {
    hotToast.dismiss(id);
  },
};

function animateToast(id: string) {
  setTimeout(() => {
    const toastElement = document.getElementById(`toast-${id}`);
    if (toastElement) {
      gsap.fromTo(
        toastElement,
        {
          x: 50,
          opacity: 0,
          scale: 0.95,
        },
        {
          x: 0,
          opacity: 1,
          scale: 1,
          duration: 0.4,
          ease: "power2.out",
        },
      );
    }
  }, 10);
}

export function GlobalToaster() {
  const accentColor = useThemeStore((state) => state.accentColor);
  const borderRadius = useThemeStore((state) => state.borderRadius);
  const isBackgroundAnimationEnabled = useThemeStore(
    (state) => state.isBackgroundAnimationEnabled,
  );
  const toasterRef = useRef<HTMLDivElement>(null);

  const borderRadiusStyle = createRadiusStyle(borderRadius);
  const borderRadiusClass = getBorderRadiusClass(borderRadius);
  const baseStyles = getToastBaseStyles({ accentColor: accentColor.value, borderRadius });

  useEffect(() => {
    if (!isBackgroundAnimationEnabled) return;

    const toasts = document.querySelectorAll('[id^="toast-"]');
    toasts.forEach((toast) => {
      gsap.to(toast, {
        backgroundColor: `${accentColor.value}30`,
        borderColor: `${accentColor.value}80`,
        borderBottomColor: accentColor.value,
        duration: 0.2,
        ease: "power2.out",
      });
    });
  }, [accentColor, isBackgroundAnimationEnabled]);

  return (
    <div ref={toasterRef}>
      <HotToaster
        position="bottom-right"
        toastOptions={{
          // Ansatzpunkt für die Looks: look-toast (+ look-toast--success | error | loading)
          className: `look-toast ${TOAST_BASE_CLASSES} ${borderRadiusClass}`,
          style: baseStyles,
          success: {
            className: `look-toast look-toast--success ${TOAST_BASE_CLASSES} ${borderRadiusClass}`,
            style: {
              ...getToastVariantStyles("success", accentColor.value),
              boxShadow: "none",
              ...borderRadiusStyle,
            },
            iconTheme: {
              primary: "var(--schnitt-online)",
              secondary: "var(--schnitt-auf-creme)",
            },
          },
          error: {
            className: `look-toast look-toast--error ${TOAST_BASE_CLASSES} ${borderRadiusClass}`,
            style: {
              ...getToastVariantStyles("error", accentColor.value),
              boxShadow: "none",
              ...borderRadiusStyle,
            },
            iconTheme: { primary: "var(--schnitt-fehler)", secondary: "var(--schnitt-auf-creme)" },
          },
          loading: {
            className: `look-toast look-toast--loading ${TOAST_BASE_CLASSES} ${borderRadiusClass}`,
            style: {
              ...getToastVariantStyles("default", accentColor.value),
              boxShadow: "none",
              ...borderRadiusStyle,
            },
            iconTheme: { primary: "var(--schnitt-akzent-hell)", secondary: "var(--schnitt-feld-hell)" },
            duration: Infinity,
          },
          duration: 3000,
        }}
      />
    </div>
  );
}
