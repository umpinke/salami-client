// Stick-Modus: Beim Start fragt der Launcher nach dem Stick-Passwort, wenn die Account-Datei
// auf dem Stick verschlüsselt ist. Ohne Passwort geht es ohne Account weiter.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { useGlobalModal } from "../../hooks/useGlobalModal";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import {
  getPortableStatus,
  portableError,
  setPortablePassword,
  unlockPortable,
} from "../../services/portable-service";

const MODAL_ID = "portable-unlock-modal";

function UnlockForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);

  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (forgot) {
        await setPortablePassword(password);
      } else {
        await unlockPortable(password);
      }
      await useMinecraftAuthStore.getState().initializeAccounts();
      onDone();
    } catch (err) {
      setError(portableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 space-y-4 font-minecraft">
      <p className="text-white/90">
        {forgot ? t("portable.unlock.forgot_text") : t("portable.unlock.text")}
      </p>
      <input
        type="password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder={t("portable.password")}
        className="w-full p-3 rounded-md bg-black/40 border border-[#ffffff20] text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-white/30"
        disabled={busy}
      />
      {error && <p className="text-red-300">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" size="md" onClick={() => setForgot(!forgot)} disabled={busy}>
          {forgot ? t("portable.unlock.back") : t("portable.unlock.forgot")}
        </Button>
        <Button variant="secondary" size="md" onClick={onDone} disabled={busy}>
          {t("portable.unlock.skip")}
        </Button>
        <Button size="md" onClick={submit} disabled={busy || !password}>
          {busy ? t("portable.unlock.busy") : forgot ? t("portable.unlock.new") : t("portable.unlock.open")}
        </Button>
      </div>
    </div>
  );
}

export function PortableUnlockModal() {
  const { t } = useTranslation();
  const { showModal, hideModal } = useGlobalModal();

  useEffect(() => {
    getPortableStatus()
      .then((status) => {
        if (!status.portable || !status.accounts.locked) return;
        const close = () => hideModal(MODAL_ID);
        showModal(
          MODAL_ID,
          <Modal title={t("portable.unlock.title")} onClose={close} width="md" variant="flat" closeOnClickOutside={false}>
            <UnlockForm onDone={close} />
          </Modal>,
        );
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
