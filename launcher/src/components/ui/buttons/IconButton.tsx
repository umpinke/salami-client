import type React from "react";
import { forwardRef } from "react";
import { cn } from "../../../lib/utils";
import { BUTTON_TONE, type ComponentSize, type ComponentVariant } from "../design-system";

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ComponentVariant;
  size?: ComponentSize;
  icon: React.ReactNode;
}

const SIZES: Record<ComponentSize, string> = {
  xs: "h-8 w-8",
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-11 w-11",
  xl: "h-[52px] w-[52px]",
};

/** Runder Knopf nur mit Symbol. Aussehen wie `Button` über `look-btn--*`; `aria-label` nicht vergessen. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, variant = "default", size = "md", icon, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn("look-btn look-btn--icon", `look-btn--${BUTTON_TONE[variant]}`, SIZES[size], className)}
      {...props}
    >
      <span className="flex h-[18px] w-[18px] items-center justify-center" aria-hidden="true">
        {icon}
      </span>
    </button>
  ),
);

IconButton.displayName = "IconButton";
