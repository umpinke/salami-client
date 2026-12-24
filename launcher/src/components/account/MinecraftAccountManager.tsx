"use client";

import { Icon } from "@iconify/react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import type { MinecraftAccount } from "../../types/minecraft";
import { StatusMessage } from "../ui/StatusMessage";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { gsap } from "gsap";
import { PlayerHead } from "../common/PlayerHead";
import { useAddMinecraftAccount } from "../../hooks/useAddMinecraftAccount";

interface MinecraftAccountManagerProps {
  onClose: () => void;
  isInDropdown?: boolean;
}

export function MinecraftAccountManager({
  onClose,
  isInDropdown,
}: MinecraftAccountManagerProps) {
  const {
    accounts,
    isLoading,
    error,
    removeAccount,
    setActiveAccount,
  } = useMinecraftAuthStore();
  const { t } = useTranslation();
  const { startLogin: handleAddAccount } = useAddMinecraftAccount();

  const handleSetActive = async (accountId: string) => {
    try {
      await setActiveAccount(accountId);
    } catch (err) {
      console.error("Error setting active account:", err);
    }
  };

  const handleRemoveAccount = async (accountId: string) => {
    try {
      await removeAccount(accountId);
    } catch (err) {
      console.error("Error removing account:", err);
    }
  };

  const list =
    isLoading && accounts.length === 0 ? (
      <div className="schnitt-dlg-wait">
        <Icon icon="svg-spinners:ring-resize" />
        <span>{t('auth.loadingAccounts')}</span>
      </div>
    ) : accounts.length === 0 ? (
      <div className={isInDropdown ? "px-2.5 py-3" : "py-2"}>
        <p className="schnitt-dlg-name">{t('auth.noAccountsFound')}</p>
        <p className="schnitt-dlg-hint">{t('auth.addAccountToGetStarted')}</p>
      </div>
    ) : (
      accounts.map((account) => (
        <AccountItem
          key={account.id}
          account={account}
          onSetActive={handleSetActive}
          onRemoveAccount={handleRemoveAccount}
          isLoading={isLoading}
          isDropdownItem={isInDropdown}
        />
      ))
    );

  if (isInDropdown) {
    return (
      <>
        <div className="look-menu-head">
          <span>{t('auth.minecraftAccounts')}</span>
          <span className="schnitt-tools schnitt-tools--sm">
            <button type="button" onClick={onClose} title={t('common.close')} aria-label={t('common.close')}>
              <Icon icon="lucide:x" />
            </button>
          </span>
        </div>
        <div className="custom-scrollbar max-h-[300px] overflow-y-auto">{list}</div>
        <div className="look-menu-line" />
        <button type="button" className="look-menu-item" onClick={handleAddAccount} disabled={isLoading}>
          <Icon icon={isLoading ? "svg-spinners:ring-resize" : "lucide:plus"} className="h-5 w-5" />
          <span>{isLoading ? t('auth.processing') : t('auth.addAccount')}</span>
        </button>
      </>
    );
  }

  return (
    <Modal
      title={t('auth.accountManager')}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex justify-end">
          <Button
            variant="3d"
            onClick={handleAddAccount}
            disabled={isLoading}
            icon={<Icon icon={isLoading ? "svg-spinners:ring-resize" : "lucide:plus"} className="h-5 w-5" />}
          >
            {isLoading ? t('auth.processing') : t('auth.addMinecraftAccount')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 p-6">
        {error && <StatusMessage type="error" message={error} className="mb-0" />}
        <p className="schnitt-dlg-text">{t('auth.manageAccountsDescription')}</p>
        <div className="custom-scrollbar max-h-[40vh] overflow-y-auto">{list}</div>
      </div>
    </Modal>
  );
}

interface AccountItemProps {
  account: MinecraftAccount;
  onSetActive: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  isLoading: boolean;
  isDropdownItem?: boolean;
}

function AccountItem({
  account,
  onSetActive,
  onRemoveAccount,
  isLoading,
  isDropdownItem,
}: AccountItemProps) {
  const itemRef = useRef<HTMLDivElement>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const { t } = useTranslation();
  const handleAccountClick = () => {
    if (
      account.active ||
      isLoading ||
      isActivating ||
      isRemoving ||
      !itemRef.current
    )
      return;

    setIsActivating(true);
    gsap.to(itemRef.current, {
      scale: 0.97,
      duration: 0.1,
      yoyo: true,
      repeat: 1,
      ease: "power1.inOut",
      onComplete: () => {
        gsap.set(itemRef.current, { scale: 1 });
        const performSetActive = async () => {
          try {
            await onSetActive(account.id);
          } catch (err) {
            console.error("Error setting account active:", err);
          } finally {
            setIsActivating(false);
          }
        };
        performSetActive();
      },
    });
  };

  const handleRemoveClick = async () => {
    if (isLoading || isActivating || isRemoving) return;

    setIsRemoving(true);
    try {
      await onRemoveAccount(account.id);
    } catch (err) {
      console.error("Error removing account:", err);
      setIsRemoving(false);
    }
  };

  const effectiveIsLoading = isLoading || isActivating || isRemoving;

  const name = account.minecraft_username || account.username;

  return (
    <div ref={itemRef} className={`schnitt-konto ${isDropdownItem ? "" : "schnitt-konto--gross"}`} data-active={account.active || undefined}>
      <button
        type="button"
        className="schnitt-konto-pick"
        aria-pressed={account.active}
        disabled={effectiveIsLoading}
        onClick={handleAccountClick}
      >
        <span className="schnitt-konto-head">
          <PlayerHead uuid={account.id} username={name} size={64} fill className="text-xs" />
        </span>
        <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
        {(isActivating || account.active) && (
          <Icon icon={isActivating ? "svg-spinners:ring-resize" : "lucide:check"} className="schnitt-konto-mark" />
        )}
      </button>
      <span className={`schnitt-tools ${isDropdownItem ? "schnitt-tools--sm" : ""}`}>
        <button type="button" onClick={handleRemoveClick} disabled={effectiveIsLoading} title={t('auth.removeAccount')} aria-label={`${t('auth.removeAccount')}: ${name}`}>
          <Icon icon={isRemoving ? "svg-spinners:ring-resize" : "solar:trash-bin-trash-linear"} />
        </button>
      </span>
    </div>
  );
}
