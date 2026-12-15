"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Ban,
  ChevronDown,
  ChevronRight,
  Eye,
  FolderTree,
  Layers,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { useAuthStore } from "@/store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import type { AccessLevel } from "@/lib/auth/role-module-access";

type BusinessCategoryOption = {
  id: number;
  name: string;
  slug: string;
  business_type_id: number | null;
  business_type_name: string | null;
};

type BusinessSubcategoryOption = {
  id: number;
  name: string;
  slug: string;
};

type RoleOption = {
  id: number;
  name: string;
  code: string;
  configured_count: number;
  override_count: number;
};

type EmployeeOption = {
  user_id: number;
  full_name: string;
  email: string | null;
  role_id: number;
  role_name: string;
  role_code: string;
  has_custom_access: boolean;
  custom_enabled_count: number;
};

type ModuleNode = {
  id: number;
  module_key: string;
  module_name: string;
  parent_module_id: number | null;
  route: string;
  icon: string;
  display_order: number;
  description: string;
  is_enabled: boolean;
  access_level: AccessLevel;
  business_type_enabled: boolean;
  children_count?: number;
  childrenLoaded?: boolean;
  children: ModuleNode[];
};

interface RoleModuleAccessPanelProps {
  institutionId?: number | null;
  institutionName?: string | null;
  isPlatformMode: boolean;
}

function AccessLevelSegmentedControl({
  value,
  disabled,
  onChange,
  compact = false,
}: {
  value: AccessLevel;
  disabled?: boolean;
  onChange: (next: AccessLevel) => void;
  compact?: boolean;
}) {
  const options: { level: AccessLevel; label: string; icon: React.ReactNode; activeClass: string }[] = [
    {
      level: "none",
      label: "No Access",
      icon: <Ban className="size-3" />,
      activeClass: "bg-rose-600 text-white shadow-xs",
    },
    {
      level: "view",
      label: "View",
      icon: <Eye className="size-3" />,
      activeClass: "bg-amber-600 text-white shadow-xs",
    },
    {
      level: "edit",
      label: "Edit",
      icon: <Pencil className="size-3" />,
      activeClass: "bg-emerald-600 text-white shadow-xs",
    },
  ];

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border bg-muted/50 p-0.5",
        disabled && "pointer-events-none opacity-50",
      )}
      role="group"
    >
      {options.map((opt) => {
        const active = value === opt.level;
        return (
          <button
            key={opt.level}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.level)}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 font-medium transition-colors",
              compact ? "h-6 text-[10px]" : "h-7 text-[11px]",
              active
                ? opt.activeClass
                : "text-muted-foreground hover:bg-background/80 hover:text-foreground",
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function RoleModuleAccessPanel({
  institutionId,
  institutionName,
  isPlatformMode,
}: RoleModuleAccessPanelProps) {
  const { accessToken } = useAuthStore();
  const effectiveInstId = !isPlatformMode && institutionId ? institutionId : null;

  const [targetType, setTargetType] = useState<"role" | "employee">("role");

  // Platform Mode Hierarchy: empty by default so we load strictly step-by-step
  const [businessCategories, setBusinessCategories] = useState<BusinessCategoryOption[]>([]);
  const [businessSubcategories, setBusinessSubcategories] = useState<BusinessSubcategoryOption[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string>("0");

  // Role / Employee
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");

  // Parent modules list (lazy: child sections fetched per module on expand/select!)
  const [selectedModuleId, setSelectedModuleId] = useState<string>("all");
  const [modulesTree, setModulesTree] = useState<ModuleNode[]>([]);
  const [levelMap, setLevelMap] = useState<Record<number, AccessLevel>>({});
  const [loadingSectionsMap, setLoadingSectionsMap] = useState<Record<number, boolean>>({});
  const [businessTypeName, setBusinessTypeName] = useState<string | null>(null);
  const [configSource, setConfigSource] = useState<string>("unconfigured");
  const [hasPlatformDefault, setHasPlatformDefault] = useState(false);
  const [hasCategoryConfig, setHasCategoryConfig] = useState(false);
  const [hasSubcategoryConfig, setHasSubcategoryConfig] = useState(false);
  const [hasInstOverride, setHasInstOverride] = useState(false);
  const [hasEmployeeOverride, setHasEmployeeOverride] = useState(false);

  const [loadingCategories, setLoadingCategories] = useState(false);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [loadingModules, setLoadingModules] = useState(false);
  const [loadingAllSections, setLoadingAllSections] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "edit" | "view" | "none">("all");
  const [expandedParents, setExpandedParents] = useState<Record<number, boolean>>({});
  const pendingParentCascadeRef = useRef<Record<number, AccessLevel>>({});

  useEffect(() => {
    if (!effectiveInstId && targetType === "employee") {
      setTargetType("role");
    }
  }, [effectiveInstId, targetType]);

  // Step 1: Load ONLY Business Categories (Platform Mode) OR Business Roles/Employees (Business Mode)
  const loadInitialStep = useCallback(async () => {
    if (!accessToken) return;
    if (!isPlatformMode && !effectiveInstId) return;

    setLoadingCategories(true);
    try {
      const params = new URLSearchParams();
      if (effectiveInstId) {
        params.set("institutionId", String(effectiveInstId));
      }
      const res = await fetch(`/api/admin/role-module-access?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load role access options");

      if (effectiveInstId) {
        const nextRoles: RoleOption[] = json.roles || [];
        const nextEmployees: EmployeeOption[] = json.employees || [];
        setRoles(nextRoles);
        setEmployees(nextEmployees);
      } else {
        setBusinessCategories(json.businessCategories || []);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load options");
    } finally {
      setLoadingCategories(false);
    }
  }, [accessToken, effectiveInstId, isPlatformMode]);

  useEffect(() => {
    void loadInitialStep();
  }, [loadInitialStep]);

  // Step 2: In Platform Mode, fetch Subcategories + Roles when Category (or Subcategory) is chosen
  const loadCategoryRoles = useCallback(async (catId: string, subcatId: string) => {
    if (!accessToken || effectiveInstId || !catId) return;
    setLoadingRoles(true);
    try {
      const params = new URLSearchParams({
        categoryId: catId,
        subcategoryId: subcatId || "0",
      });
      const res = await fetch(`/api/admin/role-module-access?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load subcategories & roles");

      setBusinessSubcategories(json.businessSubcategories || []);
      setRoles(json.roles || []);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load category options");
    } finally {
      setLoadingRoles(false);
    }
  }, [accessToken, effectiveInstId]);

  // Step 3: Load ONLY parent Modules / Tabs (`parentOnly=1`) when Role / Employee is chosen
  const loadParentModules = useCallback(async () => {
    if (!accessToken) return;
    if (effectiveInstId) {
      if (targetType === "role" && !selectedRoleId) return;
      if (targetType === "employee" && !selectedEmployeeId) return;
    } else {
      if (!selectedCategoryId || !selectedRoleId) return;
    }

    setLoadingModules(true);
    try {
      const params = new URLSearchParams({ parentOnly: "1" });
      if (effectiveInstId) {
        params.set("institutionId", String(effectiveInstId));
      } else {
        params.set("categoryId", selectedCategoryId);
        params.set("subcategoryId", selectedSubcategoryId || "0");
      }

      if (targetType === "employee") {
        params.set("employeeUserId", selectedEmployeeId);
      } else {
        params.set("roleId", selectedRoleId);
      }

      const res = await fetch(`/api/admin/role-module-access?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load modules");

      const parents: ModuleNode[] = (json.modules || []).map((m: ModuleNode) => ({
        ...m,
        children: m.children || [],
        childrenLoaded: false,
      }));
      setModulesTree(parents);
      setBusinessTypeName(json.businessTypeName || null);
      setConfigSource(json.configSource || "unconfigured");
      setHasPlatformDefault(Boolean(json.hasPlatformRoleConfig));
      setHasCategoryConfig(Boolean(json.hasCategoryConfig));
      setHasSubcategoryConfig(Boolean(json.hasSubcategoryConfig));
      setHasInstOverride(Boolean(json.hasInstRoleConfig));
      setHasEmployeeOverride(Boolean(json.hasUserOverrides));

      const map: Record<number, AccessLevel> = {};
      for (const p of parents) {
        map[p.id] = p.access_level || (p.is_enabled ? "edit" : "none");
      }
      pendingParentCascadeRef.current = {};
      setLevelMap(map);
      setExpandedParents({});
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load modules");
    } finally {
      setLoadingModules(false);
    }
  }, [
    accessToken,
    effectiveInstId,
    selectedCategoryId,
    selectedEmployeeId,
    selectedRoleId,
    selectedSubcategoryId,
    targetType,
  ]);

  useEffect(() => {
    void loadParentModules();
  }, [loadParentModules]);

  // Step 4 & 5: Lazily load ONLY the Sections for the clicked/selected Module!
  const loadModuleSections = useCallback(async (parentModId: number) => {
    if (!accessToken || !parentModId) return;
    if (effectiveInstId) {
      if (targetType === "role" && !selectedRoleId) return;
      if (targetType === "employee" && !selectedEmployeeId) return;
    } else if (!selectedCategoryId || !selectedRoleId) {
      return;
    }

    setLoadingSectionsMap((prev) => ({ ...prev, [parentModId]: true }));
    try {
      const params = new URLSearchParams({ moduleId: String(parentModId) });
      if (effectiveInstId) {
        params.set("institutionId", String(effectiveInstId));
      } else {
        params.set("categoryId", selectedCategoryId);
        params.set("subcategoryId", selectedSubcategoryId || "0");
      }
      if (targetType === "employee") {
        params.set("employeeUserId", selectedEmployeeId);
      } else {
        params.set("roleId", selectedRoleId);
      }

      const res = await fetch(`/api/admin/role-module-access?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load module sections");

      const loadedParent: ModuleNode | undefined = (json.modules || [])[0];
      if (!loadedParent) return;
      const children = loadedParent.children || [];
      const gatedByType = Boolean(effectiveInstId);
      const pendingCascade = pendingParentCascadeRef.current[parentModId];
      if (pendingCascade) {
        delete pendingParentCascadeRef.current[parentModId];
      }

      setModulesTree((prev) =>
        prev.map((m) =>
          m.id === parentModId ? { ...m, children, childrenLoaded: true } : m,
        ),
      );
      setLevelMap((prev) => {
        const next = { ...prev };
        for (const child of children) {
          if (pendingCascade) {
            if (pendingCascade === "none" || !gatedByType || child.business_type_enabled) {
              next[child.id] = pendingCascade;
            }
          } else if (!(child.id in next)) {
            next[child.id] = child.access_level || (child.is_enabled ? "edit" : "none");
          }
        }
        return next;
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load sections");
    } finally {
      setLoadingSectionsMap((prev) => ({ ...prev, [parentModId]: false }));
    }
  }, [
    accessToken,
    effectiveInstId,
    selectedCategoryId,
    selectedEmployeeId,
    selectedRoleId,
    selectedSubcategoryId,
    targetType,
  ]);

  // When searching or filtering by permission level, hydrate unloaded sections on demand so all matching tabs appear
  const loadAllSectionsForFilter = useCallback(async () => {
    if (!accessToken || loadingAllSections) return;
    if (!modulesTree.some((m) => !m.childrenLoaded && (m.children_count || 0) > 0)) return;
    if (effectiveInstId) {
      if (targetType === "role" && !selectedRoleId) return;
      if (targetType === "employee" && !selectedEmployeeId) return;
    } else if (!selectedCategoryId || !selectedRoleId) {
      return;
    }

    setLoadingAllSections(true);
    try {
      const params = new URLSearchParams({ includeAll: "1" });
      if (effectiveInstId) {
        params.set("institutionId", String(effectiveInstId));
      } else {
        params.set("categoryId", selectedCategoryId);
        params.set("subcategoryId", selectedSubcategoryId || "0");
      }
      if (targetType === "employee") {
        params.set("employeeUserId", selectedEmployeeId);
      } else {
        params.set("roleId", selectedRoleId);
      }

      const res = await fetch(`/api/admin/role-module-access?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json.modules)) return;

      const fullModules: ModuleNode[] = json.modules;
      const byId = new Map<number, ModuleNode>(fullModules.map((m) => [m.id, m]));
      const gatedByType = Boolean(effectiveInstId);

      setModulesTree((prev) =>
        prev.map((m) => {
          const full = byId.get(m.id);
          if (!full) return m;
          return { ...m, children: full.children || [], childrenLoaded: true };
        }),
      );
      setLevelMap((prev) => {
        const next = { ...prev };
        for (const full of fullModules) {
          const pending = pendingParentCascadeRef.current[full.id];
          for (const child of full.children || []) {
            if (pending) {
              if (pending === "none" || !gatedByType || child.business_type_enabled) {
                next[child.id] = pending;
              }
            } else if (!(child.id in next)) {
              next[child.id] = child.access_level || (child.is_enabled ? "edit" : "none");
            }
          }
          if (pending) {
            delete pendingParentCascadeRef.current[full.id];
          }
        }
        return next;
      });
    } catch {
      // Ignore background search hydration errors
    } finally {
      setLoadingAllSections(false);
    }
  }, [
    accessToken,
    effectiveInstId,
    loadingAllSections,
    modulesTree,
    selectedCategoryId,
    selectedEmployeeId,
    selectedRoleId,
    selectedSubcategoryId,
    targetType,
  ]);

  useEffect(() => {
    if ((search.trim().length > 0 || statusFilter !== "all") && !loadingModules) {
      void loadAllSectionsForFilter();
    }
  }, [search, statusFilter, loadingModules, loadAllSectionsForFilter]);

  const handleCategoryChange = (catId: string) => {
    setSelectedCategoryId(catId);
    setSelectedSubcategoryId("0");
    setSelectedRoleId("");
    setSelectedModuleId("all");
    setModulesTree([]);
    setLevelMap({});
    void loadCategoryRoles(catId, "0");
  };

  const handleSubcategoryChange = (subId: string) => {
    setSelectedSubcategoryId(subId);
    setSelectedModuleId("all");
    setExpandedParents({});
    if (selectedCategoryId) {
      void loadCategoryRoles(selectedCategoryId, subId);
    }
  };

  const handleRoleChange = (roleId: string) => {
    setSelectedRoleId(roleId);
    setSelectedModuleId("all");
    setExpandedParents({});
  };

  const handleModuleSelect = (moduleId: string) => {
    setSelectedModuleId(moduleId);
    if (moduleId !== "all") {
      const id = Number(moduleId);
      setExpandedParents((prev) => ({ ...prev, [id]: true }));
      const mod = modulesTree.find((m) => m.id === id);
      if (mod && !mod.childrenLoaded && (mod.children_count || 0) > 0) {
        void loadModuleSections(id);
      }
    }
  };

  const handleToggleExpandModule = (parent: ModuleNode) => {
    const nextExpanded = !expandedParents[parent.id];
    setExpandedParents((prev) => ({ ...prev, [parent.id]: nextExpanded }));
    if (nextExpanded && !parent.childrenLoaded && !loadingSectionsMap[parent.id] && (parent.children_count || 0) > 0) {
      void loadModuleSections(parent.id);
    }
  };

  const loadedNodes = useMemo(() => {
    const out: ModuleNode[] = [];
    for (const parent of modulesTree) {
      out.push(parent);
      if (parent.children?.length) out.push(...parent.children);
    }
    return out;
  }, [modulesTree]);

  const stats = useMemo(() => {
    const total = loadedNodes.length;
    const edit = loadedNodes.filter((m) => levelMap[m.id] === "edit").length;
    const view = loadedNodes.filter((m) => levelMap[m.id] === "view").length;
    const none = loadedNodes.filter((m) => (levelMap[m.id] ?? "none") === "none").length;
    return { total, edit, view, none };
  }, [levelMap, loadedNodes]);

  const visibleModulesDropdown = useMemo(() => {
    return modulesTree.filter((m) => {
      if (effectiveInstId) {
        return m.business_type_enabled;
      }
      return true;
    });
  }, [effectiveInstId, modulesTree]);

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();

    const matchesNode = (node: ModuleNode) => {
      const level = levelMap[node.id] ?? "none";
      if (statusFilter !== "all" && level !== statusFilter) return false;
      if (!q) return true;
      return (
        node.module_name.toLowerCase().includes(q) ||
        node.module_key.toLowerCase().includes(q) ||
        node.route.toLowerCase().includes(q)
      );
    };

    return modulesTree
      .filter((parent) => selectedModuleId === "all" || String(parent.id) === selectedModuleId)
      .filter((parent) => {
        if (effectiveInstId && !parent.business_type_enabled && !q) {
          return false;
        }
        return true;
      })
      .map((parent) => {
        const baseChildren = (parent.children || []).filter(
          (c) => (!effectiveInstId ? true : c.business_type_enabled || Boolean(q)),
        );
        const matchingChildren = baseChildren.filter(matchesNode);
        const parentMatches = matchesNode(parent);
        if (!parentMatches && matchingChildren.length === 0) return null;
        return {
          ...parent,
          children: q || statusFilter !== "all" ? matchingChildren : baseChildren,
        };
      })
      .filter((item): item is ModuleNode => item !== null);
  }, [effectiveInstId, levelMap, modulesTree, search, selectedModuleId, statusFilter]);

  const setParentAccessLevel = (parent: ModuleNode, nextLevel: AccessLevel) => {
    const fullParent = modulesTree.find((m) => m.id === parent.id) ?? parent;
    const gatedByType = Boolean(effectiveInstId);
    if (nextLevel !== "none" && gatedByType && !fullParent.business_type_enabled) return;

    setLevelMap((prev) => {
      const next = { ...prev, [fullParent.id]: nextLevel };
      for (const child of fullParent.children || []) {
        if (nextLevel !== "none" && gatedByType && !child.business_type_enabled) continue;
        next[child.id] = nextLevel;
      }
      return next;
    });

    if (!fullParent.childrenLoaded && (fullParent.children_count || 0) > 0) {
      pendingParentCascadeRef.current[fullParent.id] = nextLevel;
      if (!loadingSectionsMap[fullParent.id]) {
        void loadModuleSections(fullParent.id);
      }
    } else {
      delete pendingParentCascadeRef.current[fullParent.id];
    }
  };

  const setChildAccessLevel = (parent: ModuleNode, child: ModuleNode, nextLevel: AccessLevel) => {
    const gatedByType = Boolean(effectiveInstId);
    if (nextLevel !== "none" && gatedByType && (!child.business_type_enabled || !parent.business_type_enabled)) {
      return;
    }
    delete pendingParentCascadeRef.current[parent.id];
    setLevelMap((prev) => {
      const next = { ...prev, [child.id]: nextLevel };
      const currentParentLevel = prev[parent.id] ?? "none";
      if (nextLevel !== "none" && currentParentLevel === "none") {
        next[parent.id] = "view";
      }
      return next;
    });
  };

  const handleBulkSetLoadedLevel = (targetLevel: AccessLevel) => {
    const gatedByType = Boolean(effectiveInstId);
    const scopedParents =
      selectedModuleId === "all"
        ? modulesTree
        : modulesTree.filter((p) => String(p.id) === selectedModuleId);

    setLevelMap((prev) => {
      const next = { ...prev };
      for (const parent of scopedParents) {
        const parentAllowed = targetLevel === "none" || !gatedByType || parent.business_type_enabled;
        if (!parentAllowed) continue;

        next[parent.id] = targetLevel;
        for (const child of parent.children || []) {
          if (targetLevel === "none" || !gatedByType || child.business_type_enabled) {
            next[child.id] = targetLevel;
          }
        }

        if (!parent.childrenLoaded && (parent.children_count || 0) > 0) {
          pendingParentCascadeRef.current[parent.id] = targetLevel;
        } else {
          delete pendingParentCascadeRef.current[parent.id];
        }
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!accessToken) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/role-module-access", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...(effectiveInstId
            ? { institutionId: effectiveInstId }
            : {
                categoryId: Number(selectedCategoryId) || 0,
                subcategoryId: Number(selectedSubcategoryId) || 0,
              }),
          ...(targetType === "employee"
            ? { employeeUserId: Number(selectedEmployeeId) }
            : { roleId: Number(selectedRoleId) }),
          accessLevels: levelMap,
          parentCascadeLevels: pendingParentCascadeRef.current,
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save role access");

      toast.success(json.message || "Permissions saved successfully");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("role-module-access-updated"));
      }
      await loadParentModules();
      if (selectedModuleId !== "all") {
        await loadModuleSections(Number(selectedModuleId));
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!accessToken) return;
    setResetting(true);
    try {
      const res = await fetch("/api/admin/role-module-access", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...(effectiveInstId
            ? { institutionId: effectiveInstId }
            : {
                categoryId: Number(selectedCategoryId) || 0,
                subcategoryId: Number(selectedSubcategoryId) || 0,
              }),
          ...(targetType === "employee"
            ? { employeeUserId: Number(selectedEmployeeId) }
            : { roleId: Number(selectedRoleId) }),
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to reset access");

      toast.success(json.message || "Reset completed");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("role-module-access-updated"));
      }
      setResetDialogOpen(false);
      await loadParentModules();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setResetting(false);
    }
  };

  const selectedRole = roles.find((r) => String(r.id) === selectedRoleId);
  const selectedEmployee = employees.find((e) => String(e.user_id) === selectedEmployeeId);
  const selectedCategoryObj = businessCategories.find((c) => String(c.id) === selectedCategoryId);
  const selectedSubcategoryObj = businessSubcategories.find((s) => String(s.id) === selectedSubcategoryId);

  const isTargetSelected = effectiveInstId
    ? targetType === "employee"
      ? Boolean(selectedEmployeeId)
      : Boolean(selectedRoleId)
    : Boolean(selectedCategoryId && selectedRoleId);

  const canReset =
    isTargetSelected &&
    (targetType === "employee"
      ? hasEmployeeOverride
      : effectiveInstId
        ? hasInstOverride
        : selectedCategoryId !== "0" && selectedSubcategoryId !== "0"
          ? hasSubcategoryConfig
          : selectedCategoryId !== "0"
            ? hasCategoryConfig
            : hasPlatformDefault);

  if (!isPlatformMode && !effectiveInstId && !loadingCategories) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <Users className="mb-3 size-10 text-muted-foreground/50" />
          <h3 className="text-base font-semibold">No Active Business Selected</h3>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Switch into an active business profile to customize role and per-employee module access.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="border-primary/20 bg-gradient-to-br from-background to-muted/30">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <SlidersHorizontal className="size-5" />
              </div>
              <div>
                <CardTitle className="text-lg">
                  {isPlatformMode
                    ? "Role Access & Permission Management"
                    : `Business Role & Employee Access${institutionName ? ` — ${institutionName}` : ""}`}
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  {isPlatformMode
                    ? "Select step-by-step: Business Category → Subcategory → Role → Module / Tab → Section → Permission (No Access / View / Edit)."
                    : `Select a ${targetType === "role" ? "Role" : "Employee"}, then pick a Module / Tab to configure section permissions.`}
                </CardDescription>
              </div>
            </div>

            {effectiveInstId && (
              <div className="inline-flex rounded-lg border bg-muted/50 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={targetType === "role" ? "default" : "ghost"}
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => {
                    setTargetType("role");
                    setSelectedModuleId("all");
                    setModulesTree([]);
                  }}
                >
                  <UserCog className="size-3.5" />
                  By Role
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={targetType === "employee" ? "default" : "ghost"}
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => {
                    setTargetType("employee");
                    setSelectedModuleId("all");
                    setModulesTree([]);
                  }}
                >
                  <UserCheck className="size-3.5" />
                  By Employee
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isPlatformMode ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Step 1: Business Category */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] text-primary">1</span>
                  Business Category
                </span>
                <Select value={selectedCategoryId} onValueChange={handleCategoryChange} disabled={loadingCategories}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder={loadingCategories ? "Loading categories..." : "Select Business Category"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0" className="text-xs font-medium">
                      All Categories (Global Default)
                    </SelectItem>
                    {businessCategories.map((cat) => (
                      <SelectItem key={cat.id} value={String(cat.id)} className="text-xs">
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Step 2: Business Subcategory */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] text-primary">2</span>
                  Business Subcategory
                </span>
                <Select
                  value={selectedSubcategoryId}
                  onValueChange={handleSubcategoryChange}
                  disabled={!selectedCategoryId || selectedCategoryId === "0" || loadingRoles}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue
                      placeholder={
                        !selectedCategoryId || selectedCategoryId === "0"
                          ? "All Subcategories"
                          : loadingRoles
                            ? "Loading subcategories..."
                            : "Select Subcategory"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0" className="text-xs font-medium">
                      {selectedCategoryId && selectedCategoryId !== "0"
                        ? `All ${selectedCategoryObj?.name ?? "Category"} Subcategories`
                        : "All Subcategories"}
                    </SelectItem>
                    {businessSubcategories.map((sub) => (
                      <SelectItem key={sub.id} value={String(sub.id)} className="text-xs">
                        {sub.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Step 3: Role */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] text-primary">3</span>
                  Role
                </span>
                <Select value={selectedRoleId} onValueChange={handleRoleChange} disabled={!selectedCategoryId || loadingRoles || roles.length === 0}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue
                      placeholder={
                        !selectedCategoryId
                          ? "Select category first"
                          : loadingRoles
                            ? "Loading roles..."
                            : "Select Role"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((role) => (
                      <SelectItem key={role.id} value={String(role.id)} className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{role.name}</span>
                          {role.configured_count > 0 && (
                            <Badge variant="outline" className="h-4 px-1 text-[10px]">
                              {role.configured_count} active
                            </Badge>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Step 4: Module / Tab */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] text-primary">4</span>
                  Module / Tab
                </span>
                <Select value={selectedModuleId} onValueChange={handleModuleSelect} disabled={!isTargetSelected || loadingModules}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue
                      placeholder={
                        !isTargetSelected
                          ? "Select role first"
                          : loadingModules
                            ? "Loading modules..."
                            : `All Modules (${visibleModulesDropdown.length})`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-medium">
                      All Modules ({visibleModulesDropdown.length})
                    </SelectItem>
                    {visibleModulesDropdown.map((mod) => (
                      <SelectItem key={mod.id} value={String(mod.id)} className="text-xs">
                        {mod.module_name} {(mod.children_count || 0) > 0 ? `(${mod.children_count} sections)` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {targetType === "role" ? "Select Role" : "Select Employee"}
                </span>
                {targetType === "role" ? (
                  <Select value={selectedRoleId} onValueChange={handleRoleChange} disabled={loadingCategories || roles.length === 0}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={loadingCategories ? "Loading roles..." : "Select a role"} />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role) => (
                        <SelectItem key={role.id} value={String(role.id)} className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{role.name}</span>
                            {role.override_count > 0 && (
                              <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                                Custom ({role.override_count})
                              </Badge>
                            )}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Select
                    value={selectedEmployeeId}
                    onValueChange={(val) => {
                      setSelectedEmployeeId(val);
                      setSelectedModuleId("all");
                      setExpandedParents({});
                    }}
                    disabled={loadingCategories || employees.length === 0}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue
                        placeholder={
                          loadingCategories
                            ? "Loading employees..."
                            : employees.length === 0
                              ? "No active employees found"
                              : "Select an employee"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((emp) => (
                        <SelectItem key={emp.user_id} value={String(emp.user_id)} className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{emp.full_name}</span>
                            <Badge variant="outline" className="h-4 px-1 text-[10px]">
                              {emp.role_name}
                            </Badge>
                            {emp.has_custom_access && (
                              <Badge variant="secondary" className="h-4 px-1 text-[10px] text-primary">
                                Custom ({emp.custom_enabled_count})
                              </Badge>
                            )}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Module / Tab
                </span>
                <Select value={selectedModuleId} onValueChange={handleModuleSelect} disabled={!isTargetSelected || loadingModules}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue
                      placeholder={
                        !isTargetSelected
                          ? `Select ${targetType} first`
                          : loadingModules
                            ? "Loading modules..."
                            : `All Modules (${visibleModulesDropdown.length})`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-medium">
                      All Modules ({visibleModulesDropdown.length})
                    </SelectItem>
                    {visibleModulesDropdown.map((mod) => (
                      <SelectItem key={mod.id} value={String(mod.id)} className="text-xs">
                        {mod.module_name} {(mod.children_count || 0) > 0 ? `(${mod.children_count} sections)` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {isTargetSelected && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/70 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <FolderTree className="size-3.5 text-primary" />
                  {isPlatformMode ? (
                    <>
                      <Badge variant="outline" className="text-[11px]">
                        {selectedCategoryObj?.name ?? "All Categories"}
                      </Badge>
                      <span className="text-muted-foreground">→</span>
                      <Badge variant="outline" className="text-[11px]">
                        {selectedSubcategoryObj?.name ?? (selectedCategoryId === "0" ? "All Subcategories" : "Category Default")}
                      </Badge>
                      <span className="text-muted-foreground">→</span>
                      <Badge variant="secondary" className="text-[11px]">
                        {selectedRole?.name}
                      </Badge>
                    </>
                  ) : (
                    <>
                      {targetType === "employee" && selectedEmployee && (
                        <Badge variant="outline" className="gap-1 text-xs">
                          <UserCheck className="size-3" />
                          {selectedEmployee.full_name} ({selectedEmployee.role_name})
                        </Badge>
                      )}
                      <Badge variant="secondary" className="gap-1 text-xs">
                        <ShieldCheck className="size-3" />
                        {configSource === "employee_override"
                          ? "Employee Custom Access"
                          : configSource === "institution_role_override"
                            ? "Business Role Override"
                            : configSource === "platform_subcategory"
                              ? "Platform Subcategory Rule"
                              : configSource === "platform_category"
                                ? "Platform Category Rule"
                                : configSource === "platform_default"
                                  ? "Platform Role Default"
                                  : "Inheriting Business Type Access"}
                      </Badge>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge variant="outline" className="gap-1 bg-background">
                    <Layers className="size-3 text-muted-foreground" />
                    {stats.total} Loaded
                  </Badge>
                  <Badge variant="outline" className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    <Pencil className="size-3" />
                    {stats.edit} Edit
                  </Badge>
                  <Badge variant="outline" className="gap-1 border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                    <Eye className="size-3" />
                    {stats.view} View
                  </Badge>
                  <Badge variant="outline" className="gap-1 border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300">
                    <Ban className="size-3" />
                    {stats.none} No Access
                  </Badge>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                    <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter loaded modules or sections..."
                      className="h-8.5 pl-8 text-xs"
                    />
                  </div>

                  <Select
                    value={statusFilter}
                    onValueChange={(val: "all" | "edit" | "view" | "none") => setStatusFilter(val)}
                  >
                    <SelectTrigger className="h-8.5 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Levels</SelectItem>
                      <SelectItem value="edit">Edit Access</SelectItem>
                      <SelectItem value="view">View Only</SelectItem>
                      <SelectItem value="none">No Access</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" variant="outline" size="sm" className="h-8.5 text-xs text-emerald-700 dark:text-emerald-300" onClick={() => handleBulkSetLoadedLevel("edit")} disabled={loadingModules}>
                    All Edit
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-8.5 text-xs text-amber-700 dark:text-amber-300" onClick={() => handleBulkSetLoadedLevel("view")} disabled={loadingModules}>
                    All View
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-8.5 text-xs text-rose-700 dark:text-rose-300" onClick={() => handleBulkSetLoadedLevel("none")} disabled={loadingModules}>
                    All No Access
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8.5 gap-1 text-xs"
                    onClick={() => setResetDialogOpen(true)}
                    disabled={loadingModules || saving || !canReset}
                  >
                    <RotateCcw className="size-3.5" />
                    Reset
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8.5 gap-1.5 text-xs font-semibold"
                    onClick={handleSave}
                    disabled={loadingModules || loadingAllSections || Object.values(loadingSectionsMap).some(Boolean) || saving || !isTargetSelected}
                  >
                    {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                    {saving ? "Saving..." : "Save Permissions"}
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Progressive Empty / Loading / Modules List */}
      {!isTargetSelected ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center text-xs text-muted-foreground">
            <FolderTree className="mb-2.5 size-8 text-primary/40" />
            <p className="font-medium text-foreground">
              {isPlatformMode && !selectedCategoryId
                ? "Step 1: Select a Business Category above"
                : isPlatformMode && !selectedRoleId
                  ? "Step 3: Select a Role above to view its Modules / Tabs"
                  : `Select a ${targetType === "role" ? "Role" : "Employee"} above to view Modules / Tabs`}
            </p>
            <p className="mt-1 max-w-md">
              Modules and sections load dynamically on demand so you only configure what you need.
            </p>
          </CardContent>
        </Card>
      ) : loadingModules ? (
        <div className="flex flex-col items-center justify-center rounded-lg border bg-card py-14 text-muted-foreground">
          <Loader2 className="mb-2 size-6 animate-spin text-primary" />
          <span className="text-xs">Loading available Modules / Tabs...</span>
        </div>
      ) : filteredTree.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-muted-foreground">
            No modules match your current selection or filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filteredTree.map((parent) => {
            const sectionCount = parent.childrenLoaded ? parent.children.length : (parent.children_count ?? 0);
            const hasChildren = sectionCount > 0;
            const isExpanded =
              Boolean(expandedParents[parent.id]) ||
              selectedModuleId !== "all" ||
              ((search.trim().length > 0 || statusFilter !== "all") && parent.children.length > 0);
            const isSectionsLoading = Boolean(loadingSectionsMap[parent.id]);
            const parentLevel = levelMap[parent.id] ?? "none";
            const parentLocked = Boolean(effectiveInstId && !parent.business_type_enabled);
            const showBizOffHint = Boolean(!effectiveInstId && selectedCategoryId && selectedCategoryId !== "0" && !parent.business_type_enabled);

            return (
              <div
                key={parent.id}
                className={cn(
                  "rounded-lg border bg-card transition-colors",
                  parentLocked && "bg-muted/30 opacity-65",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => handleToggleExpandModule(parent)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={isExpanded ? "Collapse sections" : "Load & expand sections"}
                      >
                        {isSectionsLoading ? (
                          <Loader2 className="size-4 animate-spin text-primary" />
                        ) : isExpanded ? (
                          <ChevronDown className="size-4" />
                        ) : (
                          <ChevronRight className="size-4" />
                        )}
                      </button>
                    ) : (
                      <span className="w-6" />
                    )}

                    <div
                      className={cn("min-w-0 flex-1", hasChildren && "cursor-pointer")}
                      onClick={() => hasChildren && handleToggleExpandModule(parent)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{parent.module_name}</span>
                        <Badge variant="outline" className="h-5 px-1.5 font-mono text-[10px]">
                          {parent.module_key}
                        </Badge>
                        {hasChildren && (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                            {sectionCount} sections {parent.childrenLoaded ? "" : "(click to load)"}
                          </Badge>
                        )}
                        {parentLocked && (
                          <Badge variant="outline" className="h-5 gap-1 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-300">
                            <Lock className="size-2.5" />
                            Disabled in {businessTypeName || "Business Type"}
                          </Badge>
                        )}
                        {showBizOffHint && (
                          <Badge variant="outline" className="h-5 gap-1 border-muted-foreground/30 bg-muted/50 px-1.5 text-[10px] text-muted-foreground">
                            Off in Business Type
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {parent.route} {parent.description ? `• ${parent.description}` : ""}
                      </p>
                    </div>
                  </div>

                  <AccessLevelSegmentedControl
                    value={parentLevel}
                    disabled={parentLocked}
                    onChange={(next) => setParentAccessLevel(parent, next)}
                  />
                </div>

                {hasChildren && isExpanded && (
                  <div className="border-t bg-muted/20 p-3">
                    {isSectionsLoading && !parent.childrenLoaded ? (
                      <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                        <Loader2 className="size-4 animate-spin text-primary" />
                        Loading sections for {parent.module_name}...
                      </div>
                    ) : (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {parent.children.map((child) => {
                          const childLevel = levelMap[child.id] ?? "none";
                          const childLocked = Boolean(
                            effectiveInstId && (!child.business_type_enabled || !parent.business_type_enabled),
                          );
                          return (
                            <div
                              key={child.id}
                              className={cn(
                                "flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2.5",
                                childLocked && "bg-muted/40 opacity-60",
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-medium">{child.module_name}</span>
                                  {childLocked && <Lock className="size-3 shrink-0 text-amber-600" />}
                                </div>
                                <p className="truncate font-mono text-[10px] text-muted-foreground">{child.route}</p>
                              </div>

                              <AccessLevelSegmentedControl
                                compact
                                value={childLevel}
                                disabled={childLocked}
                                onChange={(next) => setChildAccessLevel(parent, child, next)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1 text-xs text-muted-foreground">
        <RefreshCw className="size-3" />
        <span>
          Precedence: Employee Override → Business Role Override → Subcategory Rule → Category Rule → Global Role Rule
        </span>
      </div>

      {/* Reset Confirmation */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Permission Configuration?</AlertDialogTitle>
            <AlertDialogDescription>
              {targetType === "employee" && selectedEmployee
                ? `Remove custom permissions for ${selectedEmployee.full_name} so they inherit their role (${selectedEmployee.role_name}) permissions automatically.`
                : effectiveInstId && selectedRole
                  ? `Remove business overrides for ${selectedRole.name} and revert to Platform Admin permissions.`
                  : `Clear saved permissions for ${selectedRole?.name ?? "this role"} in ${selectedSubcategoryObj?.name ?? selectedCategoryObj?.name ?? "Global Default"} so it reverts to inherited defaults.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleReset} disabled={resetting}>
              {resetting ? "Resetting..." : "Confirm Reset"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
