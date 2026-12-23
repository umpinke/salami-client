"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { listen, type Event as TauriEvent } from "@tauri-apps/api/event";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/buttons/Button";
import { StatusMessage } from "../ui/StatusMessage";
import { EventType, type EventPayload } from "../../types/events";

interface BrowserLoginModalProps {
  onCancel: () => Promise<void>;
}

// The backend's status texts are English; show each login step in the UI language.
const LOGIN_STEP_KEYS: Partial<Record<EventType, string>> = {
  [EventType.AccountLoginStarted]: "auth.startingLoginProcess",
  [EventType.AccountLoginWaitingForBrowser]: "auth.login_step.waiting_for_browser",
  [EventType.AccountLoginExchangingToken]: "auth.login_step.exchanging_token",
  [EventType.AccountLoginExchangingXboxToken]: "auth.login_step.xbox",
  [EventType.AccountLoginExchangingXstsToken]: "auth.login_step.xbox",
  [EventType.AccountLoginGettingMinecraftToken]: "auth.login_step.minecraft",
  [EventType.AccountLoginCheckingEntitlements]: "auth.login_step.entitlements",
  [EventType.AccountLoginFetchingProfile]: "auth.login_step.profile",
  [EventType.AccountLoginCompleted]: "auth.login_step.completed",
};

/**
 * Progress surface for the browser-based sign-in flow. Lives in its own file
 * because both the account manager and the launch-time login prompt open it.
 */
export function BrowserLoginModal({ onCancel }: BrowserLoginModalProps) {
  const { t } = useTranslation();
  const [loginStatus, setLoginStatus] = useState<string>(t('auth.startingLoginProcess'));
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unlisten = listen<EventPayload>("state_event", (event: TauriEvent<EventPayload>) => {
      const payload = event.payload;

      // Handle error events
      if (payload.event_type === EventType.Error && payload.error) {
        setError(payload.error);
        setLoginStatus(payload.message);
        return;
      }

      // Only handle account login events
      if (
        payload.event_type === EventType.AccountLoginStarted ||
        payload.event_type === EventType.AccountLoginWaitingForBrowser ||
        payload.event_type === EventType.AccountLoginExchangingToken ||
        payload.event_type === EventType.AccountLoginExchangingXboxToken ||
        payload.event_type === EventType.AccountLoginExchangingXstsToken ||
        payload.event_type === EventType.AccountLoginGettingMinecraftToken ||
        payload.event_type === EventType.AccountLoginCheckingEntitlements ||
        payload.event_type === EventType.AccountLoginFetchingProfile ||
        payload.event_type === EventType.AccountLoginCompleted
      ) {
        setError(null); // Clear error on successful progress
        const stepKey = LOGIN_STEP_KEYS[payload.event_type as EventType];
        setLoginStatus(stepKey ? t(stepKey) : payload.message);
        if (payload.progress !== null) {
          setProgress(payload.progress);
        }
      }
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  return (
    <Modal
      title={t('auth.browserLogin')}
      onClose={async () => {
        await onCancel();
      }}
      width="sm"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onCancel} size="md">
            {t('auth.cancelLogin')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 p-6">
        <div className="space-y-1">
          <h3 className="schnitt-dlg-name">{t('auth.signInViaBrowser')}</h3>
          <p className="schnitt-dlg-text">{t('auth.browserLoginDescription')}</p>
        </div>

        {error && <StatusMessage type="error" message={`${t('auth.loginError')}: ${error}`} className="mb-0" />}

        <div className="space-y-2" aria-live="polite">
          <div className={`flex items-baseline justify-between gap-4 ${error ? "schnitt-dlg-error" : "schnitt-dlg-hint"}`}>
            <span>{loginStatus}</span>
            {!error && <span className="tabular-nums">{Math.round(progress)}%</span>}
          </div>
          {!error && (
            <span className="schnitt-bar">
              <span style={{ width: `${progress}%` }} />
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}
