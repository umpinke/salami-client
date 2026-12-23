"use client";

import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

import type {
  ExecutableContentReport,
  ImportSecurityReport,
  ProvenanceReport,
} from "../../../types/importPreview";

export function truncateEntry(value: string, max = 120): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export interface ImportSecurityPanelProps {
  security: ImportSecurityReport;
  provenance: ProvenanceReport;
  executableContent: ExecutableContentReport;
}

export function hasProvenanceFindings({
  security,
  provenance,
  executableContent,
}: ImportSecurityPanelProps): boolean {
  return (
    provenance.unknown.length > 0 ||
    security.thirdPartyDownloadHosts.length > 0 ||
    executableContent.scripts.length > 0 ||
    executableContent.natives.length > 0
  );
}

function FileList({ paths }: { paths: string[] }) {
  return (
    <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto custom-scrollbar pr-1">
      {paths.map((path, index) => (
        <li
          key={`${path}-${index}`}
          className="schnitt-dlg-hint break-all"
        >
          {truncateEntry(path)}
        </li>
      ))}
    </ul>
  );
}

export function ImportTrustWarning() {
  const { t } = useTranslation();

  return (
    <div className="look-status look-status--warning flex items-start gap-3 p-4">
      <Icon
        icon="solar:shield-warning-linear"
        className="schnitt-dlg-warn h-5 w-5 shrink-0"
      />
      <p className="schnitt-dlg-text">
        {t("profiles.import.trust_warning")}
      </p>
    </div>
  );
}

export function ImportSecurityPanel(props: ImportSecurityPanelProps) {
  const { t } = useTranslation();

  if (!hasProvenanceFindings(props)) return null;

  const { unknown, verifiedCount, incomplete } = props.provenance;
  const hosts = props.security.thirdPartyDownloadHosts;
  const { scripts, natives, scriptCount, nativeCount } = props.executableContent;

  return (
    <div className="look-status look-status--warning space-y-4 p-4">
      {natives.length > 0 && (
        <div className="flex items-start gap-3">
          <Icon
            icon="solar:danger-triangle-linear"
            className="schnitt-dlg-warn h-5 w-5 shrink-0"
          />
          <div className="min-w-0">
            <p className="schnitt-dlg-text">
              {t("profiles.import.natives_heading", { count: nativeCount })}
            </p>
            <p className="schnitt-dlg-hint mt-1">
              {t("profiles.import.natives_explainer")}
            </p>
            <FileList paths={natives} />
          </div>
        </div>
      )}

      {scripts.length > 0 && (
        <div className="flex items-start gap-3">
          <Icon
            icon="solar:code-linear"
            className="schnitt-dlg-warn h-5 w-5 shrink-0"
          />
          <div className="min-w-0">
            <p className="schnitt-dlg-text">
              {t("profiles.import.scripts_heading", { count: scriptCount })}
            </p>
            <p className="schnitt-dlg-hint mt-1">
              {t("profiles.import.scripts_explainer")}
            </p>
            <FileList paths={scripts} />
          </div>
        </div>
      )}

      {hosts.length > 0 && (
        <div className="flex items-start gap-3">
          <Icon
            icon="solar:global-linear"
            className="schnitt-dlg-warn h-5 w-5 shrink-0"
          />
          <div className="min-w-0">
            <p className="schnitt-dlg-text">
              {t("profiles.import.hosts_heading", { count: hosts.length })}
            </p>
            <p className="schnitt-dlg-hint mt-1">
              {t("profiles.import.hosts_explainer")}
            </p>
            <FileList paths={hosts} />
          </div>
        </div>
      )}

      {unknown.length > 0 && (
        <div className="flex items-start gap-3">
          <Icon
            icon="solar:question-circle-linear"
            className="schnitt-dlg-warn h-5 w-5 shrink-0"
          />
          <div className="min-w-0">
            <p className="schnitt-dlg-text">
              {t("profiles.import.unknown_heading", { count: unknown.length })}
            </p>
            <p className="schnitt-dlg-hint mt-1">
              {incomplete
                ? t("profiles.import.unknown_lookup_failed")
                : t("profiles.import.unknown_explainer", { count: verifiedCount })}
            </p>
            <ul className="mt-2 space-y-1 max-h-52 overflow-y-auto custom-scrollbar pr-1">
              {unknown.map((entry, index) => (
                <li
                  key={`${entry.name}-${index}`}
                  className="schnitt-dlg-hint break-all"
                >
                  {truncateEntry(entry.name)}
                  <span>
                    {" - "}
                    {t(`profiles.import.unknown_reason_${entry.reason}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
