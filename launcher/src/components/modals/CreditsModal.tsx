"use client";

import type { ReactNode } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { openExternalUrl } from "../../services/tauri-service";
import { BRAND } from "../../config/salami";

interface CreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreditsModal({ isOpen, onClose }: CreditsModalProps) {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const handleOpenUrl = async (url: string) => {
    try {
      await openExternalUrl(url);
    } catch (error) {
      console.error("Failed to open external URL:", error);
    }
  };

  return (
    <Modal
      title={t('credits_modal.title')}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex justify-end">
          <Button
            variant="secondary"
            onClick={() => handleOpenUrl(`${BRAND.sourceUrl}/blob/main/launcher/LICENSE`)}
            icon={<Icon icon="lucide:external-link" className="h-4 w-4" />}
          >
            {t('credits_modal.view_licenses')}
          </Button>
        </div>
      }
    >
      <div className="p-6">
        {/* Salami Client selbst · Herkunft des Launcher-Codes (GPL-3.0 verlangt den Hinweis) · Oberfläche des ursprünglichen Launchers */}
        <CreditRow
          media={<img src={BRAND.logoSmall} alt="" className="h-10 w-10 rounded-full" />}
          name={BRAND.name}
          text={t("credits_modal.salami_role")}
          linkLabel={t("about.source_code")}
          onOpen={() => handleOpenUrl(BRAND.sourceUrl)}
        />
        <CreditRow
          media={<Icon icon="lucide:code-xml" />}
          name={t("credits_modal.built_on")}
          text={t("about.attribution")}
          linkLabel="NoRisk Client Launcher"
          onOpen={() => handleOpenUrl("https://github.com/NoRiskClient/noriskclient-launcher")}
        />
        <CreditRow
          media={<Icon icon="lucide:palette" />}
          name={t("credits_modal.original_ui")}
          text="Deadmake aka Maggus"
          linkLabel="deadmake.dev"
          onOpen={() => handleOpenUrl("https://deadmake.dev")}
        />
      </div>
    </Modal>
  );
}

/** Eine Zeile: Bild, Name, Erklärung und der Link als Symbol. */
function CreditRow({ media, name, text, linkLabel, onOpen }: {
  media: ReactNode;
  name: string;
  text: string;
  linkLabel: string;
  onOpen: () => void;
}) {
  return (
    <div className="schnitt-row grid-cols-[40px_minmax(0,1fr)_auto]">
      <span className="schnitt-dlg-media">{media}</span>
      <div className="min-w-0">
        <p className="schnitt-dlg-name">{name}</p>
        <p className="schnitt-dlg-hint">{text}</p>
      </div>
      <button type="button" className="schnitt-icon-btn" onClick={onOpen} title={linkLabel} aria-label={linkLabel}>
        <Icon icon="lucide:external-link" />
      </button>
    </div>
  );
}
