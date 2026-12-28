"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { openExternalUrl } from "../../services/tauri-service";
import {
  SalamiAppService,
  errorText,
  type SalamiAppStatus,
  type SalamiDevice,
  type SalamiPairCode,
  type SalamiSignedInLauncher,
} from "./salami-app-service";
import "./i18n";

/** Neue Geräte während der Code sichtbar ist, alle paar Sekunden nachsehen. */
const DEVICE_POLL_MS = 5000;

interface PairPhoneModalProps {
  status: SalamiAppStatus;
  onClose: () => void;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** „482913“ → „482 913“, damit man den Code leichter abtippt. */
function spacedCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export function PairPhoneModal({ status, onClose }: PairPhoneModalProps) {
  const { t, i18n } = useTranslation();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [code, setCode] = useState<SalamiPairCode | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [loadingCode, setLoadingCode] = useState(false);
  const [devices, setDevices] = useState<SalamiDevice[] | null>(null);
  const [launchers, setLaunchers] = useState<SalamiSignedInLauncher[]>([]);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const knownDevices = useRef<Set<string> | null>(null);

  const formatDate = useCallback(
    (iso: string | null) => {
      if (!iso) return "";
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return "";
      return date.toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
    },
    [i18n.language],
  );

  const newCode = useCallback(async () => {
    setLoadingCode(true);
    setCodeError(null);
    try {
      setCode(await SalamiAppService.pairCode());
    } catch (error) {
      setCode(null);
      setCodeError(errorText(error));
    } finally {
      setLoadingCode(false);
    }
  }, []);

  const loadDevices = useCallback(async () => {
    try {
      const { devices: list, launchers: pcs } = await SalamiAppService.devices();
      setDevicesError(null);
      setDevices(list);
      setLaunchers(pcs);
      const known = knownDevices.current;
      const fresh = known ? list.filter((device) => !known.has(device.id)) : [];
      knownDevices.current = new Set(list.map((device) => device.id));
      if (fresh.length > 0) {
        for (const device of fresh) {
          toast.success(t("salami.app.modal.paired", { name: device.name || t("salami.app.devices.unknown") }));
        }
        // Der Code ist jetzt verbraucht – gleich einen frischen für das nächste Handy
        void newCode();
      }
    } catch (error) {
      setDevicesError(errorText(error));
    }
  }, [newCode, t]);

  // Beim Öffnen genau einen Code erzeugen (nicht bei jedem Neuzeichnen)
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void newCode().then(loadDevices);
  }, [newCode, loadDevices]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const expiresAt = code ? new Date(code.expiresAt).getTime() : 0;
  const remaining = expiresAt - now;
  const expired = !!code && remaining <= 0;

  useEffect(() => {
    if (!code || expired) return;
    const timer = window.setInterval(() => void loadDevices(), DEVICE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [code, expired, loadDevices]);

  const removeDevice = async (device: SalamiDevice) => {
    const name = device.name || t("salami.app.devices.unknown");
    const ok = await confirm({
      title: t("salami.app.devices.remove_title"),
      message: t("salami.app.devices.remove_confirm", { name }),
      confirmText: t("salami.app.devices.remove"),
      type: "danger",
    });
    if (!ok) return;
    try {
      await SalamiAppService.removeDevice(device.id);
      toast.success(t("salami.app.devices.removed"));
      await loadDevices();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const signOut = async (launcher: SalamiSignedInLauncher | null) => {
    const ok = await confirm({
      title: launcher ? t("salami.app.pcs.sign_out_title") : `${t("salami.app.pcs.everywhere")}?`,
      message: launcher
        ? t("salami.app.pcs.sign_out_confirm", { date: formatDate(launcher.lastSeen) })
        : t("salami.app.pcs.everywhere_confirm"),
      confirmText: launcher ? t("salami.app.pcs.sign_out") : t("salami.app.pcs.everywhere"),
      type: "danger",
    });
    if (!ok) return;
    try {
      if (launcher) await SalamiAppService.removeDevice(launcher.id);
      else await SalamiAppService.signOutEverywhere();
      toast.success(launcher ? t("salami.app.pcs.signed_out") : t("salami.app.pcs.everywhere_done"));
      // Der Server verwirft dabei auch den offenen Code
      await newCode();
      await loadDevices();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const qrSrc = code ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.qrSvg)}` : null;

  return (
    <Modal title={t("salami.app.modal.title")} onClose={onClose} width="md">
      <div className="schnitt-pair">
        {status.accountName && <p>{t("salami.app.modal.account", { name: status.accountName })}</p>}
        {!status.enabled && <p className="schnitt-pair-warn">{t("salami.app.modal.sync_off")}</p>}

        <div className="schnitt-pair-code">
          <div className="schnitt-pair-qr">
            {qrSrc && !expired ? (
              <img src={qrSrc} alt={code?.url ?? ""} draggable={false} />
            ) : (
              <Icon icon={loadingCode ? "svg-spinners:ring-resize" : "solar:qr-code-linear"} aria-hidden="true" />
            )}
          </div>
          <div>
            <span>{t("salami.app.modal.code")}</span>
            {code && !expired ? (
              <>
                <b>{spacedCode(code.code)}</b>
                <span>{t("salami.app.modal.valid_for", { time: formatRemaining(remaining) })}</span>
              </>
            ) : loadingCode ? (
              <p>{t("salami.app.modal.loading")}</p>
            ) : codeError ? (
              <p className="schnitt-pair-error">{t("salami.app.modal.error", { error: codeError })}</p>
            ) : (
              <p>{t("salami.app.modal.expired")}</p>
            )}
            {(expired || codeError) && !loadingCode && (
              <button type="button" className="schnitt-pill" onClick={() => void newCode()}>
                {codeError ? t("salami.app.modal.retry") : t("salami.app.modal.new_code")}
              </button>
            )}
          </div>
        </div>
        <p>{t("salami.app.modal.steps")}</p>

        <button type="button" className="schnitt-pair-app" onClick={() => void openExternalUrl(status.downloadUrl)}>
          <Icon icon="solar:download-minimalistic-linear" aria-hidden="true" />
          <span>
            <b>{t("salami.app.modal.get_app")}</b>
            <span>{t("salami.app.modal.get_app_hint")}</span>
          </span>
          <Icon icon="solar:arrow-right-up-linear" aria-hidden="true" />
        </button>

        <h3>{t("salami.app.devices.title")}</h3>
        {devicesError ? (
          <p className="schnitt-pair-error">{t("salami.app.devices.failed", { error: devicesError })}</p>
        ) : devices === null ? null : devices.length === 0 ? (
          <p>{t("salami.app.devices.empty")}</p>
        ) : (
          <ul>
            {devices.map((device) => (
              <li key={device.id}>
                <Icon icon="solar:smartphone-linear" aria-hidden="true" />
                <span>
                  <b title={device.name || undefined}>{device.name || t("salami.app.devices.unknown")}</b>
                  <span>
                    {[
                      device.pairedAt && t("salami.app.devices.paired_at", { date: formatDate(device.pairedAt) }),
                      device.lastSeen && t("salami.app.devices.last_seen", { date: formatDate(device.lastSeen) }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => void removeDevice(device)}>
                  {t("salami.app.devices.remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {!devicesError && launchers.length > 0 && (
          <>
            <h3>{t("salami.app.pcs.title")}</h3>
            <ul>
              {launchers.map((launcher) => (
                <li key={launcher.id}>
                  <Icon icon="solar:monitor-linear" aria-hidden="true" />
                  <span>
                    <b>{t(launcher.thisLauncher ? "salami.app.pcs.this" : "salami.app.pcs.other")}</b>
                    <span>
                      {[
                        launcher.signedInAt && t("salami.app.pcs.signed_in_at", { date: formatDate(launcher.signedInAt) }),
                        launcher.lastSeen && t("salami.app.devices.last_seen", { date: formatDate(launcher.lastSeen) }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {!launcher.thisLauncher && (
                    <Button size="sm" variant="ghost" onClick={() => void signOut(launcher)}>
                      {t("salami.app.pcs.sign_out")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {!devicesError && (launchers.some((l) => !l.thisLauncher) || (devices?.length ?? 0) > 0) && (
          <button type="button" className="schnitt-pill" onClick={() => void signOut(null)}>
            {t("salami.app.pcs.everywhere")}
          </button>
        )}
      </div>
      {confirmDialog}
    </Modal>
  );
}
