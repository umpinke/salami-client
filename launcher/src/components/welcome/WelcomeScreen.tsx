"use client";

import { BRAND } from "../../config/salami";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useWelcomeStore } from "../../store/welcome-store";
import { useAddMinecraftAccount } from "../../hooks/useAddMinecraftAccount";
import { Disc } from "../../themes/looks/anschnitt/PageHead";
import { Button } from "../ui/buttons/Button";
import { WindowButtons } from "../layout/WindowButtons";

/** Selling points on the hero half. Icons come from the offline bundle. */
const HIGHLIGHTS = [
  { icon: "solar:widget-add-linear", key: "mods" },
  { icon: "solar:hanger-2-linear", key: "capes" },
  { icon: "solar:bolt-linear", key: "fps" },
  { icon: "solar:layers-linear", key: "versions" },
] as const;

/**
 * Full-screen greeting for a launcher start with no account linked.
 *
 * Sits above the whole app rather than replacing the routed tree, so the
 * launcher boots normally behind it and dismissing costs nothing. It covers
 * the custom titlebar, so it carries its own drag region and window controls —
 * otherwise the window could not be moved or closed from here.
 *
 * Aufbau wie „Spielen“: links die rote Bühne mit der Scheibe, rechts das Blatt mit der Anmeldung, das sie anschneidet.
 * Alles ist sofort sichtbar (keine Einblendung), damit der erste Bildschirm nie leer bleibt.
 */
export function WelcomeScreen() {
  const { t } = useTranslation();
  const isLoading = useMinecraftAuthStore((s) => s.isLoading);
  const skip = useWelcomeStore((s) => s.skip);
  const { startLogin } = useAddMinecraftAccount();

  return (
    <div className="look-welcome">
      <header className="look-welcome-bar" data-tauri-drag-region>
        <img src="/salami-logo-64.png" alt="" />
        <span>{BRAND.name}</span>
        <WindowButtons />
      </header>

      <div className="look-welcome-hero">
        <Disc />
        <h1 className="look-welcome-title">
          {t("welcome.hero.line1")}
          <br />
          {t("welcome.hero.line2")}
        </h1>
        <ul className="look-welcome-points">
          {HIGHLIGHTS.map((h) => (
            <li key={h.key}>
              <Icon icon={h.icon} />
              {t(`welcome.highlight.${h.key}`)}
            </li>
          ))}
        </ul>
      </div>

      <div className="look-welcome-panel">
        <h2>{t("welcome.panel.title")}</h2>
        <p className="schnitt-dlg-text">{t("welcome.panel.subtitle")}</p>
        <Button
          variant="3d"
          size="lg"
          onClick={startLogin}
          disabled={isLoading}
          className="look-welcome-login"
          icon={<Icon icon={isLoading ? "svg-spinners:ring-resize" : "simple-icons:microsoft"} className="h-5 w-5" />}
        >
          {isLoading ? t("welcome.panel.cta_loading") : t("welcome.panel.cta")}
        </Button>
        <Button variant="secondary" size="lg" onClick={skip}>
          {t("welcome.panel.skip")}
        </Button>
        <p className="schnitt-dlg-hint">{t("welcome.panel.footnote")}</p>
      </div>
    </div>
  );
}
