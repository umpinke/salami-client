"use client";

import { useEffect, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";

interface NavigationHistoryProps {
  className?: string;
}

// Custom navigation icon button component
interface NavIconButtonProps {
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  "aria-label": string;
  className?: string;
}

function NavIconButton({
  icon,
  onClick,
  disabled = false,
  "aria-label": ariaLabel,
  className
}: NavIconButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "flex items-center justify-center h-8 w-8 rounded duration-150",
        "focus:outline-none focus:ring-0 active:bg-transparent",
        disabled
          ? "opacity-30 cursor-not-allowed"
          : "text-white/100 hover:text-white hover:bg-white/5 active:bg-transparent",
        className
      )}
    >
      {icon}
    </button>
  );
}

export function NavigationHistory({ className }: NavigationHistoryProps) {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { key } = useLocation();
  // Der Verlauf ist der des Fensters (`idx` zählt React Router mit). So stimmen die Knöpfe auch nach der Maus-Zurück-Taste
  // und nach „Zurück“ im Band.
  const index: number = window.history.state?.idx ?? 0;
  const [lastIndex, setLastIndex] = useState(index);

  useEffect(() => {
    setLastIndex((last) => (navigationType === "PUSH" ? index : Math.max(last, index)));
  }, [key, index, navigationType]);

  // Helper function for navigation buttons
  const createNavButton = (
    icon: React.ReactNode,
    onClick: () => void,
    disabled: boolean,
    ariaLabel: string
  ) => (
    <NavIconButton
      icon={icon}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
    />
  );

  const canGoBack = index > 0;
  const canGoForward = index < lastIndex;
  const handleGoBack = () => canGoBack && navigate(-1);
  const handleGoForward = () => canGoForward && navigate(1);

  // Keyboard shortcut support: Alt+Arrow and Cmd+Arrow (macOS)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input field or textarea
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' || 
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      ) {
        return;
      }

      // Handle Alt+Arrow or Meta+Arrow (Cmd key on macOS)
      if ((e.altKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoBack();
      } else if ((e.altKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        handleGoForward();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canGoBack, canGoForward, navigate]);

  return (
    <div className={`flex items-center gap-1 ${className}`} data-tauri-drag-region>
      {createNavButton(
        <Icon icon="solar:alt-arrow-left-linear" className="w-4 h-4 text-current" />,
        handleGoBack,
        !canGoBack,
        "Go back"
      )}
      {createNavButton(
        <Icon icon="solar:alt-arrow-right-linear" className="w-4 h-4 text-current" />,
        handleGoForward,
        !canGoForward,
        "Go forward"
      )}
    </div>
  );
}
