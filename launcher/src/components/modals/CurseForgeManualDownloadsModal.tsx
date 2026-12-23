import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { listen } from "@tauri-apps/api/event";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { openExternalUrl } from "../../services/tauri-service";
import { revealItemInDir } from "../../utils/opener-utils";
import { EventType, type EventPayload } from "../../types/events";
import "./curseforge-manual-i18n";
import { errorText } from "../../utils/error-text";

/** Eine Datei, die der Autor nur über die CurseForge-Webseite herausgibt (`integrations/curseforge_manual.rs`). */
interface ManualDownload {
  name: string;
  file_name: string;
  url: string;
  /** `null` = Mod, sonst Unterordner wie `resourcepacks`. */
  folder: string | null;
  folder_path: string | null;
}

/** Fenster mit den CurseForge-Dateien, die der Spieler selbst herunterladen muss. */
export function CurseForgeManualDownloadsModal() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<ManualDownload[] | null>(null);

  useEffect(() => {
    const unlisten = listen<EventPayload>("state_event", (event) => {
      if (event.payload.event_type !== EventType.CurseforgeManualDownloads) return;
      try {
        const payload = JSON.parse(event.payload.message) as { files: ManualDownload[] };
        if (payload.files.length > 0) setFiles(payload.files);
      } catch (error) {
        console.error("[CurseForgeManualDownloads] Invalid payload:", error);
      }
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  if (!files) return null;

  const open = (url: string) =>
    openExternalUrl(url).catch((error) => toast.error(t("curseforge_manual.open_failed", { error: errorText(error) })));
  const reveal = (path: string) =>
    revealItemInDir(path).catch((error) => toast.error(t("curseforge_manual.open_failed", { error: errorText(error) })));

  const mods = files.filter((f) => !f.folder);
  const content = files.filter((f) => f.folder);

  const row = (file: ManualDownload) => (
    <li
      key={`${file.url}-${file.file_name}`}
      className="schnitt-row grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="min-w-0">
        <div className="schnitt-dlg-name truncate" title={file.name}>{file.name}</div>
        <div className="schnitt-dlg-hint truncate" title={file.file_name}>{file.file_name}</div>
        {file.folder && <div className="schnitt-dlg-hint">{t("curseforge_manual.folder", { folder: file.folder })}</div>}
      </div>
      <div className="flex shrink-0 gap-2">
        {file.folder_path && (
          <Button
            size="sm"
            variant="secondary"
            icon={<Icon icon="solar:folder-open-linear" className="h-4 w-4" />}
            onClick={() => void reveal(file.folder_path!)}
          >
            {t("curseforge_manual.open_folder")}
          </Button>
        )}
        <Button
          size="sm"
          icon={<Icon icon="solar:download-minimalistic-linear" className="h-4 w-4" />}
          onClick={() => void open(file.url)}
        >
          {t("curseforge_manual.open")}
        </Button>
      </div>
    </li>
  );

  return (
    <Modal
      title={t("curseforge_manual.title")}
      onClose={() => setFiles(null)}
      width="lg"
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="secondary" onClick={() => setFiles(null)}>{t("curseforge_manual.close")}</Button>
          <Button variant="3d" onClick={() => files.forEach((f) => void open(f.url))}>
            {t("curseforge_manual.open_all")}
          </Button>
        </div>
      }
    >
      <div className="space-y-5 p-6 text-white">
        <p className="schnitt-dlg-text">{t("curseforge_manual.intro")}</p>
        {mods.length > 0 && (
          <section className="space-y-1">
            <h3 className="schnitt-dlg-title">{t("curseforge_manual.mods")}</h3>
            <p className="schnitt-dlg-hint">{t("curseforge_manual.mods_hint")}</p>
            <ul className="schnitt-dlg-rows">{mods.map(row)}</ul>
          </section>
        )}
        {content.length > 0 && (
          <section className="space-y-1">
            <h3 className="schnitt-dlg-title">{t("curseforge_manual.content")}</h3>
            <p className="schnitt-dlg-hint">{t("curseforge_manual.content_hint")}</p>
            <ul className="schnitt-dlg-rows">{content.map(row)}</ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
