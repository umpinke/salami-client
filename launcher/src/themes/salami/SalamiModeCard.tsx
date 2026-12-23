import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";
import { ToggleSwitch } from "../../components/ui/ToggleSwitch";
import { SalamiSlice } from "./SalamiSlice";
import { useSalamiMode } from "./useSalamiMode";

/** Zeile mit Schalter für den Salami-Modus (oben in Einstellungen → Darstellung). */
export function SalamiModeCard() {
  const { t } = useTranslation();
  const { enabled, setEnabled } = useSalamiMode();

  const toggle = (value: boolean) => {
    setEnabled(value);
    toast.success(t(value ? "salami.mode.enabled" : "salami.mode.disabled"));
  };

  return (
    <div className="look-set-row look-set-mode">
      <SalamiSlice size={52} className="shrink-0" />
      <div>
        <span className="look-set-label">{t("salami.mode.title")}</span>
        <p className="look-set-hint">{t("salami.mode.description")}</p>
        <p className="look-set-hint">{t("salami.mode.game_hint")}</p>
      </div>
      <ToggleSwitch checked={enabled} onChange={toggle} size="md" />
    </div>
  );
}
