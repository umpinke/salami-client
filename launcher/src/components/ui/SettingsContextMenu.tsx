"use client";

import React, { useEffect, useRef } from "react";
import { Icon } from "@iconify/react";
import { useThemeStore } from "../../store/useThemeStore";
import { SURFACE } from "./design-system";
import type { Profile } from "../../types/profile";

export interface ContextMenuItem {
  /** Unique identifier for the menu item */
  id: string;
  /** Label text to display */
  label: string;
  /** Icon to display */
  icon: string;
  /** Whether this is a destructive action (like delete) */
  destructive?: boolean;
  /** Whether to show a separator before this item */
  separator?: boolean;
  /** Whether this item is disabled */
  disabled?: boolean;
  /** Click handler */
  onClick: (profile: Profile) => void;
}

export interface SettingsContextMenuProps {
  /** The profile this menu is for */
  profile: Profile;
  /** Whether the menu is visible */
  isOpen: boolean;
  /** Position coordinates */
  position: { x: number; y: number };
  /** Menu items to display */
  items: ContextMenuItem[];
  /** Close handler */
  onClose: () => void;
  /** Optional ref to the settings button that triggers this menu */
  triggerButtonRef?: React.RefObject<HTMLElement>;
}

export function SettingsContextMenu({
  profile,
  isOpen,
  position,
  items,
  onClose,
  triggerButtonRef,
}: SettingsContextMenuProps) {
  const accentColor = useThemeStore((state) => state.accentColor);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      
      // Don't close if clicking inside the menu
      if (menuRef.current && menuRef.current.contains(target)) {
        return;
      }
      
      // Don't close if clicking on the trigger button or any button with data-action="settings" (let the button handle the toggle)
      if (triggerButtonRef?.current && triggerButtonRef.current.contains(target)) {
        return;
      }
      
      // Additional check: look for any settings button in the DOM tree (for list mode)
      const clickedElement = target as Element;
      const settingsButton = clickedElement.closest('button[data-action="settings"], button[title*="Profile Options"], button[title*="Profil Optionen"]');
      if (settingsButton) {
        return;
      }
      
      // Close if clicking anywhere else
      onClose();
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [isOpen, onClose]);

  // Close menu on escape key
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscape);
      return () => {
        document.removeEventListener("keydown", handleEscape);
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={menuRef}
      className="look-menu absolute z-50 overflow-hidden"
      style={{
        left: position.x,
        top: position.y,
        minWidth: "200px",
      }}
    >
      <div className="py-2">
        {items.map((item) => (
          <React.Fragment key={item.id}>
            {/* Separator */}
            {item.separator && (
              <div className="h-px bg-white/10 mx-2 my-2" />
            )}
            
            <button
              onClick={() => {
                if (!item.disabled) {
                  item.onClick(profile);
                  onClose();
                }
              }}
              className="look-menu-item"
              data-tone={item.destructive ? "danger" : undefined}
              disabled={item.disabled}
            >
              <Icon icon={item.icon} className="h-4 w-4 flex-shrink-0" />
              <span className="flex-1">{item.label}</span>
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
