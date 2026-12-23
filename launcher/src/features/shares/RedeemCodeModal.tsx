import { useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";

import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/buttons/Button";
import { useImportConfirmStore } from "../../store/import-confirm-store";
import { errorText } from "../friends/friends-service";
import { formatCodeInput, isCompleteCode, SharesService } from "./shares-service";

/** Code eingeben; danach übernimmt die normale Import-Vorschau. `onDone` schließt den Rahmen drumherum. */
export function RedeemCodeModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const requestImport = useImportConfirmStore((state) => state.requestImport);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = isCompleteCode(code) && !busy;

  const redeem = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const share = await SharesService.open(code);
      toast.success(t("salami.shares.redeem.done", { name: share.from }));
      onDone();
      await requestImport(share.filePath);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("salami.shares.redeem.title")}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex justify-end gap-3">
          <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="3d"
            size="md"
            onClick={() => void redeem()}
            disabled={!ready}
            icon={busy ? <Icon icon="svg-spinners:ring-resize" className="h-4 w-4" /> : null}
          >
            {t(busy ? "salami.shares.redeem.loading" : "salami.shares.redeem.button")}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void redeem();
        }}
      >
        <p className="schnitt-dlg-text">{t("salami.shares.redeem.text")}</p>
        <input
          autoFocus
          value={code}
          onChange={(e) => {
            setCode(formatCodeInput(e.target.value));
            setError(null);
          }}
          placeholder="ABCD-EFGH"
          spellCheck={false}
          autoComplete="off"
          aria-label={t("salami.shares.redeem.title")}
          className="look-input schnitt-dlg-code w-full px-4 py-3 outline-none"
        />
        {error && (
          <p role="alert" className="schnitt-dlg-error">
            <Icon icon="solar:danger-circle-linear" />
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
