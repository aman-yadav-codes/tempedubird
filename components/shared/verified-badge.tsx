"use client";

import React from "react";
import { ShieldCheck, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function formatVerificationDate(value?: string | Date | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export interface VerifiedBadgeProps {
  verifiedAt?: string | Date | null;
  label?: string;
  variant?: "solid" | "outline" | "pill" | "inline";
  icon?: "shield" | "check";
  className?: string;
}

export function VerifiedBadge({
  verifiedAt,
  label = "Verified",
  variant = "solid",
  icon = "shield",
  className,
}: VerifiedBadgeProps) {
  const formattedDate = formatVerificationDate(verifiedAt);
  const hoverHeading = formattedDate
    ? `Verified on ${formattedDate}`
    : "Verified by Platform Admin";
  const hoverSub = "Physically verified profile on 143Panda";

  const IconComp = icon === "check" ? CheckCircle2 : ShieldCheck;

  const variantClasses =
    variant === "solid"
      ? "inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2.5 py-0.5 shadow-2xs"
      : variant === "outline"
      ? "inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold px-2 py-0.5"
      : variant === "pill"
      ? "inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-semibold px-2 py-0.5"
      : "inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400";

  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            title={formattedDate ? `${hoverHeading} — ${hoverSub}` : hoverSub}
            className={cn("cursor-help select-none transition-colors", variantClasses, className)}
          >
            <IconComp className={cn(variant === "outline" || variant === "pill" ? "size-3" : "size-3.5")} />
            <span>{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6} className="bg-slate-950 text-white border-slate-800 px-3 py-2">
          <div className="flex items-start gap-2">
            <ShieldCheck className="size-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-left">
              <div className="font-bold text-xs text-white leading-tight">{hoverHeading}</div>
              <div className="text-[11px] text-slate-300 leading-tight">{hoverSub}</div>
            </div>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
