import { forwardRef } from "react";
import { Icon } from "@iconify/react";
import { cn } from "../../lib/utils";
import type { ComponentSize } from "./design-system";

interface CheckboxProps {
  checked: boolean;
  onChange: (event: { target: { checked: boolean }; currentTarget: { checked: boolean } }) => void;
  disabled?: boolean;
  indeterminate?: boolean;
  size?: ComponentSize;
  label?: string;
  description?: string;
  descriptionClassName?: string;
  error?: string;
  className?: string;
  required?: boolean;
  id?: string;
  customSize?: string;
  variant?: string;
  onClick?: (e: any) => any;
  title?: string;
}

/** Kästchen mit Beschriftung. Aussehen: `schnitt-check` in `themes/looks/anschnitt/bausteine.css`. */
export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ checked, onChange, disabled = false, indeterminate = false, label, description, descriptionClassName, error, className, required = false, id, onClick, title }, ref) => {
    const toggle = () => onChange({ target: { checked: !checked }, currentTarget: { checked: !checked } });

    return (
      <div className={cn("flex flex-col gap-1", className)}>
        <div className="flex items-center gap-3">
          <button
            ref={ref}
            type="button"
            role="checkbox"
            aria-checked={indeterminate ? "mixed" : checked}
            aria-label={label ?? title}
            aria-required={required || undefined}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `checkbox-error-${id || ""}` : undefined}
            title={title}
            disabled={disabled}
            onClick={onClick ?? toggle}
            className="schnitt-check"
          >
            {(checked || indeterminate) && <Icon icon={indeterminate ? "mdi:minus" : "mingcute:check-line"} aria-hidden="true" />}
          </button>

          {(label || description) && (
            <div className="flex flex-col gap-0.5">
              {label && (
                <label className={cn("select-none text-sm text-white", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer")} onClick={disabled ? undefined : toggle}>
                  {label}
                  {required && <span className="ml-1 text-red-400">*</span>}
                </label>
              )}
              {description && <span className={cn("text-[13px] text-white/70", descriptionClassName)}>{description}</span>}
            </div>
          )}
        </div>

        {error && (
          <div id={`checkbox-error-${id || ""}`} className="ml-8 text-sm text-red-400" role="alert" aria-live="assertive">
            {error}
          </div>
        )}
      </div>
    );
  },
);

Checkbox.displayName = "Checkbox";
