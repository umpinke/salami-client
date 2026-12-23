// Einstellungen → Erweitert: Launcher samt Profilen, Modpacks, Einstellungen und (mit
// Passwort) Account auf einen USB-Stick kopieren. Im Stick-Modus: Stick-Passwort festlegen.
import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/buttons/Button";
import { Checkbox } from "../ui/Checkbox";
import { SettingsNote } from "../ui/settings/SettingsNote";
import { SettingsSection } from "../ui/settings/SettingsSection";
import {
  exportToStick,
  getPortableStatus,
  onExportProgress,
  portableError,
  setPortablePassword,
  type PortableExportProgress,
  type PortableExportResult,
  type PortableStatus,
} from "../../services/portable-service";
import { openLauncherDirectory } from "../../services/tauri-service";
import { formatBytes } from "../../utils/format-file-size";

const inputClass = "look-input look-set-input";

export function PortableSection({ keywords }: { keywords: string[] }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<PortableStatus | null>(null);
  const [withAccount, setWithAccount] = useState(true);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<PortableExportProgress | null>(null);
  const [result, setResult] = useState<PortableExportResult | null>(null);

  useEffect(() => {
    getPortableStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  const passwordProblem =
    password.length > 0 && password.length < 8
      ? t("portable.password_short")
      : repeat.length > 0 && repeat !== password
        ? t("portable.password_mismatch")
        : null;
  const passwordReady = password.length >= 4 && repeat === password;

  const startExport = async () => {
    if (withAccount && !passwordReady) return;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const dir = await open({ multiple: false, directory: true, title: t("portable.export.pick") });
    if (!dir || Array.isArray(dir)) return;

    setBusy(true);
    setResult(null);
    setProgress(null);
    const unlisten = await onExportProgress(setProgress);
    try {
      const res = await exportToStick(dir, withAccount ? password : null);
      setResult(res);
      setPassword("");
      setRepeat("");
      toast.success(t("portable.export.done"));
    } catch (err) {
      toast.error(portableError(err));
    } finally {
      unlisten();
      setBusy(false);
    }
  };

  const savePassword = async () => {
    if (!passwordReady) return;
    setBusy(true);
    try {
      await setPortablePassword(password);
      setPassword("");
      setRepeat("");
      setStatus(await getPortableStatus());
      toast.success(t("portable.stick.password_saved"));
    } catch (err) {
      toast.error(portableError(err));
    } finally {
      setBusy(false);
    }
  };

  const percent =
    progress && progress.total_bytes > 0
      ? Math.min(100, Math.round((progress.copied_bytes / progress.total_bytes) * 100))
      : 0;

  return (
    <SettingsSection
      id="settings-section-portable"
      title={t("portable.title")}
      icon="solar:usb-linear"
      keywords={keywords}
      description={t("portable.description")}
      help={
        <>
          <p>{t("portable.help.1")}</p>
          <p>{t("portable.help.2")}</p>
        </>
      }
    >
      <div className="look-set-form">
        {status?.portable && (
          <div className="look-set-form">
            <p className="flex items-center gap-2">
              <Icon icon="solar:usb-linear" className="w-5 h-5" />
              {t("portable.stick.running")}
            </p>
            {!status.accounts.has_password && !status.accounts.locked && (
              <>
                <p className="look-set-hint">{t("portable.stick.no_password")}</p>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("portable.password")} className={inputClass} disabled={busy} />
                <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} placeholder={t("portable.password_repeat")} className={inputClass} disabled={busy} />
                {passwordProblem && <p className="look-set-error">{passwordProblem}</p>}
                <Button size="md" onClick={savePassword} disabled={busy || !passwordReady}>
                  {t("portable.stick.save_password")}
                </Button>
              </>
            )}
          </div>
        )}

        <Checkbox
          checked={withAccount}
          onChange={(e) => setWithAccount(e.target.checked)}
          disabled={busy}
          label={t("portable.export.with_account")}
        />
        {withAccount && (
          <div className="look-set-form">
            <p className="look-set-hint">{t("portable.export.password_hint")}</p>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("portable.password")} className={inputClass} disabled={busy} />
            <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} placeholder={t("portable.password_repeat")} className={inputClass} disabled={busy} />
            {passwordProblem && <p className="look-set-error">{passwordProblem}</p>}
          </div>
        )}

        <Button size="md" onClick={startExport} disabled={busy || (withAccount && !passwordReady)} icon={<Icon icon="solar:usb-linear" />}>
          {busy ? t("portable.export.busy") : t("portable.export.button")}
        </Button>

        {busy && progress && (
          <div className="space-y-1">
            <div className="schnitt-bar">
              <span style={{ width: `${percent}%` }} />
            </div>
            <p className="look-set-hint truncate">
              {formatBytes(progress.copied_bytes, 1000)} / {formatBytes(progress.total_bytes, 1000)} · {progress.file}
            </p>
          </div>
        )}

        {!status?.portable && <BackToPcGuide />}

        {result && (
          <SettingsNote tone="success">
            <p>{t("portable.export.result", { files: result.files, size: formatBytes(result.bytes, 1000) })}</p>
            <p className="look-set-hint break-all">{t("portable.export.start_with", { exe: result.exe })}</p>
            {!result.with_account && <p className="look-set-hint">{t("portable.export.no_account")}</p>}
          </SettingsNote>
        )}
      </div>
    </SettingsSection>
  );
}

/** Anleitung: Daten vom Stick zurück in eine normale Installation holen. */
function BackToPcGuide() {
  const { t } = useTranslation();
  const steps = ["1", "2", "3", "4"];
  return (
    <details className="look-set-details">
      <summary>
        <Icon icon="solar:alt-arrow-right-linear" />
        {t("portable.back.title")}
      </summary>
      <ol>
        {steps.map((n) => (
          <li key={n}>{t(`portable.back.step${n}`)}</li>
        ))}
      </ol>
      <div className="mt-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<Icon icon="solar:folder-open-linear" />}
          onClick={() => openLauncherDirectory().catch((err) => toast.error(portableError(err)))}
        >
          {t("portable.back.open_folder")}
        </Button>
      </div>
    </details>
  );
}
