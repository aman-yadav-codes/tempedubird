"use client";

import { useState } from "react";
import { ListFilter, PenLine } from "lucide-react";

import { AsyncSearchPopover } from "@/components/shared/async-search-popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type SearchOrManualFieldProps<T> = {
  label: string;
  selectedValue: string;
  displayText: string;
  placeholder: string;
  searchPlaceholder: string;
  manualPlaceholder: string;
  emptyText: string;
  customValueLabel: (value: string) => string;
  fetcher: (
    search: string,
    page: number
  ) => Promise<{
    data: T[];
    hasMore: boolean;
  }>;
  getValue: (item: T) => string;
  getLabel: (item: T) => string;
  onSelectItem: (item: T) => void;
  onManualChange: (value: string) => void;
  isInitiallyManual?: boolean;
};

/**
 * Shared field that lets users either pick from a searchable Platform Admin list
 * (with inline custom-value support) or toggle directly into a manual text input.
 */
export function SearchOrManualField<T>({
  label,
  selectedValue,
  displayText,
  placeholder,
  searchPlaceholder,
  manualPlaceholder,
  emptyText,
  customValueLabel,
  fetcher,
  getValue,
  getLabel,
  onSelectItem,
  onManualChange,
  isInitiallyManual = false,
}: SearchOrManualFieldProps<T>) {
  const [manualMode, setManualMode] = useState(isInitiallyManual);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label>{label}</Label>
        <button
          type="button"
          onClick={() => setManualMode((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
        >
          {manualMode ? (
            <>
              <ListFilter className="size-3" />
              Select from list
            </>
          ) : (
            <>
              <PenLine className="size-3" />
              Type manually
            </>
          )}
        </button>
      </div>

      {manualMode ? (
        <Input
          value={displayText}
          onChange={(event) => onManualChange(event.target.value)}
          placeholder={manualPlaceholder}
        />
      ) : (
        <AsyncSearchPopover<T>
          value={selectedValue}
          onChange={(val) => onManualChange(val)}
          allowCustomValue
          customValueLabel={customValueLabel}
          onCreateCustomValue={onManualChange}
          placeholder={placeholder}
          searchPlaceholder={searchPlaceholder}
          emptyText={emptyText}
          selectedLabel={displayText}
          fetcher={fetcher}
          getValue={getValue}
          getLabel={getLabel}
          onSelectItem={onSelectItem}
        />
      )}
    </div>
  );
}
