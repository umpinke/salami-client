import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { open, ask } from "@tauri-apps/plugin-dialog";
import { cn } from "../../lib/utils";
import { useThemeStore } from "../../store/useThemeStore";
import {
  BUILTIN_PREFIX,
  adoptGalleryCape,
  builtinCapeImage,
  deleteCape,
  downloadCapeTemplate,
  getCapeGallery,
  getCapeOverview,
  getCapeReviews,
  getGalleryCapeImage,
  importCape,
  renameCape,
  selectCape,
  type SalamiCape,
  type SalamiCapeOverview,
  type SalamiCapeReview,
  type SalamiGalleryCape,
} from "../../services/salami-cape-service";
import { Cape3D } from "./Cape3D";
import { CosmeticDetail, type DetailAction } from "../cosmetics/CosmeticDetail";
import { CapeFace } from "./CapeFace";
import { CapeEditor, type CapeEditorTarget } from "./CapeEditor";
import { CapeReportDialog } from "./CapeReportDialog";
import "./i18n";
import "../quests/i18n";
import { REWARDS_CHANGED, capeLocked, getRewards, type Rewards } from "../../services/salami-quest-service";
import { errorText } from "../../utils/error-text";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { Button } from "../ui/buttons/Button";
import { EmptyState } from "../ui/EmptyState";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { SURFACE } from "../ui/design-system";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { SHOP_CARD_CLASS, SHOP_WELL, ShopHeading, ShopPreviewCard, shopCardStyle } from "./shop-style";

/** Nummern der Cape-Regeln in i18n.ts (`salami.capes.rules.<n>`), wie in server/capes/README.md. */
const RULES = [1, 2, 3, 4, 5, 6] as const;
/** Bestätigte Version der Cape-Regeln – ändern sich die Regeln, Version erhöhen. */
const RULES_ACCEPTED_KEY = "salami.capes.rulesAccepted";
const RULES_VERSION = "1";
/** Selbst gemeldete Galerie-Capes, die der Spieler nicht mehr sehen will. */
const REPORTED_KEY = "salami.capes.reported";
const MAX_REPORTED = 500;

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function readReported(): Set<string> {
  try {
    const list: unknown = JSON.parse(readStored(REPORTED_KEY) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

type ReviewState = SalamiCapeReview["status"] | "new";

/** Salami: Prüfstatus als Etikett – Creme, abgelehnt in Salami-Rot. */
const REVIEW_STYLE: Record<ReviewState, { icon: string; tone: "fat" | "red" }> = {
  approved: { icon: "solar:check-circle-bold", tone: "fat" },
  pending: { icon: "solar:hourglass-bold", tone: "fat" },
  rejected: { icon: "solar:close-circle-bold", tone: "red" },
  new: { icon: "solar:eye-closed-bold", tone: "fat" },
};

/** Vorschau-Auswahl für Galerie-Capes, die noch nicht bei den eigenen liegen. */
const GALLERY_PREFIX = "gallery:";
/** So viele Galerie-Capes auf einmal – die Bilder kommen einzeln vom Cape-Server. */
const GALLERY_PAGE = 24;

interface CardOptions {
  extra?: React.ReactNode;
  /** Statt die Auswahl zu setzen (z. B. Galerie-Cape erst holen). */
  onPick?: () => void;
  /** Icon, solange kein Bild da ist. */
  placeholder?: string;
  /** Eigenes Cape ohne Freigabe oder Quest-Belohnung: abgeblendet. */
  locked?: boolean;
  /** Warum man es (noch) nicht ausrüsten kann – steht in der großen Ansicht statt des Knopfes. */
  lockedHint?: string;
}

type Reviews = Record<string, SalamiCapeReview>;

/** Cape-Seite: Salami-Capes, eigene Capes, Capes anderer Spieler, Vorlage, Import und Editor. */
export function SalamiCapesTab() {
  const { t, i18n } = useTranslation();
  const { confirm, confirmDialog } = useConfirmDialog();
  const accent = useThemeStore((s) => s.accentColor);
  const [overview, setOverview] = useState<SalamiCapeOverview | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  /** Karte, deren große Ansicht offen ist: Auswahl wie bei `selected`, dazu was „Ausrüsten“ tut. */
  const [detail, setDetail] = useState<{ selection: string; equip: () => void; lockedHint?: string } | null>(null);
  // Capes aus Special Quests (Winter-Cape) erst nach dem Abholen
  const [rewards, setRewards] = useState<Rewards | null>(null);
  useEffect(() => {
    const load = () => void getRewards().then(setRewards);
    load();
    window.addEventListener(REWARDS_CHANGED, load);
    return () => window.removeEventListener(REWARDS_CHANGED, load);
  }, []);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [editor, setEditor] = useState<CapeEditorTarget | null>(null);
  /** Prüfstatus vom Cape-Server; `undefined` = lädt, `null` = Server aus oder nicht erreichbar. */
  const [reviews, setReviews] = useState<Reviews | null | undefined>(undefined);
  /** Freigegebene Capes anderer Spieler; `null` = lädt, `"error"` = Cape-Server nicht erreichbar. */
  const [gallery, setGallery] = useState<SalamiGalleryCape[] | "error" | null>(null);
  /** Bilder der Galerie (Data-URL), `false` = konnte nicht geladen werden. */
  const [galleryImages, setGalleryImages] = useState<Record<string, string | false>>({});
  const [galleryShown, setGalleryShown] = useState(GALLERY_PAGE);
  const [adopting, setAdopting] = useState<string | null>(null);
  /** Galerie-Cape, das gerade gemeldet wird (Dialog offen). */
  const [reporting, setReporting] = useState<string | null>(null);
  /** Selbst gemeldete Galerie-Capes – sind für diesen Spieler ausgeblendet. */
  const [reported, setReported] = useState<Set<string>>(readReported);
  const requestedImages = useRef(new Set<string>());

  /** Lädt Capes und Prüfstatus neu (reicht dabei neue Capes ein); liefert den Prüfstatus, `null` = unbekannt. */
  const reload = useCallback(async (): Promise<Reviews | null> => {
    try {
      const next = await getCapeOverview();
      setOverview(next);
      const ids = next.capes.map((c) => c.share_id).filter(Boolean);
      if (ids.length === 0) {
        setReviews({});
        return {};
      }
      try {
        const status = await getCapeReviews(ids);
        setReviews(status);
        return status;
      } catch {
        setReviews(null);
        return null;
      }
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
      return null;
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadGallery = useCallback(async () => {
    setGallery(null);
    try {
      const capes = await getCapeGallery();
      setGallery(Array.isArray(capes) ? capes : []);
    } catch {
      setGallery("error");
    }
  }, []);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  /** Eigene Capes nach Bild-ID: ein Galerie-Cape mit denselben Pixeln liegt schon bei dir. */
  const ownByShareId = new Map((overview?.capes ?? []).map((c) => [c.share_id, c] as const));
  const galleryList = Array.isArray(gallery) ? gallery.filter((c) => !reported.has(c.id)) : [];
  const visibleGallery = galleryList.slice(0, galleryShown);
  const missingImages = visibleGallery
    .filter((c) => !ownByShareId.has(c.id))
    .map((c) => c.id)
    .join(",");

  // Bilder der sichtbaren Galerie-Capes nacheinander laden (der Launcher speichert sie zwischen)
  useEffect(() => {
    if (!missingImages) return;
    void (async () => {
      for (const id of missingImages.split(",")) {
        if (requestedImages.current.has(id)) continue;
        requestedImages.current.add(id);
        let image: string | false;
        try {
          image = await getGalleryCapeImage(id);
        } catch {
          image = false;
        }
        setGalleryImages((prev) => ({ ...prev, [id]: image }));
      }
    })();
  }, [missingImages]);

  /** Name eines offiziellen Capes in der Sprache des Launchers, sonst englisch; `null` bei Capes von Spielern. */
  const officialName = (cape: SalamiGalleryCape | undefined): string | null => {
    if (!cape?.official || !cape.names) return null;
    const lang = (i18n.language ?? "en").toLowerCase().startsWith("de") ? "de_de" : "en_us";
    return cape.names[lang] ?? cape.names.en_us ?? null;
  };

  const imageOf = (selection: string | null): string | null => {
    if (!selection || !overview) return null;
    if (selection.startsWith(BUILTIN_PREFIX)) return builtinCapeImage(selection.slice(BUILTIN_PREFIX.length));
    if (selection.startsWith(GALLERY_PREFIX)) return galleryImages[selection.slice(GALLERY_PREFIX.length)] || null;
    return overview.capes.find((c) => c.id === selection)?.image ?? null;
  };

  const nameOf = (selection: string | null): string => {
    if (!selection) return t("salami.capes.none");
    if (selection.startsWith(BUILTIN_PREFIX)) return t(`salami.capes.${selection.slice(BUILTIN_PREFIX.length)}`);
    if (selection.startsWith(GALLERY_PREFIX)) {
      const id = selection.slice(GALLERY_PREFIX.length);
      return officialName(galleryList.find((c) => c.id === id)) ?? t("salami.capes.gallery.cape");
    }
    return overview?.capes.find((c) => c.id === selection)?.name ?? "";
  };

  const choose = async (selection: string | null) => {
    try {
      await selectCape(selection);
      setOverview((o) => (o ? { ...o, selected: selection } : o));
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    }
  };

  /**
   * Eigene Capes darf man erst tragen, wenn ein Admin sie freigegeben hat – auch das eigene
   * Bild nicht. Nach Import, Editor oder Galerie: freigegeben → gleich tragen, sonst Hinweis.
   */
  const wearIfApproved = async (cape: SalamiCape, status: Reviews | null) => {
    if (status?.[cape.share_id]?.status === "approved") {
      await choose(cape.id);
      return;
    }
    toast(t("salami.capes.review.waiting", { name: cape.name }), { duration: 6000 });
  };

  const handleTemplate = async () => {
    try {
      const path = await downloadCapeTemplate();
      toast.success(t("salami.capes.template_saved", { path }));
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    }
  };

  /**
   * Vor dem ersten eigenen Cape (Import oder Editor) einmal die Cape-Regeln zeigen. Eigene
   * Capes reicht der Launcher gleich zur Prüfung ein – damit bestätigt der Spieler die Regeln.
   */
  const acceptRules = async (): Promise<boolean> => {
    if (readStored(RULES_ACCEPTED_KEY) === RULES_VERSION) return true;
    const text = [
      t("salami.capes.rules.intro"),
      RULES.map((n) => `• ${t(`salami.capes.rules.${n}`)}`).join("\n"),
      t("salami.capes.rules.confirm"),
    ].join("\n\n");
    const accepted = await ask(text, {
      title: t("salami.capes.rules.title"),
      kind: "info",
      okLabel: t("salami.capes.rules.accept"),
      cancelLabel: t("salami.capes.rules.cancel"),
    });
    if (accepted) writeStored(RULES_ACCEPTED_KEY, RULES_VERSION);
    return accepted;
  };

  const handleCreate = async () => {
    if (await acceptRules()) setEditor({});
  };

  /** Gemeldetes Cape für diesen Spieler ausblenden (bleibt über Neustarts gemerkt). */
  const hideReported = (id: string) => {
    setReporting(null);
    setHovered((h) => (h === `${GALLERY_PREFIX}${id}` ? null : h));
    setReported((prev) => {
      const next = new Set(prev).add(id);
      writeStored(REPORTED_KEY, JSON.stringify([...next].slice(-MAX_REPORTED)));
      return next;
    });
  };

  const handleImport = async () => {
    if (!(await acceptRules())) return;
    const picked = await open({ multiple: false, filters: [{ name: "PNG", extensions: ["png"] }] });
    if (typeof picked !== "string") return;
    const fileName = picked.split(/[\\/]/).pop() ?? "Cape";
    const name = fileName.replace(/\.png$/i, "");
    try {
      const cape = await importCape(picked, name);
      toast.success(t("salami.capes.imported", { name: cape.name }));
      // Neu laden reicht das Cape zur Prüfung ein
      await wearIfApproved(cape, await reload());
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    }
  };

  /** Galerie-Cape tragen: erst zu den eigenen Capes holen (falls nötig), dann auswählen. */
  const handleAdopt = async (cape: SalamiGalleryCape) => {
    const own = ownByShareId.get(cape.id);
    if (own) return pickOwn(own);
    if (adopting) return;
    setAdopting(cape.id);
    try {
      const adopted = await adoptGalleryCape(
        cape.id,
        officialName(cape) ?? t("salami.capes.gallery.default_name", { id: cape.id.slice(0, 4) }),
      );
      toast.success(t("salami.capes.gallery.adopted", { name: adopted.name }));
      // Die Karte steht jetzt für das eigene Cape – Vorschau links mitziehen
      setHovered((h) => (h === `${GALLERY_PREFIX}${cape.id}` ? adopted.id : h));
      await wearIfApproved(adopted, await reload());
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    } finally {
      setAdopting(null);
    }
  };

  const handleDelete = async (cape: SalamiCape) => {
    const confirmed = await confirm({
      title: t("salami.capes.delete"),
      message: t("salami.capes.delete_confirm", { name: cape.name }),
      confirmText: t("salami.capes.delete"),
      type: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteCape(cape.id);
      await reload();
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    }
  };

  const handleRename = async () => {
    if (!renaming) return;
    try {
      await renameCape(renaming.id, renaming.name);
      setRenaming(null);
      await reload();
    } catch (error) {
      toast.error(t("salami.capes.error", { error: errorText(error) }));
    }
  };

  const selected = overview?.selected ?? null;
  const previewSelection = hovered ?? selected;
  const previewImage = imageOf(previewSelection);
  const previewCape = overview?.capes.find((c) => c.id === previewSelection) ?? null;

  const reviewOf = (cape: SalamiCape): { state: ReviewState; reason?: string } | null => {
    if (!reviews) return null;
    const review = reviews[cape.share_id];
    return review ? { state: review.status, reason: review.reason } : { state: "new" };
  };

  const reviewHint = (review: { state: ReviewState; reason?: string }) =>
    review.state === "rejected" && review.reason
      ? t("salami.capes.review.rejected_reason", { reason: review.reason })
      : t(`salami.capes.review.${review.state}_hint`);

  /** Klick auf ein eigenes Cape: nur freigegebene werden getragen, sonst steht da, warum nicht. */
  const pickOwn = (cape: SalamiCape) => {
    if (reviews === undefined) return;
    const review = reviewOf(cape);
    if (review?.state === "approved") return void choose(cape.id);
    toast(review ? reviewHint(review) : t("salami.capes.review.unknown_hint"), { duration: 6000 });
  };

  const reviewBadge = (cape: SalamiCape) => {
    const review = reviewOf(cape);
    if (!review) return null;
    const style = REVIEW_STYLE[review.state];
    return (
      <span title={reviewHint(review)} className="inline-flex max-w-full whitespace-nowrap">
        <DeliLabel size="sm" tone={style.tone}>
          <Icon icon={style.icon} className="-ml-0.5 h-3 w-3" />
          {t(`salami.capes.review.${review.state}`)}
        </DeliLabel>
      </span>
    );
  };

  const card = (
    key: string,
    selection: string | null,
    image: string | null,
    label: string,
    { extra, onPick, placeholder = "solar:forbidden-circle-bold", locked = false, lockedHint }: CardOptions = {},
  ) => {
    const isSelected = selected === selection;
    return (
      <div
        key={key}
        onMouseEnter={() => setHovered(selection)}
        onMouseLeave={() => setHovered(null)}
        className={cn("group relative flex flex-col items-center gap-2 p-3", SHOP_CARD_CLASS)}
        style={shopCardStyle(accent.value, isSelected)}
      >
        <button
          type="button"
          onClick={
            selection === null
              ? () => void choose(null)
              : () => setDetail({ selection, equip: onPick ?? (() => void choose(selection)), lockedHint })
          }
          className="flex w-full flex-col items-center gap-2 focus:outline-none"
          aria-pressed={isSelected}
        >
          <div
            className={cn("flex h-[120px] w-full items-center justify-center", locked && "opacity-45 grayscale")}
            style={SHOP_WELL}
          >
            {image ? (
              <CapeFace src={image} width={70} />
            ) : (
              <Icon icon={placeholder} className="h-8 w-8 text-white/40" />
            )}
          </div>
          <span className="max-w-full truncate font-minecraft text-sm text-white">{label}</span>
        </button>
        {isSelected && (
          <span className="pointer-events-none absolute right-1.5 top-1.5">
            <DeliLabel size="sm" tone="red">
              {t("salami.capes.selected")}
            </DeliLabel>
          </span>
        )}
        {extra}
      </div>
    );
  };

  const ownCapeActions = (cape: SalamiCape) =>
    renaming?.id === cape.id ? (
      <form
        className="flex w-full gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void handleRename();
        }}
      >
        <input
          autoFocus
          value={renaming.name}
          maxLength={40}
          onChange={(e) => setRenaming({ id: cape.id, name: e.target.value })}
          onBlur={() => void handleRename()}
          className="w-full border px-2 py-1 text-xs text-white outline-none focus:border-white/30"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.35)", borderColor: SURFACE.lineStrong }}
          aria-label={t("salami.capes.name_prompt")}
        />
      </form>
    ) : (
      <div className="flex gap-1 opacity-70 transition-opacity group-hover:opacity-100">
        {[
          { icon: "solar:pen-bold", label: t("salami.capes.edit"), onClick: () => setEditor({ cape }) },
          { icon: "solar:text-field-bold", label: t("salami.capes.rename"), onClick: () => setRenaming({ id: cape.id, name: cape.name }) },
          { icon: "solar:trash-bin-trash-bold", label: t("salami.capes.delete"), onClick: () => void handleDelete(cape) },
        ].map((action) => (
          <button
            key={action.icon}
            type="button"
            title={action.label}
            aria-label={action.label}
            onClick={action.onClick}
            className="p-1.5 text-white/70 transition-colors duration-150 hover:text-white"
            style={{ backgroundColor: SURFACE.hover, boxShadow: "0 1px 0 rgba(0, 0, 0, 0.32)" }}
          >
            <Icon icon={action.icon} className="h-4 w-4" />
          </button>
        ))}
      </div>
    );

  // Salami-Feinkost: Hauptaktion voll im Akzent mit harter Kante, die anderen neutral mit weicher Kante
  const actionButton = (icon: string, label: string, onClick: () => void, primary = false) => (
    <Button
      variant={primary ? "3d" : "secondary"}
      size="xs"
      onClick={onClick}
      icon={<Icon icon={icon} className="h-5 w-5" />}
      className="px-4 font-minecraft text-sm"
    >
      {label}
    </Button>
  );

  // Große Ansicht: die Karte kann sich inzwischen geändert haben (Galerie-Cape geholt → eigenes Cape)
  const detailSelection =
    detail?.selection.startsWith(GALLERY_PREFIX) && ownByShareId.get(detail.selection.slice(GALLERY_PREFIX.length))
      ? ownByShareId.get(detail.selection.slice(GALLERY_PREFIX.length))!.id
      : (detail?.selection ?? null);
  const detailImage = imageOf(detailSelection);
  const detailCape = overview?.capes.find((c) => c.id === detailSelection) ?? null;
  const detailWorn = detail !== null && detailSelection === selected;
  const detailActions: DetailAction[] = !detail
    ? []
    : [
        ...(detailWorn
          ? [{ label: t("salami.detail.unequip"), icon: "solar:close-circle-bold", onClick: () => void choose(null) }]
          : detail.lockedHint
            ? []
            : [
                {
                  label: detailSelection?.startsWith(GALLERY_PREFIX) ? t("salami.detail.cape_get") : t("salami.detail.equip"),
                  icon: "solar:check-circle-bold",
                  primary: true,
                  busy: adopting !== null,
                  onClick: detail.equip,
                },
              ]),
        { label: t("salami.detail.close"), icon: "solar:arrow-left-bold", onClick: () => setDetail(null) },
      ];

  return (
    <div className="flex h-full gap-6 overflow-hidden p-6">
      {detail && (
        <CosmeticDetail
          title={nameOf(detailSelection)}
          badge={
            detailWorn ? (
              <DeliLabel size="sm" tone="red">
                {t("salami.detail.equipped")}
              </DeliLabel>
            ) : undefined
          }
          viewer={{ cape: detailImage }}
          actions={detailActions}
          onClose={() => setDetail(null)}
        >
          {detail.lockedHint && <p className="mt-2 text-xs leading-relaxed text-white/70">🔒 {detail.lockedHint}</p>}
          {detailSelection?.startsWith(GALLERY_PREFIX) && (
            <p className="mt-2 text-xs leading-relaxed text-white/70">{t("salami.capes.gallery.preview_hint")}</p>
          )}
          {detailCape && reviews !== undefined && (
            <div className="mt-2 flex flex-col items-start gap-1.5">
              {reviewBadge(detailCape)}
              <p className="text-xs leading-relaxed text-white/70">
                {reviewOf(detailCape) ? reviewHint(reviewOf(detailCape)!) : t("salami.capes.review.unknown_hint")}
              </p>
            </div>
          )}
          <p className="mt-2 text-xs leading-relaxed text-white/55">{t("salami.capes.visibility")}</p>
          <p className="mt-2 text-xs leading-relaxed text-white/55">{t("salami.detail.live_hint")}</p>
        </CosmeticDetail>
      )}
      <aside className="custom-scrollbar flex w-[280px] shrink-0 flex-col gap-3 overflow-y-auto">
        <ShopPreviewCard
          viewerStyle={{ backgroundColor: "rgba(0, 0, 0, 0.28)" }}
          viewer={
            previewImage ? (
              <Cape3D src={previewImage} className="h-full w-full" />
            ) : (
              <div className="flex h-full items-center justify-center text-white/40">
                <Icon icon="solar:forbidden-circle-bold" className="h-12 w-12" />
              </div>
            )
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-minecraft text-xl leading-tight text-white">{nameOf(previewSelection)}</span>
            {previewSelection === selected && (
              <DeliLabel size="sm" tone="red">
                {t("salami.capes.selected")}
              </DeliLabel>
            )}
          </div>
          {previewSelection?.startsWith(GALLERY_PREFIX) && (
            <p className="mt-2 text-xs leading-relaxed text-white/70">{t("salami.capes.gallery.preview_hint")}</p>
          )}
          {previewCape && reviews !== undefined && (
            <div className="mt-2 flex flex-col items-start gap-1.5">
              {reviewBadge(previewCape)}
              <p className="text-xs leading-relaxed text-white/70">
                {reviewOf(previewCape) ? reviewHint(reviewOf(previewCape)!) : t("salami.capes.review.unknown_hint")}
              </p>
            </div>
          )}
          <p className="mt-2 text-xs leading-relaxed text-white/55">{t("salami.capes.preview_hint")}</p>
        </ShopPreviewCard>
      </aside>

      <section className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
        <p className="text-sm text-white/70">{t("salami.capes.subtitle")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {actionButton("solar:pen-new-square-bold", t("salami.capes.create"), () => void handleCreate(), true)}
          {actionButton("solar:gallery-add-bold", t("salami.capes.import"), () => void handleImport())}
          {actionButton("solar:download-minimalistic-bold", t("salami.capes.template"), () => void handleTemplate())}
        </div>
        <details
          className="mt-4 border px-4 py-3 text-sm text-white/75"
          style={{ backgroundColor: SURFACE.base, borderColor: SURFACE.line, borderRadius: "var(--border-radius)" }}
        >
          <summary className="cursor-pointer select-none font-minecraft text-white">{t("salami.capes.rules.title")}</summary>
          <p className="mt-2">{t("salami.capes.rules.intro")}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {RULES.map((n) => (
              <li key={n}>{t(`salami.capes.rules.${n}`)}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-white/55">{t("salami.capes.rules.outro")}</p>
        </details>

        <ShopHeading className="mb-3 mt-7">{t("salami.capes.builtin")}</ShopHeading>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {(overview?.builtin ?? []).map((name) =>
            capeLocked(rewards, name)
              ? card(name, `${BUILTIN_PREFIX}${name}`, builtinCapeImage(name), t(`salami.capes.${name}`), {
                  locked: true,
                  lockedHint: t("salami.quests.locked_hint"),
                  extra: (
                    <span title={t("salami.quests.locked_hint")} className="inline-flex max-w-full whitespace-nowrap">
                      <DeliLabel size="sm" tone="red">
                        <Icon icon="solar:lock-keyhole-bold" className="-ml-0.5 h-3 w-3" />
                        {t("salami.quests.locked")}
                      </DeliLabel>
                    </span>
                  ),
                })
              : card(name, `${BUILTIN_PREFIX}${name}`, builtinCapeImage(name), t(`salami.capes.${name}`)),
          )}
          {card("none", null, null, t("salami.capes.none"))}
        </div>

        <ShopHeading className="mb-3 mt-7">{t("salami.capes.own")}</ShopHeading>
        {overview && overview.capes.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
            {overview.capes.map((cape) =>
              card(cape.id, cape.id, cape.image, cape.name, {
                onPick: () => pickOwn(cape),
                locked: reviews !== undefined && reviewOf(cape)?.state !== "approved",
                extra: (
                  <>
                    {reviewBadge(cape)}
                    {ownCapeActions(cape)}
                  </>
                ),
              }),
            )}
          </div>
        ) : (
          <div
            className="border border-dashed p-5 text-sm text-white/75"
            style={{ borderColor: SURFACE.lineStrong, borderRadius: "var(--border-radius)" }}
          >
            <div className="mb-2 font-minecraft text-white">{t("salami.capes.empty_title")}</div>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("salami.capes.empty_step1")}</li>
              <li>{t("salami.capes.empty_step2")}</li>
              <li>{t("salami.capes.empty_step3")}</li>
            </ol>
          </div>
        )}

        <ShopHeading className="mt-7">{t("salami.capes.gallery.title")}</ShopHeading>
        <p className="mb-3 mt-1 text-xs leading-relaxed text-white/55">{t("salami.capes.gallery.subtitle")}</p>
        {gallery === null ? (
          <LoadingSpinner size="sm" shadowDepth="none" message={t("salami.capes.gallery.loading")} className="items-start py-4" />
        ) : gallery === "error" ? (
          <EmptyState
            icon="solar:cloud-cross-bold"
            message={t("salami.capes.gallery.error")}
            compact
            fullHeight={false}
            action={actionButton("solar:refresh-bold", t("salami.capes.gallery.retry"), () => void loadGallery())}
          />
        ) : galleryList.length === 0 ? (
          <EmptyState icon="solar:gallery-bold" message={t("salami.capes.gallery.empty")} compact fullHeight={false} />
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
              {visibleGallery.map((entry) => {
                const own = ownByShareId.get(entry.id);
                const image = own?.image ?? galleryImages[entry.id];
                return card(
                  `gallery-${entry.id}`,
                  own ? own.id : `${GALLERY_PREFIX}${entry.id}`,
                  image || null,
                  own?.name ?? officialName(entry) ?? t("salami.capes.gallery.cape"),
                  {
                    onPick: () => void handleAdopt(entry),
                    placeholder: image === false ? "solar:forbidden-circle-bold" : "svg-spinners:ring-resize",
                    extra: (
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {adopting === entry.id && <Icon icon="svg-spinners:ring-resize" className="h-3.5 w-3.5 text-white/70" />}
                        {entry.official && (
                          <span className="inline-flex whitespace-nowrap">
                            <DeliLabel size="sm" tone="red">{t("salami.capes.gallery.official")}</DeliLabel>
                          </span>
                        )}
                        {own && (
                          <span className="inline-flex whitespace-nowrap">
                            <DeliLabel size="sm">{t("salami.capes.gallery.owned")}</DeliLabel>
                          </span>
                        )}
                        {entry.wearers > 0 && (
                          <span
                            title={t("salami.capes.gallery.wearers", { count: entry.wearers })}
                            className="flex items-center gap-1 px-1 font-minecraft text-xs text-white/60"
                          >
                            <Icon icon="solar:users-group-rounded-bold" className="h-3.5 w-3.5" />
                            {entry.wearers}
                          </span>
                        )}
                        {!own && !entry.official && (
                          <button
                            type="button"
                            title={t("salami.capes.gallery.report")}
                            aria-label={t("salami.capes.gallery.report")}
                            onClick={() => setReporting(entry.id)}
                            className="p-1 text-white/60 opacity-60 transition-opacity hover:bg-white/10 hover:text-red-300 focus:opacity-100 group-hover:opacity-100"
                          >
                            <Icon icon="solar:flag-bold" className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ),
                  },
                );
              })}
            </div>
            {galleryList.length > galleryShown && (
              <div className="mt-3">
                {actionButton(
                  "solar:alt-arrow-down-bold",
                  t("salami.capes.gallery.more", { count: galleryList.length - galleryShown }),
                  () => setGalleryShown((n) => n + GALLERY_PAGE),
                )}
              </div>
            )}
          </>
        )}
      </section>

      {editor && (
        <CapeEditor
          target={editor}
          onClose={() => setEditor(null)}
          onSaved={async (cape) => {
            setEditor(null);
            toast.success(t("salami.capes.saved", { name: cape.name }));
            await wearIfApproved(cape, await reload());
          }}
        />
      )}

      {reporting && (
        <CapeReportDialog
          id={reporting}
          image={galleryImages[reporting] || null}
          onClose={() => setReporting(null)}
          onReported={hideReported}
        />
      )}
      {confirmDialog}
    </div>
  );
}
