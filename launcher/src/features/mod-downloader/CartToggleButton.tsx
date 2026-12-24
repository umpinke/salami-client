import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";
import { Icon } from "@iconify/react";
import { KanteButton } from "../../components/modrinth/v2/FeinkostParts";
import type { UnifiedModSearchResult } from "../../types/unified";
import { cartItemFrom, cartKeyOf, useInstallCartStore } from "./cart-store";
import "./i18n";

/** Kleiner Knopf auf Projektkarten: Projekt vormerken, um später alle auf einmal zu installieren. */
export function CartToggleButton({ project }: { project: UnifiedModSearchResult }) {
  const { t } = useTranslation();
  const key = cartKeyOf(project.source, project.project_id);
  const inCart = useInstallCartStore((s) => s.items.some((i) => i.key === key));
  const toggle = useInstallCartStore((s) => s.toggle);

  if (project.project_type === "modpack") return null;

  const label = t(inCart ? "salami.downloader.cart.in_cart" : "salami.downloader.cart.add");
  return (
    <KanteButton
      iconOnly
      tone="ghost"
      active={inCart}
      title={label}
      aria-label={label}
      aria-pressed={inCart}
      icon={<Icon icon={inCart ? "solar:bookmark-bold" : "solar:bookmark-linear"} />}
      onClick={(e) => {
        e.stopPropagation();
        if (toggle(cartItemFrom(project))) {
          toast.success(t("salami.downloader.cart.added", { name: project.title }));
        }
      }}
    />
  );
}
