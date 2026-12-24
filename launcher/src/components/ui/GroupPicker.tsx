"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

import { SearchStyleInput } from "./Input";
import { Tooltip } from "./Tooltip";

interface GroupPickerProps {
  value: string;
  onChange: (next: string) => void;
  options: string[];
  noneLabel?: string;
  newLabel?: string;
}

export function GroupPicker({
  value,
  onChange,
  options,
  noneLabel,
  newLabel,
}: GroupPickerProps) {
  const { t } = useTranslation();
  const [isTyping, setIsTyping] = useState(false);
  const showInput = isTyping || (value !== "" && !options.includes(value));

  if (showInput) {
    return (
      <div className="flex items-center gap-2">
        <SearchStyleInput
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("placeholders.group_name")}
          className="text-sm w-full"
          autoFocus
        />
        <Tooltip content={t("common.cancel")} wrapperClassName="shrink-0">
          <button
            type="button"
            onClick={() => {
              onChange("");
              setIsTyping(false);
            }}
            className="schnitt-icon-btn"
            aria-label={t("common.cancel")}
          >
            <Icon icon="lucide:x" />
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => onChange("")}
        className="schnitt-dlg-chip"
        aria-pressed={value === ""}
      >
        {noneLabel ?? t("profiles.import.group_none")}
      </button>

      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className="schnitt-dlg-chip"
          aria-pressed={value === option}
        >
          {option}
        </button>
      ))}

      <button
        type="button"
        onClick={() => {
          onChange("");
          setIsTyping(true);
        }}
        className="schnitt-dlg-chip schnitt-dlg-chip--new"
      >
        <Icon icon="lucide:plus" />
        {newLabel ?? t("profiles.import.group_new")}
      </button>
    </div>
  );
}
