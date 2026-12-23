"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { RunningInstancesIndicator } from "../process/RunningInstancesIndicator";
import { CurrentAccountDisplay } from "../account/CurrentAccountDisplay";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { MinecraftAccountManager } from "../account/MinecraftAccountManager";
import { UiZoomControls } from "./UiZoomControls";

interface UserProfileBarProps {
  className?: string;
}

export function UserProfileBar({ className }: UserProfileBarProps) {
  const { t } = useTranslation();
  const profileButtonRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const { initializeAccounts } = useMinecraftAuthStore();
  const accountCount = useMinecraftAuthStore((s) => s.accounts.length);

  useEffect(() => {
    initializeAccounts();
  }, [initializeAccounts]);

  // Removing the last account hands the screen over to the welcome gate. That
  // gate has to render below this dropdown (it opens the browser-login modal
  // itself, so it sits under the modal layer, while the dropdown portals above
  // it), so an open dropdown would be left floating over the sign-in screen —
  // an account manager for zero accounts. Close it instead.
  useEffect(() => {
    if (accountCount === 0) setIsAccountDropdownOpen(false);
  }, [accountCount]);

  const toggleAccountDropdown = () => {
    setIsAccountDropdownOpen(!isAccountDropdownOpen);
  };

  const handleCloseDropdown = () => {
    setIsAccountDropdownOpen(false);
  };

  return (
    <div className={cn("flex min-w-0 items-center", className)}>
      <UiZoomControls />
      <RunningInstancesIndicator />

      <div ref={profileButtonRef} className="min-w-0">
        <CurrentAccountDisplay onClick={toggleAccountDropdown} />
      </div>

      <Dropdown
        ref={dropdownRef}
        isOpen={isAccountDropdownOpen}
        onClose={handleCloseDropdown}
        triggerRef={profileButtonRef}
        width={300}
      >
        <MinecraftAccountManager onClose={handleCloseDropdown} isInDropdown />
      </Dropdown>
    </div>
  );
}
