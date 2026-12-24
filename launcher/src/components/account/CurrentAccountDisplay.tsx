"use client";

import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { PlayerHead } from "../common/PlayerHead";

/** Konto in der Kopfleiste: Kopf, Name, Pfeil. Ohne Konto „Konto hinzufügen“. */
export function CurrentAccountDisplay({ onClick }: { onClick?: () => void }) {
  const { activeAccount } = useMinecraftAuthStore();
  const { t } = useTranslation();
  const name = activeAccount
    ? activeAccount.minecraft_username || activeAccount.username || t("auth.unknown")
    : t("auth.addAccount");

  return (
    <button type="button" onClick={onClick} className="schnitt-bar-btn schnitt-account" title={name} aria-haspopup="menu">
      <span className="schnitt-account-head">
        {activeAccount ? (
          <PlayerHead uuid={activeAccount.id} username={name} size={64} fill className="text-xs" />
        ) : (
          <Icon icon="lucide:plus" />
        )}
      </span>
      <span className="schnitt-account-name">{name}</span>
      <Icon icon="solar:alt-arrow-down-linear" className="schnitt-account-arrow" />
    </button>
  );
}
