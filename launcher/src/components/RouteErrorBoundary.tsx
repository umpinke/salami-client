"use client";

import { useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BRAND } from "../config/salami";
import { WindowButtons } from "./layout/WindowButtons";
import { Button } from "./ui/buttons/Button";
import { Disc } from "../themes/looks/anschnitt/PageHead";

// Friendly fallback used by `errorElement` on the root route. Replaces the
// React Router default "Hey developer" screen so users can recover (reload /
// go home) and devs see a stack trace in non-prod builds.
export function RouteErrorBoundary() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [detailsOpen, setDetailsOpen] = useState(false);

  const { title, message, stack } = useMemo(() => normalizeError(error, t), [error, t]);

  const isDev = import.meta.env.DEV;

  return (
    <div className="schnitt-fehler">
      <header className="look-welcome-bar" data-tauri-drag-region>
        <img src="/salami-logo-64.png" alt="" />
        <span>{BRAND.name}</span>
        <WindowButtons />
      </header>
      <div className="schnitt-fehler-band">
        <Disc />
        <h1>{title}</h1>
      </div>
      <div className="schnitt-fehler-blatt">
        <p className="schnitt-dlg-text select-text break-words">{message}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button variant="3d" onClick={() => navigate("/play")}>{t("errorBoundary.goHome")}</Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>{t("errorBoundary.reload")}</Button>
          <Button variant="secondary" onClick={() => navigate(-1)}>{t("errorBoundary.back")}</Button>
        </div>

        {isDev && stack && (
          <div className="mt-6">
            <button type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(v => !v)} className="schnitt-dlg-link">
              {t("errorBoundary.details")}
              <Icon icon={detailsOpen ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"} />
            </button>
            {detailsOpen && <pre className="schnitt-fehler-stack">{stack}</pre>}
          </div>
        )}
      </div>
    </div>
  );
}

function normalizeError(
  error: unknown,
  t: (key: string, opts?: Record<string, unknown>) => string,
): { title: string; message: string; stack: string | null } {
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      return {
        title: t("errorBoundary.notFoundTitle"),
        message: t("errorBoundary.notFoundMessage"),
        stack: null,
      };
    }
    return {
      title: t("errorBoundary.titleRoute", { status: error.status }),
      message: error.statusText || String(error.data ?? ""),
      stack: null,
    };
  }
  if (error instanceof Error) {
    return {
      title: t("errorBoundary.title"),
      message: error.message || t("errorBoundary.unknown"),
      stack: error.stack ?? null,
    };
  }
  return {
    title: t("errorBoundary.title"),
    message: typeof error === "string" ? error : t("errorBoundary.unknown"),
    stack: null,
  };
}
