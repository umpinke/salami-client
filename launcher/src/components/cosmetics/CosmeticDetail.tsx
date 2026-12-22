import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";
import { useActiveSkinTexture } from "../../hooks/useActiveSkinTexture";
import { CosmeticsViewer, type CosmeticsViewerProps } from "../../lib/skin3d/CosmeticsViewer";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { SHOP_WELL } from "../salami-capes/shop-style";
import "../salami-capes/i18n";

/** Heller Fleck hinter der Figur: so heben sich auch dunkle Teile vom dunklen Launcher ab. */
const SPOTLIGHT = {
  background: "radial-gradient(ellipse at 50% 35%, rgba(255,255,255,0.22), rgba(255,255,255,0.05) 90%), rgba(0,0,0,0.3)",
} as const;

export interface DetailAction {
  label: string;
  icon: string;
  onClick: () => void;
  /** Hauptknopf (Ausrüsten). */
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}

interface CosmeticDetailProps {
  title: string;
  /** Etikett neben dem Namen, z. B. „Ausgerüstet“. */
  badge?: ReactNode;
  viewer: Pick<CosmeticsViewerProps, "hat" | "belt" | "buddy" | "buddyPlace" | "emote" | "miniMe" | "cape">;
  /** Text und Hinweise zum Teil. */
  children?: ReactNode;
  actions: DetailAction[];
  onClose: () => void;
}

/**
 * Große Ansicht nach dem Klick auf ein Cape oder Cosmetic: die eigene Figur trägt es, drehbar –
 * daneben, was es ist, und die Knöpfe zum Ausrüsten.
 */
export function CosmeticDetail({ title, badge, viewer, children, actions, onClose }: CosmeticDetailProps) {
  const { t } = useTranslation();
  const skin = useActiveSkinTexture();
  const [back, setBack] = useState<"cape" | "elytra">("cape");
  return (
    <Modal title={t("salami.detail.title")} onClose={onClose} width="lg">
      <div className="flex gap-5 p-5 max-[820px]:flex-col">
        <div className="relative h-[430px] w-[330px] shrink-0 overflow-hidden max-[820px]:w-full" style={{ ...SHOP_WELL, ...SPOTLIGHT }}>
          <CosmeticsViewer
            textureUrl={skin.textureUrl}
            variant={skin.variant}
            className="h-full w-full"
            back={back}
            unsupportedFallback={
              <div className="flex h-full items-center justify-center text-white/40">
                <Icon icon="solar:user-bold" className="h-14 w-14" />
              </div>
            }
            {...viewer}
          />
          {viewer.cape && (
            <div className="absolute left-2 top-2 flex gap-1 rounded-lg bg-black/40 p-1">
              {(["cape", "elytra"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={back === item}
                  onClick={() => setBack(item)}
                  className={cn(
                    "px-2 py-0.5 font-minecraft text-xs transition-colors",
                    back === item ? "bg-[#F3E3D3] text-[#2B1D1A]" : "text-white/75 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {t(`salami.capes.preview.${item}`)}
                </button>
              ))}
            </div>
          )}
          <span className="pointer-events-none absolute bottom-2 left-0 right-0 flex items-center justify-center gap-1.5 text-xs text-white/55">
            <Icon icon="solar:restart-bold" className="h-3.5 w-3.5" />
            {t("salami.detail.turn_hint")}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-minecraft text-2xl leading-tight text-white">{title}</span>
            {badge}
          </div>
          <div className="mt-1 text-sm leading-relaxed text-white/70">{children}</div>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            {actions.map((action) => (
              <Button
                key={action.label}
                variant={action.primary ? "3d" : "secondary"}
                size="sm"
                onClick={action.onClick}
                disabled={action.disabled || action.busy}
                icon={<Icon icon={action.busy ? "svg-spinners:ring-resize" : action.icon} className="h-5 w-5" />}
                className="px-5 font-minecraft"
              >
                {action.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
