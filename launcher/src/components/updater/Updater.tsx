"use client";

import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useThemeStore } from "../../store/useThemeStore";
import { useFontStore } from "../../store/font-store";
import { gsap } from "gsap";
import { Button } from "../ui/buttons/Button";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n/i18n";
import { formatDecimal } from "../../utils/format-file-size";
import { Disc } from "../../themes/looks/anschnitt/PageHead";

interface UpdaterStatusPayload {
  message: string;
  status:
    | "checking"
    | "downloading"
    | "installing"
    | "uptodate"
    | "pending"
    | "error"
    | "finished"
    | "close";
  progress?: number;
  total?: number;
  chunk?: number;
}

// The backend sends English status texts; show the known ones in the UI language.
const UPDATER_MESSAGES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Checking for .* updates\.\.\.$/, () => i18n.t('updater.checking')],
  [/^Update found, preparing download\.\.\.$/, () => i18n.t('updater.preparing')],
  [/^Update (.+) found!$/, (m) => i18n.t('updater.found', { version: m[1] })],
  [/^Downloading update: (\d+) bytes$/, (m) => i18n.t('updater.downloading_size', { mb: formatDecimal(Number(m[1]) / (1024 * 1024)) })],
  [/^Installation complete\.$/, () => i18n.t('updater.installed')],
  [/^(Update installed successfully!|Update successful\.)$/, () => i18n.t('updater.success')],
  [/^Application is up to date\.$/, () => i18n.t('updater.up_to_date')],
  [/^Update check timed out\. Starting without update\.$/, () => i18n.t('updater.timed_out')],
  [/^Update download\/install failed: ([\s\S]+)$/, (m) => i18n.t('updater.failed', { error: m[1] })],
  [/^Update check error: ([\s\S]+)$/, (m) => i18n.t('updater.check_failed', { error: m[1] })],
];

function translateUpdaterMessage(message: string): string {
  for (const [pattern, render] of UPDATER_MESSAGES) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  return message;
}

export default function Updater() {
  const { t } = useTranslation();
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] =
    useState<UpdaterStatusPayload["status"]>("checking");
  const [isThemeLoaded, setIsThemeLoaded] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);
  const appWindow = getCurrentWindow();
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const accentColor = useThemeStore((state) => state.accentColor);

  useEffect(() => {
    const checkThemeLoaded = () => {
      if (accentColor && accentColor.value) {
        setIsThemeLoaded(true);
        return;
      }
      setTimeout(checkThemeLoaded, 50);
    };
    checkThemeLoaded();
  }, [accentColor]);

  useEffect(() => {
    useFontStore.getState().applyFontToDOM();
  }, []);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    const unlistenPromise = listen<UpdaterStatusPayload>(
      "updater_status",
      (event) => {
        const {
          message,
          status: newStatus,
          progress: eventProgress,
        } = event.payload;

        if (closeTimerRef.current) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }

        setStatusMessage(translateUpdaterMessage(message));
        setStatus(newStatus);

        if (
          newStatus === "downloading" &&
          typeof eventProgress === "number" &&
          eventProgress >= 0 &&
          eventProgress <= 100
        ) {
          setProgress(eventProgress);
          setStatusMessage(t('updater.downloading', { progress: eventProgress }));

          if (progressRef.current) {
            gsap.to(progressRef.current, {
              width: `${eventProgress}%`,
              duration: 0.3,
              ease: "power1.out",
            });
          }
        } else {
          setProgress(null);
        }

        switch (newStatus) {
          case "uptodate":
          case "finished":
            appWindow
              .close()
              .catch((err: Error) =>
                console.error(
                  "Failed to close updater window on completion:",
                  err,
                ),
              );
            break;
          case "error":
            break;
          case "close":
            appWindow
              .close()
              .catch((err: Error) =>
                console.error(
                  "Failed to close updater window on 'close' event:",
                  err,
                ),
              );
            break;
        }
      },
    );

    return () => {
      unlistenPromise
        .then((f) => f())
        .catch((err: Error) =>
          console.error("Failed to unlisten updater events:", err),
        );
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, [appWindow]);

  const handleManualClose = () => {
    appWindow
      .close()
      .catch((err: Error) =>
        console.error("Failed to close updater window:", err),
      );
  };

  if (!isThemeLoaded) {
    return <div className="look-updater" />;
  }

  const done = status === "uptodate" || status === "finished";

  return (
    <div className="look-updater" data-status={status}>
      <div className="look-updater-band" data-tauri-drag-region>
        <span className="look-updater-brand">
          <img src="/salami-logo-64.png" alt="" />
          Salami Client
        </span>
        <Disc />
      </div>
      <div className="look-updater-sheet">
        <h1>{t('updater.title')}</h1>
        <p className="look-updater-status" role="status" title={statusMessage || undefined}>
          {done ? t('updater.complete') : statusMessage || t('updater.initializing')}
        </p>
        {progress !== null && (
          <span className="schnitt-bar">
            <span ref={progressRef} style={{ width: `${progress}%` }} />
          </span>
        )}
        {status === "error" && (
          <Button variant="3d" onClick={handleManualClose}>
            {t('common.close')}
          </Button>
        )}
      </div>
    </div>
  );
}
