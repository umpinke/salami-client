import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { SalamiCapesTab } from "../salami-capes/SalamiCapesTab";
import { BundlesSection } from "./BundlesSection";
import { EmotesSection, MiniMeSection, WearSection } from "./CosmeticsSections";
import { OutfitProvider } from "./outfit";
import "../salami-capes/i18n";

type CosmeticsSection = "bundles" | "capes" | "hats" | "belts" | "wings" | "buddies" | "emotes" | "minime";

/** Bereiche der Shop-Seite: vorn die Bundles, dann dieselben wie im Cosmetics-Menü des Spiels. */
const SECTIONS: { id: CosmeticsSection; icon: string; labelKey: string }[] = [
  { id: "bundles", icon: "solar:gift-linear", labelKey: "salami.cosmetics.tab.bundles" },
  { id: "capes", icon: "solar:hanger-2-linear", labelKey: "salami.cosmetics.tab.capes" },
  { id: "hats", icon: "solar:crown-linear", labelKey: "salami.cosmetics.tab.hats" },
  { id: "belts", icon: "solar:t-shirt-linear", labelKey: "salami.cosmetics.tab.belts" },
  { id: "wings", icon: "lucide:feather", labelKey: "salami.cosmetics.tab.wings" },
  { id: "buddies", icon: "solar:cat-linear", labelKey: "salami.cosmetics.tab.buddies" },
  { id: "emotes", icon: "solar:hand-shake-linear", labelKey: "salami.cosmetics.tab.emotes" },
  { id: "minime", icon: "solar:users-group-rounded-linear", labelKey: "salami.cosmetics.tab.minime" },
];

/**
 * Shop: links die Auswahl, daneben der gewählte Bereich. Vorn stehen die Bundles, in denen man sich Neues erspielt;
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
    <div className="schnitt-shop">
      <nav className="schnitt-shop-nav custom-scrollbar" aria-label={t("nav.capes")}>
        {SECTIONS.map((entry) => (
          <button key={entry.id} type="button" aria-current={entry.id === section ? "page" : undefined} onClick={() => setSection(entry.id)}>
            <Icon icon={entry.icon} />
            {t(entry.labelKey)}
          </button>
        ))}
      </nav>
      <OutfitProvider>
        {section === "bundles" && <BundlesSection selected={bundle} onSelect={setBundle} />}
        {section === "capes" && <SalamiCapesTab />}
        {section === "hats" && <WearSection key="hats" type="hat" onBundle={openBundle} />}
        {section === "belts" && <WearSection key="belts" type="belt" onBundle={openBundle} />}
        {section === "wings" && <WearSection key="wings" type="wings" onBundle={openBundle} />}
        {section === "buddies" && <WearSection key="buddies" type="buddy" onBundle={openBundle} />}
        {section === "emotes" && <EmotesSection onBundle={openBundle} />}
        {section === "minime" && <MiniMeSection />}
      </OutfitProvider>
    </div>
  );
}
