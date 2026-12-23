"use client";

import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";

interface GroupMigrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunch: () => void;
  onMigrate?: () => void;
  profileId?: string;
}

export function GroupMigrationModal({
  isOpen,
  onClose,
  onLaunch,
  onMigrate,
  profileId
}: GroupMigrationModalProps) {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const handleLaunch = () => {
    onLaunch();
  };

  const handleMigrate = () => {
    if (onMigrate) {
      onMigrate();
    }
  };

  return (
    <Modal
      title={t('group_migration.title')}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex justify-end gap-3">
          <Button onClick={handleLaunch} variant={onMigrate ? "secondary" : "3d"} size="md">
            {t('group_migration.button.skip_launch')}
          </Button>
          {onMigrate && (
            <Button onClick={handleMigrate} variant="3d" size="md">
              {t('group_migration.button.copy_files')}
            </Button>
          )}
        </div>
      }
    >
      <p className="schnitt-dlg-text p-6">{t('group_migration.description')}</p>
    </Modal>
  );
}
