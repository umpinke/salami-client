"use client";

import { Icon } from "@iconify/react";

export interface GroupTab {
  /** Unique identifier for the group */
  id: string;
  /** Display name of the group */
  name: string;
  /** Number of items in this group */
  count: number;
  /** Optional icon for the group */
  icon?: string;
}

export interface GroupTabsProps {
  /** Array of group tabs to display */
  groups: GroupTab[];
  /** Currently active group ID */
  activeGroup: string;
  /** Callback when a group is selected */
  onGroupChange: (groupId: string) => void;
  /** Whether to show the "Add Group" button */
  showAddButton?: boolean;
  /** Callback when the "Add Group" button is clicked */
  onAddGroup?: () => void;
  /** Additional CSS classes */
  className?: string;
  /** Custom add button text */
  addButtonText?: string;
  /** Custom add button icon */
  addButtonIcon?: string;
}

export function GroupTabs({
  groups,
  activeGroup,
  onGroupChange,
  showAddButton = true,
  onAddGroup,
  className = "",
  addButtonText = "ADD GROUP",
  addButtonIcon = "solar:add-circle-linear",
}: GroupTabsProps) {
  return (
    <div className={`mb-4 flex items-center gap-2 ${className}`}>
      <div className="schnitt-switch schnitt-switch--wrap">
        {groups.map((group) => (
          <button key={group.id} type="button" onClick={() => onGroupChange(group.id)} aria-pressed={activeGroup === group.id}>
            {group.icon && <Icon icon={group.icon} />}
            {group.name}
          </button>
        ))}
      </div>

      {showAddButton && (
        <button type="button" onClick={onAddGroup} className="look-btn look-btn--ghost h-9 px-3 text-sm">
          <Icon icon={addButtonIcon} className="h-4 w-4" />
          {addButtonText}
        </button>
      )}
    </div>
  );
}
