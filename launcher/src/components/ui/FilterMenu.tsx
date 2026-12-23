import { useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { ThemedDropdown, ThemedDropdownDivider, ThemedDropdownItem } from "../profiles/v3/shared/ThemedDropdown";
import type { DropdownOption } from "./CustomDropdown";

const ICON = { sort: "solar:sort-vertical-linear", filter: "solar:filter-linear" };

/** Knopf neben einem Suchfeld, der seinen Wert als Text zeigt („Zuletzt gespielt ▾“). Öffnet ein Menü. */
export function FilterMenuButton({
  kind,
  value,
  count,
  open,
  buttonRef,
  onClick,
}: {
  kind: "sort" | "filter";
  value: string;
  /** Anzahl gewählter Einträge, wenn mehrere möglich sind. */
  count?: number;
  open: boolean;
  buttonRef?: React.RefObject<HTMLButtonElement>;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const label = `${t(kind === "sort" ? "schnitt.search.sort" : "schnitt.search.filter")}: ${value}`;
  return (
    <button
      ref={buttonRef}
      type="button"
      className="look-input look-filter-btn"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon icon={ICON[kind]} />
      <span>{value}</span>
      {!!count && <span className="schnitt-count">{count}</span>}
      <Icon icon="solar:alt-arrow-down-linear" data-arrow />
    </button>
  );
}

/** Eine Möglichkeit aus mehreren (Sortierung, Filter). Das Menü liegt über der Seite, das Band schneidet es nicht ab. */
export function FilterMenu({
  kind,
  value,
  options,
  onChange,
}: {
  kind: "sort" | "filter";
  value: string;
  options: DropdownOption[];
  onChange?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <FilterMenuButton kind={kind} value={selected?.label ?? ""} open={open} buttonRef={buttonRef} onClick={() => setOpen(!open)} />
      <ThemedDropdown open={open} onClose={() => setOpen(false)} width="w-52" align="left" triggerRef={buttonRef}>
        <div onKeyDown={(event) => onMenuKeys(event, close)} ref={focusSelected}>
          {options.map((option, index) => (
            <div key={option.value}>
              {option.separator && index > 0 && <ThemedDropdownDivider />}
              <ThemedDropdownItem
                icon={option.icon}
                selected={option.value === selected?.value}
                onClick={() => {
                  onChange?.(option.value);
                  close();
                }}
              >
                {option.label}
              </ThemedDropdownItem>
            </div>
          ))}
        </div>
      </ThemedDropdown>
    </>
  );
}

/** Beim Öffnen auf den gewählten Eintrag. Als feste Funktion übergeben, sonst holt jedes Rendern den Fokus zurück. */
function focusSelected(menu: HTMLElement | null) {
  if (!menu || menu.contains(document.activeElement)) return;
  (menu.querySelector<HTMLElement>("[data-active]") ?? menu.querySelector("button"))?.focus({ preventScroll: true });
}

/** Pfeiltasten wandern, Escape und Tab schließen. */
function onMenuKeys(event: React.KeyboardEvent<HTMLElement>, close: () => void) {
  if (event.key === "Escape" || event.key === "Tab") {
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const entries = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
  const next = entries.indexOf(document.activeElement as HTMLElement) + (event.key === "ArrowDown" ? 1 : -1);
  entries[(next + entries.length) % entries.length]?.focus();
}
