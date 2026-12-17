use crate::error::{AppError, CommandError};
use crate::integrations::launcher_import::model::{
    DetectedLauncher, ExternalInstancePreview, ExternalInstanceRef, ExternalLauncher,
    ImportSelection,
};
use crate::integrations::launcher_import::{control, detect, pipeline, preview};
use crate::state::State;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use uuid::Uuid;

/// Salami: Ordner eines anderen Launchers nur, wenn er automatisch gefunden wurde oder der Nutzer ihn
/// gewählt hat – sonst nativ fragen (Netzwerkpfade nie).
async fn approve_root(
    app: &tauri::AppHandle,
    launcher: Option<ExternalLauncher>,
    root: &Path,
) -> Result<(), CommandError> {
    let same = |candidate: &Path| {
        candidate == root
            || (!crate::utils::path_guard::is_network_path(root)
                && crate::sync::paths::same_location(candidate, root))
    };
    if let Some(launcher) = launcher {
        let adapter = detect::adapter_for(launcher)?;
        for candidate in adapter.candidate_roots() {
            if same(&candidate) {
                return Ok(());
            }
            if let Some(found) = adapter.probe(&candidate).await {
                if same(&found.root) {
                    return Ok(());
                }
            }
        }
    }
    crate::utils::user_paths::require_user_choice(
        app,
        root,
        "Der Launcher soll Profile aus diesem Ordner eines anderen Launchers lesen:\nThe launcher will read profiles from this folder of another launcher:",
    )
    .await?;
    Ok(())
}

/// Salami: nur Instanzen, die dieser Launcher wirklich auflistet – kein beliebiger Ordner.
async fn approve_instance(
    app: &tauri::AppHandle,
    launcher: ExternalLauncher,
    root: &Path,
    instance_dir: &Path,
) -> Result<(), CommandError> {
    approve_root(app, Some(launcher), root).await?;
    let (adapter, resolved) = detect::open(launcher, root).await?;
    let listed = adapter.list_instances(&resolved).await?;
    if listed.iter().any(|instance| Path::new(&instance.instance_dir) == instance_dir) {
        return Ok(());
    }
    Err(AppError::Other(format!("Not an instance of this launcher: {}", instance_dir.display())).into())
}

#[tauri::command]
pub async fn scan_external_launchers() -> Result<Vec<DetectedLauncher>, CommandError> {
    Ok(detect::scan_all().await)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddLauncherRootParams {
    pub path: String,
}

#[tauri::command]
pub async fn add_external_launcher_root(
    app: tauri::AppHandle,
    params: AddLauncherRootParams,
) -> Result<Option<DetectedLauncher>, CommandError> {
    approve_root(&app, None, Path::new(&params.path)).await?;
    Ok(detect::identify_launcher_at(&PathBuf::from(params.path)).await)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListExternalInstancesParams {
    pub launcher: ExternalLauncher,
    pub root: String,
}

#[tauri::command]
pub async fn list_external_instances(
    app: tauri::AppHandle,
    params: ListExternalInstancesParams,
) -> Result<Vec<ExternalInstanceRef>, CommandError> {
    approve_root(&app, Some(params.launcher), Path::new(&params.root)).await?;
    let (adapter, resolved) = detect::open(params.launcher, &PathBuf::from(params.root)).await?;

    let instances = adapter.list_instances(&resolved).await?;
    // Salami: Das Asset-Protokoll zeigt nur Launcher-Ordner – die Icons der gefundenen Instanzen
    // (Bilddateien des anderen Launchers) einzeln freigeben
    for instance in &instances {
        if let Some(icon) = instance.icon_path.as_deref() {
            let icon = std::path::Path::new(icon);
            if crate::utils::user_media::is_media_file(icon) {
                crate::utils::asset_scope::allow_launcher_file(&app, icon);
            }
        }
    }
    Ok(instances)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewExternalInstanceParams {
    pub launcher: ExternalLauncher,
    pub root: String,
    pub instance_dir: String,
    #[serde(default)]
    pub selection: Option<ImportSelection>,
    #[serde(default)]
    pub resolve_mods: bool,
}

#[tauri::command]
pub async fn preview_external_instance(
    app: tauri::AppHandle,
    params: PreviewExternalInstanceParams,
) -> Result<ExternalInstancePreview, CommandError> {
    approve_instance(&app, params.launcher, Path::new(&params.root), Path::new(&params.instance_dir)).await?;
    Ok(preview::preview_instance(
        params.launcher,
        &PathBuf::from(params.root),
        &PathBuf::from(params.instance_dir),
        preview::PreviewOptions {
            selection: params.selection.unwrap_or_default(),
            resolve_mods: params.resolve_mods,
        },
    )
    .await?)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportExternalInstanceParams {
    pub launcher: ExternalLauncher,
    pub root: String,
    pub instance_dir: String,
    #[serde(default)]
    pub selection: ImportSelection,
    pub name_override: Option<String>,
    pub group_override: Option<String>,
    pub norisk_pack_id: Option<String>,
    #[serde(default)]
    pub clear_norisk_pack: bool,
    pub event_id: Option<String>,
}

#[tauri::command]
pub async fn import_external_instance(
    app: tauri::AppHandle,
    params: ImportExternalInstanceParams,
) -> Result<Uuid, CommandError> {
    approve_instance(&app, params.launcher, Path::new(&params.root), Path::new(&params.instance_dir)).await?;
    let event_id = params
        .event_id
        .as_deref()
        .and_then(|value| Uuid::parse_str(value).ok());

    let profile_id = pipeline::import_instance(pipeline::ImportRequest {
        launcher: params.launcher,
        root: PathBuf::from(params.root),
        instance_dir: PathBuf::from(params.instance_dir),
        selection: params.selection,
        name_override: params.name_override,
        group_override: params.group_override,
        event_id,
    })
    .await?;

    let state = State::get().await?;

    if params.norisk_pack_id.is_some() || params.clear_norisk_pack {
        if let Ok(mut profile) = state.profile_manager.get_profile(profile_id).await {
            profile.selected_norisk_pack_id = if params.clear_norisk_pack {
                None
            } else {
                params.norisk_pack_id
            };
            if let Err(e) = state
                .profile_manager
                .update_profile(profile_id, profile)
                .await
            {
                log::error!(
                    "Failed to apply the NoRisk pack choice to imported profile {}: {}",
                    profile_id,
                    e
                );
            }
        }
    }

    if let Err(e) = state.event_state.trigger_profile_update(profile_id).await {
        log::error!(
            "Failed to emit TriggerProfileUpdate for imported profile {}: {}",
            profile_id,
            e
        );
    }

    Ok(profile_id)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelExternalImportParams {
    pub event_id: String,
}

#[tauri::command]
pub async fn cancel_external_import(
    params: CancelExternalImportParams,
) -> Result<bool, CommandError> {
    let event_id = Uuid::parse_str(&params.event_id)
        .map_err(|e| AppError::Other(format!("Invalid event id: {}", e)))?;

    Ok(control::cancel(event_id))
}
