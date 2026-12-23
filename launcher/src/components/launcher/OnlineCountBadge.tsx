import { useTranslation } from "react-i18next";
import { useOnlineCount } from "../../hooks/useOnlineCount";

/** „● 42 Spieler online“ in der Fußleiste der Startseite – blendet sich aus, solange der Online-Zähler keine Zahl hat. */
export function OnlineCountBadge() {
  const { t } = useTranslation();
  const online = useOnlineCount();
  if (online === null) return null;

  return (
    <span className="schnitt-online" title={t("salami.play.online_hint")}>
      {t("salami.play.online", { count: online })}
    </span>
  );
}
