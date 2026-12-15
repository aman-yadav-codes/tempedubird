"use client";

import { Inbox, Send, Layers } from "lucide-react";
import { cn } from "@/lib/utils";

export type SalesDirectionFilter = "received" | "sent" | "all";

interface SalesDirectionTabsProps {
  value: SalesDirectionFilter;
  onChange: (next: SalesDirectionFilter) => void;
  receivedLabel: string;
  sentLabel: string;
  allLabel?: string;
  className?: string;
}

export function SalesDirectionTabs({
  value,
  onChange,
  receivedLabel,
  sentLabel,
  allLabel = "All",
  className,
}: SalesDirectionTabsProps) {
  const options: Array<{
    key: SalesDirectionFilter;
    label: string;
    icon: typeof Inbox;
  }> = [
    { key: "received", label: receivedLabel, icon: Inbox },
    { key: "sent", label: sentLabel, icon: Send },
    { key: "all", label: allLabel, icon: Layers },
  ];

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-1",
        className
      )}
      role="tablist"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
            )}
          >
            <Icon className="size-3.5 shrink-0" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
