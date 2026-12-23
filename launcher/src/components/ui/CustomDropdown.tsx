"use client";

import { useState, useRef, useEffect } from "react";
import { Icon } from "@iconify/react";
import { getSizeClasses } from "./design-system";

export interface DropdownOption {
  value: string;
  label: string;
  icon?: string;
  separator?: boolean;
}

interface CustomDropdownProps {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  className?: string;
  variant?: 'default' | 'search';
  size?: 'sm' | 'md';
}

export function CustomDropdown({
  label,
  value,
  options,
  onChange,
  className = "",
  variant = 'default',
  size = 'md',
}: CustomDropdownProps) {
  const isSm = size === 'sm';
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  // mit Beschriftung oder als „search“ ein Feld, sonst nur ein Symbol (in der Suchleiste)
  const asField = variant === 'search' || Boolean(label);

  const selectedOption = options.find(opt => opt.value === value) || options[0];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleOptionClick = (optionValue: string) => {
    onChange(optionValue);
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* Label above (only if provided) */}
      {label && (
        <label className="block text-white font-smallcaps text-lg mb-2">
          {label}
        </label>
      )}

      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={
          asField
            ? `look-input flex w-full items-center justify-between gap-2 ${getSizeClasses(isSm ? 'sm' : 'lg', 'input')}`
            : 'look-btn look-btn--ghost look-btn--icon h-8 w-8'
        }
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={asField ? undefined : selectedOption?.label}
        title={selectedOption?.label}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedOption?.icon && <Icon icon={selectedOption.icon} className="h-4 w-4 flex-shrink-0" />}
          {label && <span className="truncate">{selectedOption?.label}</span>}
        </span>
        {label && (
          <Icon icon="solar:alt-arrow-down-linear" className={`h-4 w-4 flex-shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
        )}
      </button>

      {isOpen && (
        <div className={`look-menu absolute top-full mt-2 z-50 overflow-hidden left-0 ${asField ? 'right-0' : 'w-56'}`}>
          {options.map((option, index) => (
            <div key={option.value}>
              {option.separator && index > 0 && <div className="look-menu-line" />}
              <button type="button" onClick={() => handleOptionClick(option.value)} className="look-menu-item" data-active={option.value === value || undefined}>
                {option.icon && <Icon icon={option.icon} className="h-4 w-4 flex-shrink-0" />}
                <span className="flex-1">{option.label}</span>
                {option.value === value && <Icon icon="mingcute:check-line" className="h-4 w-4 flex-shrink-0" />}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
