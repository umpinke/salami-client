import { Check } from "lucide-react";

export function Haken({ name, an, aendern }: { name: string; an: boolean; aendern: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      className="modhaken"
      aria-checked={an}
      aria-label={name}
      onClick={(e) => {
        e.stopPropagation();
        aendern();
      }}
    >
      {an && <Check aria-hidden />}
    </button>
  );
}
