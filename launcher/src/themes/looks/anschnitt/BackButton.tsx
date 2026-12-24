import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

/** „Zurück“ – auf allen Seiten gleich und immer links oben im Band (Profilseite direkt, sonst über `BackSlot`). */
export function BackButton({ onClick, label, title }: { onClick: () => void; label?: string; title?: string }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="schnitt-back" title={title} onClick={onClick}>
      <Icon icon="solar:alt-arrow-left-linear" />
      <span>{label ?? t("common.back")}</span>
    </button>
  );
}
