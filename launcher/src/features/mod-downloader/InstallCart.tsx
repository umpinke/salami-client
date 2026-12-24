import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-hot-toast";
import { Icon } from "@iconify/react";
import { Modal } from "../../components/ui/Modal";
import { EmptyState } from "../../components/ui/EmptyState";
import { Fact, KanteButton, ModImage, projectTypeKey } from "../../components/modrinth/v2/FeinkostParts";
import { useProfileStore } from "../../store/profile-store";
import type { Profile } from "../../types/profile";
import { installCart } from "./cart-install";
import { useInstallCartStore } from "./cart-store";
import "./i18n";

/**
 * Schwebender Knopf „Vorgemerkt“ (unten rechts im Mod-Browser) + Dialog, der alle
 * vorgemerkten Mods zusammen in ein Profil installiert.
 */
export function InstallCart({ profiles }: { profiles: Profile[] }) {
  const { t } = useTranslation();
  const items = useInstallCartStore((s) => s.items);
  const [open, setOpen] = useState(false);

  if (items.length === 0 && !open) return null;

  return (
    <>
      <div className="absolute bottom-6 right-10 z-20">
        <KanteButton
          tone="primary"
          size="lg"
          onClick={() => setOpen(true)}
          className="look-cart-open"
          icon={<Icon icon="solar:bookmark-linear" className="w-6 h-6" />}
        >
          {t("salami.downloader.cart.open", { count: items.length })}
        </KanteButton>
      </div>
      {open && <InstallCartModal profiles={profiles} onClose={() => setOpen(false)} />}
    </>
  );
}

function InstallCartModal({ profiles, onClose }: { profiles: Profile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const { items, remove, clear } = useInstallCartStore();
  const fetchProfiles = useProfileStore((s) => s.fetchProfiles);
  const selectable = useMemo(() => [...profiles].sort((a, b) => a.name.localeCompare(b.name)), [profiles]);
  const [profileId, setProfileId] = useState<string>("");
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    if (!profileId && selectable.length > 0) setProfileId(selectable[0].id);
  }, [profileId, selectable]);

  const profile = selectable.find((p) => p.id === profileId) ?? null;
  const busy = progress !== null;

  const installAll = async () => {
    if (!profile) {
      toast.error(t("salami.downloader.cart.no_profile"));
      return;
    }
    const result = await installCart(items, profile, (current, total, item) =>
      setProgress(t("salami.downloader.cart.installing", { current, total, name: item.title })),
    );
    setProgress(null);
    for (const item of [...result.ok, ...result.already]) remove(item.key);
    for (const { item, error } of result.failed) console.warn(`[Salami] ${item.title}: ${error}`);
    const summary = t("salami.downloader.cart.result", {
      ok: result.ok.length,
      already: result.already.length,
      skipped: result.skipped.length,
      failed: result.failed.length,
    });
    (result.failed.length || result.skipped.length ? toast.error : toast.success)(summary);
    void fetchProfiles();
    if (result.failed.length === 0 && result.skipped.length === 0) onClose();
  };

  return (
    <Modal
      title={t("salami.downloader.cart.title")}
      onClose={() => !busy && onClose()}
      width="md"
      footer={
        <div className="flex items-center justify-between gap-3 w-full">
          <KanteButton tone="ghost" disabled={busy || items.length === 0} onClick={clear}>
            {t("salami.downloader.cart.clear")}
          </KanteButton>
          <KanteButton
            tone="primary"
            size="lg"
            disabled={busy || items.length === 0 || !profile}
            onClick={installAll}
            icon={<Icon icon={busy ? "solar:refresh-linear" : "solar:download-minimalistic-linear"} className={busy ? "h-5 w-5 animate-spin-slow" : "h-5 w-5"} />}
          >
            {busy ? progress : t("salami.downloader.cart.install_all", { count: items.length })}
          </KanteButton>
        </div>
      }
    >
      <div className="look-pick space-y-4">
        <label className="block">
          <span className="look-mod-note">{t("salami.downloader.cart.profile")}</span>
          <select
            className="look-input mt-2 h-11 w-full px-3"
            value={profileId}
            disabled={busy}
            onChange={(e) => setProfileId(e.target.value)}
          >
            {selectable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} – {p.game_version} {p.loader}
              </option>
            ))}
          </select>
        </label>

        {items.length === 0 ? (
          <EmptyState icon="solar:bookmark-linear" message={t("salami.downloader.cart.empty")} compact fullHeight={false} />
        ) : (
          <ul className="look-pick-list">
            {items.map((item) => (
              <li key={item.key} className="look-pick-row">
                <ModImage src={item.iconUrl} title={item.title} className="look-mod-img--md" />
                <div className="min-w-0 flex-1">
                  <h4 title={item.title}>{item.title}</h4>
                  <div className="look-facts">
                    <Fact>{item.source}</Fact>
                    <Fact>{projectTypeKey(item.projectType) ? t(projectTypeKey(item.projectType)!) : item.projectType}</Fact>
                  </div>
                </div>
                <KanteButton
                  iconOnly
                  tone="ghost"
                  data-tone="danger"
                  disabled={busy}
                  onClick={() => remove(item.key)}
                  title={t("auth.remove")}
                  aria-label={t("auth.remove")}
                  icon={<Icon icon="solar:trash-bin-minimalistic-linear" />}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
