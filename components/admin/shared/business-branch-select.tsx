"use client";

import { useEffect, useState } from "react";
import { GitBranch, MapPin } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getCatalogCountryMeta } from "@/lib/config/country-config";
import type { NormalizedBusinessBranch } from "@/lib/utils/business-branches";
import { getStoredActiveInstitutionId } from "@/lib/auth/active-institution";

export function useBusinessBranches(explicitBusinessId?: number | string | null) {
  const [branches, setBranches] = useState<NormalizedBusinessBranch[]>([]);
  const [loading, setLoading] = useState(false);

  const resolvedBusinessId =
    explicitBusinessId && String(explicitBusinessId) !== "none" && String(explicitBusinessId) !== "all"
      ? String(explicitBusinessId)
      : typeof window !== "undefined"
        ? String(getStoredActiveInstitutionId() || "")
        : "";

  useEffect(() => {
    if (!resolvedBusinessId) return;

    let active = true;
    const url = `/api/public/branches?businessId=${encodeURIComponent(resolvedBusinessId)}`;
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active) {
          setBranches(Array.isArray(json?.branches) ? json.branches : []);
        }
      })
      .catch(() => {
        if (active) setBranches([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resolvedBusinessId]);

  const effectiveBranches = resolvedBusinessId ? branches : [];

  return { branches: effectiveBranches, loading, resolvedBusinessId };
}

interface BusinessBranchSelectProps {
  businessId?: number | string | null;
  value?: string | null;
  onChange: (branchId: string | null, branchName: string | null, branch?: NormalizedBusinessBranch | null) => void;
  label?: string;
  placeholder?: string;
  showWhenSingle?: boolean;
  className?: string;
}

export function BusinessBranchSelect({
  businessId,
  value,
  onChange,
  label = "Branch / Location",
  placeholder = "All Branches (Business Default)",
  showWhenSingle = false,
  className,
}: BusinessBranchSelectProps) {
  const { branches } = useBusinessBranches(businessId);

  if (branches.length === 0) return null;
  if (!showWhenSingle && branches.length <= 1) return null;

  const selectedValue = value ? String(value) : "all";

  return (
    <div className={className || "space-y-1.5"}>
      <Label className="text-xs font-semibold flex items-center gap-1.5">
        <GitBranch className="size-3.5 text-primary" />
        <span>{label}</span>
        <span className="text-[10px] font-medium text-muted-foreground">
          ({branches.length} branches)
        </span>
      </Label>
      <Select
        value={selectedValue}
        onValueChange={(val) => {
          if (val === "all") {
            onChange(null, null, null);
            return;
          }
          const matched = branches.find((b) => String(b.id) === val) || null;
          onChange(matched ? String(matched.id) : val, matched?.name || null, matched);
        }}
      >
        <SelectTrigger className="h-9 text-xs bg-background">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Branches (All Locations)</SelectItem>
          {branches.map((branch) => {
            const cMeta = getCatalogCountryMeta(branch.country_code);
            const locText = [branch.city, branch.state, cMeta.name].filter(Boolean).join(", ");
            return (
              <SelectItem key={branch.id} value={String(branch.id)}>
                <span className="flex items-center gap-1.5">
                  <span>{cMeta.flag}</span>
                  <span className="font-semibold">{branch.name}</span>
                  {locText && (
                    <span className="text-muted-foreground flex items-center gap-0.5 text-[11px]">
                      <MapPin className="size-3 inline" />
                      {locText}
                    </span>
                  )}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
