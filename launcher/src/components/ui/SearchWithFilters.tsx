"use client";

import { Icon } from "@iconify/react";
import { useRef } from "react";
import { StableIcon } from "./IconWrapper";
import { FilterMenu } from "./FilterMenu";
import type { DropdownOption } from "./CustomDropdown";

export interface SearchWithFiltersProps {
  /** Placeholder text for the search input */
  placeholder?: string;
  /** Current search value */
  searchValue?: string;
  /** Callback when search value changes */
  onSearchChange?: (value: string) => void;
  /** Callback when Enter is pressed in search input */
  onSearchEnter?: (value: string) => void;
  /** Sort options for the sort dropdown */
  sortOptions?: DropdownOption[];
  /** Current sort value */
  sortValue?: string;
  /** Callback when sort value changes */
  onSortChange?: (value: string) => void;
  /** Filter options for the filter dropdown */
  filterOptions?: DropdownOption[];
  /** Current filter value */
  filterValue?: string;
  /** Callback when filter value changes */
  onFilterChange?: (value: string) => void;
  /** Additional CSS classes */
  className?: string;
  /** Optional icon for the search input */
  searchIcon?: string;
  /** Whether to show the sort dropdown */
  showSort?: boolean;
  /** Whether to show the filter dropdown */
  showFilter?: boolean;
  /** Eigene Filterauswahl neben dem Suchfeld statt der eingebauten. */
  filterSlot?: React.ReactNode;
  compact?: boolean;
}

/** Suchfeld; Sortierung und Filter stehen beschriftet daneben, nicht als Symbole im Feld. */
export function SearchWithFilters({
  placeholder = "Search...",
  searchValue = "",
  onSearchChange,
  onSearchEnter,
  sortOptions = [],
  sortValue = "",
  onSortChange,
  filterOptions = [],
  filterValue = "",
  onFilterChange,
  className = "",
  searchIcon = "solar:magnifer-linear",
  showSort = true,
  showFilter = true,
  filterSlot,
  compact = false,
}: SearchWithFiltersProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSearchChange?.(e.target.value);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onSearchEnter) {
      onSearchEnter(searchValue);
    }
  };

  const handleClearSearch = () => {
    onSearchChange?.("");
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const showSortSection = showSort && sortOptions.length > 0;
  const showFilterSection = showFilter && filterOptions.length > 0;
  const hasSearchValue = Boolean(searchValue);

  return (
    <div className={`look-search flex items-center gap-2.5 ${className}`}>
      <div
        className={`look-input flex items-center gap-2 ${compact ? "h-10 px-3 w-full" : "h-11 pl-4 pr-2 flex-1 max-w-md"}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <StableIcon icon={searchIcon} className="w-[18px] h-[18px] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder={placeholder}
            value={searchValue}
            onChange={handleSearchChange}
            onKeyDown={handleSearchKeyDown}
            className="bg-transparent text-[15px] flex-1 min-w-0 outline-none"
          />
          {hasSearchValue && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="text-white/60 hover:text-white transition-colors duration-200 shrink-0"
            >
              <Icon icon="lucide:x" className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showSortSection && <FilterMenu kind="sort" value={sortValue} options={sortOptions} onChange={onSortChange} />}
      {filterSlot ?? (showFilterSection && <FilterMenu kind="filter" value={filterValue} options={filterOptions} onChange={onFilterChange} />)}
    </div>
  );
}
