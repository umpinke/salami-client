"use client";

import type React from "react";
import { forwardRef } from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";
import { getSizeClasses, type ComponentSize } from "./design-system";

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  icon?: React.ReactNode;
  clearable?: boolean;
  onClear?: () => void;
  error?: string;
  size?: ComponentSize;
}

// Neue SearchWithFilters-Style Input Komponente
export interface SearchStyleInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  placeholder?: string;
  icon?: string;
  error?: string;
}

export const SearchStyleInput = forwardRef<HTMLInputElement, SearchStyleInputProps>(
  ({ className, placeholder = "Enter name for new profile", icon, error, ...props }, ref) => {

    return (
      <div className="w-full">
        <div className="look-input flex h-11 items-center gap-2 px-4">
          {icon && (
            <Icon icon={icon} className="w-4 h-4 text-white/50 flex-shrink-0" />
          )}
          <input
            ref={ref}
            type="text"
            placeholder={placeholder}
            className={cn(
              "bg-transparent text-[15px] flex-1 min-w-0 outline-none",
              className
            )}
            spellCheck={false}
            autoComplete="off"
            {...props}
          />
        </div>
        {error && (
          <p className="mt-1 text-sm text-red-400 font-smallcaps">
            {error}
          </p>
        )}
      </div>
    );
  }
);

SearchStyleInput.displayName = "SearchStyleInput";

// SearchStyleTextArea - für mehrzeilige Eingaben im SearchStyle Design
export interface SearchStyleTextAreaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> {
  placeholder?: string;
  icon?: string;
  error?: string;
  minHeight?: string;
}

export const SearchStyleTextArea = forwardRef<HTMLTextAreaElement, SearchStyleTextAreaProps>(
  ({ className, placeholder = "Enter text...", icon, error, minHeight = "100px", ...props }, ref) => {
    return (
      <div className="w-full">
        <div className="look-input flex items-start gap-2 px-4 py-3">
          {icon && (
            <Icon icon={icon} className="w-4 h-4 text-white/50 flex-shrink-0 mt-1" />
          )}
          <textarea
            ref={ref}
            placeholder={placeholder}
            className={cn(
              "bg-transparent text-sm flex-1 outline-none resize-none",
              className
            )}
            style={{ minHeight }}
            spellCheck={false}
            autoComplete="off"
            {...props}
          />
        </div>
        {error && (
          <p className="mt-1 text-sm text-red-400 font-smallcaps">
            {error}
          </p>
        )}
      </div>
    );
  }
);

SearchStyleTextArea.displayName = "SearchStyleTextArea";

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, icon, clearable = false, onClear, error, size = "md", ...props }, ref) => {
    const showClear = clearable && typeof props.value === "string" && props.value.length > 0;

    const handleClear = () => {
      if (onClear) onClear();
      else props.onChange?.({ target: { value: "" } } as React.ChangeEvent<HTMLInputElement>);
    };

    return (
      <div className="w-full">
        <div className={cn("look-input flex items-center gap-2", getSizeClasses(size, "input"), className)} data-error={!!error || undefined}>
          {icon && <span className="flex flex-shrink-0 items-center">{icon}</span>}
          <input
            ref={ref}
            className="h-full min-w-0 flex-1 border-none bg-transparent outline-none"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={!!error || undefined}
            {...props}
          />
          {showClear && (
            <button type="button" onClick={handleClear} className="flex-shrink-0" aria-label="Clear input" tabIndex={-1}>
              <Icon icon="lucide:x" className="h-4 w-4" />
            </button>
          )}
        </div>
        {error && <p className="mt-1 text-sm text-red-400">{error}</p>}
      </div>
    );
  },
);

Input.displayName = "Input";
