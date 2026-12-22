import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";
import { SalamiCapesTab } from "../salami-capes/SalamiCapesTab";
import { BeltsSection, BuddiesSection, EmotesSection, HatsSection, MiniMeSection } from "./CosmeticsSections";
import "../salami-capes/i18n";

type CosmeticsSection = "capes" | "hats" | "belts" | "buddies" | "emotes" | "minime";

/** Bereiche der Shop-Seite, dieselben wie im Cosmetics-Menü des Spiels. */
const SECTIONS: { id: CosmeticsSection; labelKey: string }[] = [
  { id: "capes", labelKey: "salami.cosmetics.tab.capes" },
  { id: "hats", labelKey: "salami.cosmetics.tab.hats" },
  { id: "belts", labelKey: "salami.cosmetics.tab.belts" },
  { id: "buddies", labelKey: "salami.cosmetics.tab.buddies" },
  { id: "emotes", labelKey: "salami.cosmetics.tab.emotes" },
  { id: "minime", labelKey: "salami.cosmetics.tab.minime" },
];

/**
 * Shop (früher „Cosmetics“): Reiter oben, darunter der gewählte Bereich. Capes legt man hier an und
 * wählt sie aus; Hüte, Gürtel, Buddys, Emotes und Mini Me zeigt der Shop zum Ansehen – gewählt werden sie im Spiel.
 */
export function CosmeticsTab() {
  const { t } = useTranslation();
  const [section, setSection] = useState<CosmeticsSection>("capes");

  return (
    <div className="h-full">
      <HeadSlot>
        <div className="schnitt-shop-tabs" role="tablist">
          {SECTIONS.map((entry) => (
            <button key={entry.id} type="button" role="tab" aria-selected={entry.id === section} onClick={() => setSection(entry.id)}>
              {t(entry.labelKey)}
            </button>
          ))}
        </div>
      </HeadSlot>
        {section === "capes" && <SalamiCapesTab />}
        {section === "hats" && <HatsSection />}
        {section === "belts" && <BeltsSection />}
        {section === "buddies" && <BuddiesSection />}
        {section === "emotes" && <EmotesSection />}
        {section === "minime" && <MiniMeSection />}
    </div>
  );
}
