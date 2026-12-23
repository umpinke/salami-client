import { cn } from "../../lib/utils";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/** Schalter an/aus. Form und Farben: `schnitt-toggle` in `themes/looks/anschnitt/bausteine.css`. */
export function ToggleSwitch({ checked, onChange, label, disabled = false, size = "md", className }: ToggleSwitchProps) {
  return (
    <label className={cn("inline-flex items-center gap-3", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer", className)}>
      <input
        type="checkbox"
        role="switch"
        className="sr-only"
        checked={checked}
        onChange={() => onChange(!checked)}
        disabled={disabled}
      />
      <span className="schnitt-toggle" data-size={size} aria-hidden="true">
        <span className="schnitt-toggle-knob" />
      </span>
      {label && <span className="text-sm text-white">{label}</span>}
    </label>
  );
}
