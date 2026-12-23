import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { UI_SCALE_MAX, UI_SCALE_MIN, useUiScaleStore } from "../../store/ui-scale-store";

/** „− 100 % +“ in der Kopfleiste: Größe der Launcher-Oberfläche; ein Klick auf die Zahl setzt sie zurück. */
export function UiZoomControls() {
  const { t } = useTranslation();
  const scale = useUiScaleStore((s) => s.scale);
  const zoomIn = useUiScaleStore((s) => s.zoomIn);
  const zoomOut = useUiScaleStore((s) => s.zoomOut);
  const reset = useUiScaleStore((s) => s.reset);

  return (
    <div className="schnitt-zoom">
      <button type="button" className="schnitt-bar-btn" onClick={zoomOut} disabled={scale <= UI_SCALE_MIN} title={t("header.zoom_out")} aria-label={t("header.zoom_out")}>
        <Icon icon="lucide:minus" />
      </button>
      <button type="button" className="schnitt-bar-btn" onClick={reset} title={t("header.zoom_reset")} aria-label={t("header.zoom_reset")}>
        {Math.round(scale * 100)}&nbsp;%
      </button>
      <button type="button" className="schnitt-bar-btn" onClick={zoomIn} disabled={scale >= UI_SCALE_MAX} title={t("header.zoom_in")} aria-label={t("header.zoom_in")}>
        <Icon icon="lucide:plus" />
      </button>
    </div>
  );
}
