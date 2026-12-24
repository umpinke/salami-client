import type React from "react";
import { forwardRef } from "react";
import { cn } from "../../../lib/utils";
import { BUTTON_TONE, getSizeClasses, type ComponentSize, type ComponentVariant } from "../design-system";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ComponentVariant;
  size?: ComponentSize;
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
  widthClassName?: string;
  heightClassName?: string;
}

/**
 * Pille mit Text. Farben, Form und Fokus stehen in `themes/looks/anschnitt/bausteine.css` (`look-btn--*`):
 * `3d` = die eine Hauptaktion (Creme), `ghost` = ohne Fläche, Zustände wie `destructive` getönt, alles andere Feldfarbe.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, className, variant = "default", size = "md", icon, iconPosition = "left", widthClassName, heightClassName, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn("look-btn", `look-btn--${BUTTON_TONE[variant]}`, getSizeClasses(size), widthClassName, heightClassName, className)}
      {...props}
    >
      {iconPosition === "left" && icon}
      <span>{children}</span>
      {iconPosition === "right" && icon}
    </button>
  ),
);

Button.displayName = "Button";
