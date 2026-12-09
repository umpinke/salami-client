"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { listen } from "@tauri-apps/api/event";
import { useThemeStore } from "../../store/useThemeStore";
import { SURFACE, kante } from "../ui/design-system";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import {
  RUST_BETA_MC_VERSION,
  RustBetaService,
  errorText,
  useRustBetaStore,
  type RustBetaProgress,
} from "./rust-beta-service";
import "./i18n";

/** Fehlertext ohne das „Other error:“ des Backends. */
const cleanError = (error: unknown) => errorText(error).replace(/^Other error:\s*/, "");

/** Startseite: „In Rust spielen“ – nur, wenn Rust Beta in den Einstellungen an ist. */
export function RustBetaPlayCard() {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
  const { enabled, loaded, load } = useRustBetaStore();
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<RustBetaProgress | null>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    RustBetaService.status()
      .then((s) => {
        if (!active) return;
        setSupported(s.supported);
        setBusy(s.busy);
        setRunning(s.running);
      })
      .catch(() => {});
    const unlisten = [
      listen<RustBetaProgress>("rust_beta_progress", (e) => setProgress(e.payload)),
      listen("rust_beta_started", () => {
        setRunning(true);
        setBusy(false);
        setProgress(null);
      }),
      listen("rust_beta_exited", () => setRunning(false)),
    ];
    return () => {
      active = false;
      unlisten.forEach((p) => void p.then((off) => off()));
    };
  }, [enabled]);

  if (!enabled || !supported) return null;

  const play = async () => {
    setBusy(true);
    setProgress(null);
    try {
      await RustBetaService.play();
    } catch (e) {
      toast.error(t("rust_beta.failed", { error: cleanError(e) }));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  };

  const disabled = busy || running;
  const fraction = progress?.fraction ?? null;

  return (
    <div
      className="look-card w-[300px] p-3"
      style={{ background: SURFACE.solid, border: `1px solid ${SURFACE.line}`, borderRadius: "var(--border-radius)" }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-minecraft text-sm text-white">{t("rust_beta.title")}</span>
        <DeliLabel tone="red" size="sm">
          {t("rust_beta.badge")}
        </DeliLabel>
      </div>
      <button
        type="button"
        onClick={() => void play()}
        disabled={disabled}
        className="look-btn look-btn--accent flex w-full items-center gap-3 px-3 py-2 text-left font-minecraft text-white transition-transform active:translate-y-px disabled:opacity-70"
        style={{ background: accent, boxShadow: kante(accent), borderRadius: "var(--border-radius)" }}
      >
        <Icon
          icon={busy ? "solar:refresh-bold" : running ? "solar:gamepad-bold" : "solar:play-bold"}
          className={`h-5 w-5 flex-shrink-0 ${busy ? "animate-spin" : ""}`}
        />
        <span className="flex min-w-0 flex-col">
          <span className="text-base leading-tight">
            {running ? t("rust_beta.running") : busy ? t("rust_beta.preparing") : t("rust_beta.play")}
          </span>
          <span className="truncate text-xs opacity-80">
            {t("rust_beta.play.subtitle", { version: RUST_BETA_MC_VERSION })}
          </span>
        </span>
      </button>
      {busy && progress && (
        <div className="mt-2">
          <div className="truncate font-minecraft text-xs text-white/70" title={progress.message}>
            {progress.message}
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: SURFACE.raised }}>
            <div
              className={`h-full rounded-full ${fraction == null ? "w-1/3 animate-pulse" : ""}`}
              style={{ background: accent, width: fraction == null ? undefined : `${Math.round(fraction * 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
