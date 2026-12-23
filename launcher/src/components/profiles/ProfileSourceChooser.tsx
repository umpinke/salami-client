"use client";

import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

export type ProfileSource = "blank" | "code" | "modpack" | "file" | "launcher";

interface ProfileSourceChooserProps {
  onChoose: (source: ProfileSource) => void;
  isBusy?: boolean;
}

const IMPORT_SOURCES: { id: Exclude<ProfileSource, "blank">; icon: string }[] = [
  { id: "code", icon: "solar:key-linear" },
  { id: "modpack", icon: "solar:box-linear" },
  { id: "file", icon: "solar:file-linear" },
  { id: "launcher", icon: "solar:layers-linear" },
];

export function ProfileSourceChooser({ onChoose, isBusy = false }: ProfileSourceChooserProps) {
  const { t } = useTranslation();

  return (
    <div className="p-6">
      <button
        type="button"
        onClick={() => onChoose("blank")}
        disabled={isBusy}
        className="look-option schnitt-dlg-main flex w-full items-center gap-5 px-5 py-5 text-left disabled:opacity-50"
      >
        <span className="schnitt-dlg-main-icon">
          <Icon icon="lucide:plus" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="schnitt-dlg-title block">{t("profiles.import.source_blank_title")}</span>
          <span className="schnitt-dlg-text mt-1 block">{t("profiles.import.source_blank_description")}</span>
        </span>
        <Icon icon="solar:alt-arrow-right-linear" className="schnitt-dlg-symbol" />
      </button>

      <p className="schnitt-dlg-hint mb-1 mt-5">{t("profiles.import.source_divider")}</p>

      <div>
        {IMPORT_SOURCES.map((source) => (
          <button
            key={source.id}
            type="button"
            onClick={() => onChoose(source.id)}
            disabled={isBusy}
            className="schnitt-row w-full grid-cols-[28px_minmax(0,1fr)] text-left disabled:opacity-50"
          >
            <Icon icon={source.icon} className="schnitt-dlg-symbol" />
            <span className="min-w-0">
              <span className="schnitt-dlg-name block">{t(`profiles.import.source_${source.id}_title`)}</span>
              <span className="schnitt-dlg-hint block">{t(`profiles.import.source_${source.id}_description`)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
