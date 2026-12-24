"use client";

import { Icon } from "@iconify/react";

import { openExternalUrl } from "../../services/tauri-service";
import { cn } from "../../lib/utils";

interface BetaNoticeProps {
  tag: string;
  hint: string;
  feedbackLabel: string;
  feedbackUrl: string;
  className?: string;
}

export function BetaNotice({ tag, hint, feedbackLabel, feedbackUrl, className }: BetaNoticeProps) {
  return (
    <div className={cn("look-beta", className)}>
      <strong>{tag}</strong>
      <span>{hint}</span>

      <button
        type="button"
        onMouseDown={(event) => {
          event.preventDefault();
          openExternalUrl(feedbackUrl);
        }}
        onKeyDown={(event) => event.key === "Enter" && openExternalUrl(feedbackUrl)}
        className="look-set-link"
      >
        <Icon icon="ic:baseline-discord" className="h-4 w-4" />
        {feedbackLabel}
      </button>
    </div>
  );
}
