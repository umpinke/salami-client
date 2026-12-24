import type { LookNavProps } from "../types";

/** Hauptnavigation: Reiter in der Leiste. Der offene ist rot und geht ohne Naht in das Band der Seite über. */
export function AnschnittNav({ items, activeItem, onItemClick }: LookNavProps) {
  const tabs = items.filter((item) => !item.isAction);
  return (
    <nav aria-label="Navigation" className="schnitt-nav" data-count={tabs.length}>
      {tabs.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onItemClick(item.id)}
          aria-current={item.id === activeItem ? "page" : undefined}
          className="schnitt-nav-item"
        >
          {item.label}
          {!!item.count && <span className="schnitt-count">{item.count}</span>}
        </button>
      ))}
    </nav>
  );
}
