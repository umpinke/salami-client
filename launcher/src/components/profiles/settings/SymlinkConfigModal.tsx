import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { Button } from "../../ui/buttons/Button";
import { Modal } from "../../ui/Modal";
import { open } from "@tauri-apps/plugin-dialog";

interface SymlinkConfigModalProps {
  externalPath: string;
  profileInstancePath: string; // Path to the profile's instance folder
  onConfirm: (targetPath: string) => void;
  onCancel: () => void;
}

export function SymlinkConfigModal({
  externalPath,
  profileInstancePath,
  onConfirm,
  onCancel,
}: SymlinkConfigModalProps) {
  const { t } = useTranslation();
  // Extract the folder name from the external path - this stays fixed
  const getFolderName = (path: string) => {
    const parts = path.replace(/\\/g, "/").split("/");
    return parts[parts.length - 1] || "folder";
  };

  const folderName = getFolderName(externalPath);
  const [targetDirectory, setTargetDirectory] = useState<string>("");
  const [selectedAbsolutePath, setSelectedAbsolutePath] = useState<string | null>(null);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

  const handleSelectTargetDirectory = async () => {
    try {
      // Use the last selected path or the profile instance path as default
      const defaultPath = selectedAbsolutePath || profileInstancePath;
      
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: defaultPath,
        title: t('symlink.select_target_title'),
      });

      if (selected && typeof selected === "string") {
        setSelectedAbsolutePath(selected);
        
        // Calculate relative path from profile instance path
        const normalizedProfile = profileInstancePath.replace(/\\/g, "/");
        const normalizedSelected = selected.replace(/\\/g, "/");
        
        if (normalizedSelected.startsWith(normalizedProfile)) {
          const relativePath = normalizedSelected
            .substring(normalizedProfile.length)
            .replace(/^\/+/, "");
          setTargetDirectory(relativePath);
        } else {
          // Selected folder is outside profile
          setTargetDirectory("");
          alert(t('symlink.select_folder_inside_profile'));
        }
      }
    } catch (error) {
      console.error("Failed to open directory picker:", error);
    }
  };

  const handleConfirm = () => {
    // Build the final path: targetDirectory/folderName
    const finalPath = targetDirectory 
      ? `${targetDirectory.replace(/^\/+|\/+$/g, "")}/${folderName}`
      : folderName;
    onConfirm(finalPath);
  };

  // Calculate the final absolute path where the symlink will be created
  const getFinalAbsolutePath = () => {
    const normalizedBase = profileInstancePath.replace(/\\/g, "/").replace(/\/$/, "");
    if (targetDirectory) {
      return `${normalizedBase}/${targetDirectory}/${folderName}`;
    }
    return `${normalizedBase}/${folderName}`;
  };

  return (
    <Modal
      title={t('symlink.configure')}
      onClose={onCancel}
      width="md"
      footer={
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="3d"
            onClick={handleConfirm}
          >
            <span className="flex items-center gap-2">
              <Icon icon="solar:link-linear" className="w-4 h-4" />
              <span>{t('symlink.create')}</span>
            </span>
          </Button>
        </div>
      }
    >
      <div className="look-set-dialog">
        {/* External Source */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Icon 
              icon={externalPath.includes('.') && !externalPath.endsWith('/') && !externalPath.endsWith('\\') ? "solar:file-linear" : "solar:folder-linear"} 
              className="w-5 h-5 text-white/70" 
            />
            <h4 className="look-set-label">
              {externalPath.includes('.') && !externalPath.endsWith('/') && !externalPath.endsWith('\\') ? t('symlink.external_file') : t('symlink.external_folder')}
            </h4>
          </div>
          <div className="look-set-path">
            <p className="text-white/80 text-sm break-all font-mono">
              {externalPath}
            </p>
          </div>
          <p className="look-set-hint mt-2">
            <Icon icon="solar:refresh-linear" className="w-3 h-3 inline mr-1" />
            {externalPath.includes('.') && !externalPath.endsWith('/') && !externalPath.endsWith('\\') ? t('symlink.file_sync_hint') : t('symlink.folder_sync_hint')}
          </p>
        </div>

        {/* Advanced Settings - Collapsible */}
        <div>
          <button
            onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
            aria-expanded={isAdvancedOpen}
            className="look-set-fold"
          >
            <div className="flex items-center gap-2">
              <Icon icon="solar:settings-linear" className="w-4 h-4 text-white/70" />
              <span className="text-sm font-minecraft text-white tracking-wide">
                {t('symlink.advanced_custom_location')}
              </span>
              {targetDirectory && (
                <span className="text-xs text-white font-minecraft">
                  ({targetDirectory})
                </span>
              )}
            </div>
            <Icon 
              icon={isAdvancedOpen ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"} 
              className="w-4 h-4 text-white/50" 
            />
          </button>

          {isAdvancedOpen && (
            <div className="space-y-3 pt-2">
              <p className="look-set-hint">
                {t('symlink.default_location', { folder: folderName })}
                <br />
                {t('symlink.change_location_hint')}
              </p>
              
              <Button 
                onClick={handleSelectTargetDirectory}
                variant="secondary" 
                size="md" 
                className="w-full font-minecraft text-sm"
              >
                <span className="flex items-center gap-2">
                  <Icon icon="solar:folder-path-connect-linear" className="w-4 h-4" />
                  <span>{targetDirectory ? t('symlink.current_location', { path: `${targetDirectory}/` }) : t('symlink.select_custom_location')}</span>
                </span>
              </Button>

              {/* Show final path where symlink will be created */}
              <div className="look-set-path">
                <div className="flex items-center gap-2 mb-1">
                  <Icon icon="solar:map-point-linear" className="w-4 h-4 text-white" />
                  <span className="text-xs font-minecraft text-white tracking-wide">
                    {t('symlink.created_at')}
                  </span>
                </div>
                <p className="text-white/70 text-xs break-all font-mono pl-6">
                  {getFinalAbsolutePath()}
                </p>
              </div>

              {targetDirectory && (
                <button
                  onClick={() => {
                    setTargetDirectory("");
                    setSelectedAbsolutePath(null);
                  }}
                  className="text-xs text-white/50 hover:text-white transition-colors font-minecraft flex items-center gap-1"
                >
                  <Icon icon="solar:restart-linear" className="w-3 h-3" />
                  {t('symlink.reset_to_root')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

