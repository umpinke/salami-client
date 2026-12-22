import { useState } from "react";
import { useTranslation } from "react-i18next";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";
import { SalamiCapesTab } from "../salami-capes/SalamiCapesTab";
import { BundlesSection } from "./BundlesSection";
import { BeltsSection, BuddiesSection, EmotesSection, HatsSection, MiniMeSection } from "./CosmeticsSections";
import "../salami-capes/i18n";

type CosmeticsSection = "bundles" | "capes" | "hats" | "belts" | "buddies" | "emotes" | "minime";

/** Bereiche der Shop-Seite: vorn die Bundles, dann dieselben wie im Cosmetics-Menü des Spiels. */
const SECTIONS: { id: CosmeticsSection; labelKey: string }[] = [
  { id: "bundles", labelKey: "salami.cosmetics.tab.bundles" },
  { id: "capes", labelKey: "salami.cosmetics.tab.capes" },
  { id: "hats", labelKey: "salami.cosmetics.tab.hats" },
  { id: "belts", labelKey: "salami.cosmetics.tab.belts" },
  { id: "buddies", labelKey: "salami.cosmetics.tab.buddies" },
  { id: "emotes", labelKey: "salami.cosmetics.tab.emotes" },
  { id: "minime", labelKey: "salami.cosmetics.tab.minime" },
];

/**
 * Shop: Reiter oben, darunter der gewählte Bereich. Vorn stehen die Bundles, in denen man sich Neues erspielt;
 * gesperrte Teile in den anderen Bereichen führen dorthin.
 */
export function CosmeticsTab() {
  const { t } = useTranslation();
  const [section, setSection] = useState<CosmeticsSection>("bundles");
  const [bundle, setBundle] = useState<string | null>(null);
  const openBundle = (id: string) => {
    setBundle(id);
    setSection("bundles");
  };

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
        {section === "bundles" && <BundlesSection selected={bundle} onSelect={setBundle} />}
        {section === "capes" && <SalamiCapesTab />}
        {section === "hats" && <HatsSection onBundle={openBundle} />}
        {section === "belts" && <BeltsSection onBundle={openBundle} />}
        {section === "buddies" && <BuddiesSection onBundle={openBundle} />}
        {section === "emotes" && <EmotesSection onBundle={openBundle} />}
        {section === "minime" && <MiniMeSection />}
    </div>
  );
}
