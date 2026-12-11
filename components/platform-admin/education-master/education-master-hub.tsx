"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  ArrowDownUp,
  BookOpen,
  BookText,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  GitMerge,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Library,
  Loader2,
  MoreHorizontal,
  Network,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  School,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  XCircle,
} from "lucide-react";

import { useAdminGuard } from "@/hooks/use-admin-guard";
import { useAuthStore } from "@/store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EDUCATION_MASTER_SECTIONS,
  type FormFieldConfig,
  type SectionConfig,
} from "./section-config";

type OverviewResponse = {
  summary: Record<string, number>;
  recentUpdates: Array<{ entity: string; id: number; name: string; updated_at: string }>;
};

type OptionsMap = Record<string, Array<Record<string, any>>>;

function formatOptionLabel(item: Record<string, any>): string {
  const base = item.name || item.title || `#${item.id}`;
  const extras = [item.code, item.parent_group, item.level_group, item.isbn, item.state].filter(Boolean);
  return extras.length > 0 ? `${base} (${extras[0]})` : base;
}

function getGroupLabel(group: string): string {
  switch (group) {
    case "systems_boards":
      return "Systems, Boards & Institutions";
    case "academic":
      return "Academic Structure";
    case "coaching":
      return "Coaching, Exams & Other";
    case "books_relations":
      return "Books & Academic Mappings";
    default:
      return "Overview";
  }
}

export function EducationMasterHub() {
  const { isReady } = useAdminGuard();
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const searchParams = useSearchParams();

  const sectionFromUrl = searchParams.get("section") || "overview";
  const [activeSectionId, setActiveSectionId] = useState<string>(sectionFromUrl);

  useEffect(() => {
    if (sectionFromUrl && sectionFromUrl !== activeSectionId) {
      setActiveSectionId(sectionFromUrl);
    }
  }, [sectionFromUrl, activeSectionId]);

  const activeSection: SectionConfig | null = useMemo(
    () => EDUCATION_MASTER_SECTIONS.find((s) => s.id === activeSectionId) || null,
    [activeSectionId]
  );

  // Shared auth header
  const authHeaders = useMemo(
    () => (accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    [accessToken]
  );

  // Overview + Dropdown Options state
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [options, setOptions] = useState<OptionsMap>({});

  // Section table state
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loadingRows, setLoadingRows] = useState(false);

  // Filters & sorting
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [filter1, setFilter1] = useState("all");
  const [filter2, setFilter2] = useState("all");
  const [sortBy, setSortBy] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // Create/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<any | null>(null);
  const [formValues, setFormValues] = useState<Record<string, any>>({});
  const [savingForm, setSavingForm] = useState(false);

  // Detail Drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRow, setDetailRow] = useState<any | null>(null);
  const [detailData, setDetailData] = useState<{ record: any; associations: Record<string, any[]> } | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Merge Duplicate Boards Dialog
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergingBoards, setMergingBoards] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const selectSection = (id: string) => {
    setActiveSectionId(id);
    setPage(1);
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("all");
    setFilter1("all");
    setFilter2("all");
    setSortBy("");
    setSortDir("asc");
    router.push(id === "overview" ? "/platformadmin/education-master" : `/platformadmin/education-master?section=${id}`);
  };

  const loadOverview = useCallback(async () => {
    if (!accessToken) return;
    setLoadingOverview(true);
    try {
      const res = await fetch("/api/platformadmin/education-master/overview", {
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        setOverview(json);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingOverview(false);
    }
  }, [accessToken, authHeaders]);

  const loadOptions = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetch("/api/platformadmin/education-master/options", {
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        setOptions(json || {});
      }
    } catch {
      // ignore
    }
  }, [accessToken, authHeaders]);

  const loadSectionRows = useCallback(async () => {
    if (!accessToken || !activeSection) return;
    setLoadingRows(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        status: statusFilter,
        filter1,
        filter2,
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (sortBy) {
        params.set("sortBy", sortBy);
        params.set("sortDir", sortDir);
      }

      const res = await fetch(`/api/platformadmin/education-master/${activeSection.id}?${params.toString()}`, {
        headers: authHeaders,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load records");
      setRows(json.data || []);
      setTotal(Number(json.total || 0));
      setPageCount(Number(json.pageCount || 1));
    } catch (err: any) {
      toast.error(err.message || "Failed to load records");
    } finally {
      setLoadingRows(false);
    }
  }, [accessToken, activeSection, page, limit, statusFilter, filter1, filter2, debouncedSearch, sortBy, sortDir, authHeaders]);

  useEffect(() => {
    if (!isReady || !accessToken) return;
    void loadOverview();
    void loadOptions();
  }, [isReady, accessToken, loadOverview, loadOptions]);

  useEffect(() => {
    if (!isReady || !accessToken || !activeSection) return;
    void loadSectionRows();
  }, [isReady, accessToken, activeSection, loadSectionRows]);

  const handleSort = (colKey?: string) => {
    if (!colKey) return;
    if (sortBy === colKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(colKey);
      setSortDir("asc");
    }
  };

  const handleOpenCreate = () => {
    if (!activeSection) return;
    setEditingRow(null);
    const defaults: Record<string, any> = {};
    for (const f of activeSection.formFields) {
      if (f.type === "select" && f.staticOptions?.length) {
        defaults[f.key] = f.staticOptions[0].value;
      } else {
        defaults[f.key] = "";
      }
    }
    if (activeSection.id === "book-mappings") {
      defaults.verification_status = "Pending Verification";
      defaults.mapping_status = "active";
    }
    setFormValues(defaults);
    setFormOpen(true);
  };

  const handleOpenEdit = (row: any) => {
    if (!activeSection) return;
    setEditingRow(row);
    const vals: Record<string, any> = { id: row.id };
    for (const f of activeSection.formFields) {
      let raw = row[f.key];
      if (raw && f.type === "date") {
        raw = String(raw).slice(0, 10);
      }
      vals[f.key] = raw ?? "";
    }
    setFormValues(vals);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSection) return;
    setSavingForm(true);
    try {
      const isEdit = Boolean(editingRow?.id);
      const res = await fetch(`/api/platformadmin/education-master/${activeSection.id}`, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(isEdit ? { ...formValues, id: editingRow.id } : formValues),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save record");
      toast.success(isEdit ? "Record updated successfully" : "Record created successfully");
      setFormOpen(false);
      void loadSectionRows();
      void loadOverview();
      void loadOptions();
    } catch (err: any) {
      toast.error(err.message || "Error saving record");
    } finally {
      setSavingForm(false);
    }
  };

  const handleStatusAction = async (
    row: any,
    action: "activate" | "deactivate" | "archive" | "unarchive" | "verify" | "reject" | "delete"
  ) => {
    if (!activeSection) return;
    try {
      if (action === "delete") {
        const res = await fetch(
          `/api/platformadmin/education-master/${activeSection.id}?id=${row.id}`,
          { method: "DELETE", headers: authHeaders }
        );
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error || "Cannot delete record");
          return;
        }
        toast.success("Record handled cleanly");
      } else {
        const res = await fetch(`/api/platformadmin/education-master/${activeSection.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            id: row.id,
            action,
            source_table: row.source_table,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Action failed");
        toast.success(`Updated record #${row.id}`);
      }
      void loadSectionRows();
      void loadOverview();
    } catch (err: any) {
      toast.error(err.message || "Operation failed");
    }
  };

  const handleOpenDetails = async (row: any) => {
    if (!activeSection) return;
    setDetailRow(row);
    setDetailData(null);
    setDetailOpen(true);

    if (!activeSection.supportsDetails) {
      setDetailData({ record: row, associations: {} });
      return;
    }

    setLoadingDetails(true);
    try {
      const res = await fetch(
        `/api/platformadmin/education-master/${activeSection.id}/${row.id}`,
        { headers: authHeaders }
      );
      if (res.ok) {
        const json = await res.json();
        setDetailData(json);
      } else {
        setDetailData({ record: row, associations: {} });
      }
    } catch {
      setDetailData({ record: row, associations: {} });
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeSection) return;
    try {
      const params = new URLSearchParams({
        format: "csv",
        status: statusFilter,
        filter1,
        filter2,
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      const res = await fetch(
        `/api/platformadmin/education-master/${activeSection.id}?${params.toString()}`,
        { headers: authHeaders }
      );
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeSection.id}-export.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV exported");
    } catch (err: any) {
      toast.error(err.message || "Failed to export CSV");
    }
  };

  const handleMergeBoards = async () => {
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) {
      toast.error("Select distinct duplicate and canonical boards");
      return;
    }
    setMergingBoards(true);
    try {
      const res = await fetch("/api/platformadmin/education-master/boards/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          sourceBoardId: Number(mergeSourceId),
          targetBoardId: Number(mergeTargetId),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Merge failed");
      toast.success(`Merged board #${mergeSourceId} into #${mergeTargetId} cleanly`);
      setMergeOpen(false);
      setMergeSourceId("");
      setMergeTargetId("");
      void loadSectionRows();
      void loadOptions();
      void loadOverview();
    } catch (err: any) {
      toast.error(err.message || "Merge failed");
    } finally {
      setMergingBoards(false);
    }
  };

  if (!isReady) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  const s = overview?.summary || {};
  const overviewCards = [
    { label: "Total Universities", count: s.total_universities ?? 0, section: "universities", icon: Building2, tone: "text-blue-600 bg-blue-500/10" },
    { label: "Total Education Boards", count: s.total_boards ?? 0, section: "education-boards", icon: BookOpen, tone: "text-indigo-600 bg-indigo-500/10" },
    { label: "Total Courses", count: s.total_courses ?? 0, section: "courses-programmes", icon: GraduationCap, tone: "text-emerald-600 bg-emerald-500/10" },
    { label: "Total Classes / Grades", count: s.total_classes ?? 0, section: "classes-grades", icon: Layers, tone: "text-amber-600 bg-amber-500/10" },
    { label: "Total Subjects", count: s.total_subjects ?? 0, section: "subjects", icon: BookText, tone: "text-violet-600 bg-violet-500/10" },
    { label: "Total Institutions", count: s.total_institutions ?? 0, section: "schools-colleges", icon: School, tone: "text-cyan-600 bg-cyan-500/10" },
    { label: "Total Coaching Categories", count: s.total_coaching_categories ?? 0, section: "coaching-categories", icon: Sparkles, tone: "text-rose-600 bg-rose-500/10" },
    { label: "Competitive Examinations", count: s.total_competitive_examinations ?? 0, section: "competitive-examinations", icon: Trophy, tone: "text-orange-600 bg-orange-500/10" },
  ];

  const groupedNav: Array<{ group: string; items: SectionConfig[] }> = [
    { group: "systems_boards", items: EDUCATION_MASTER_SECTIONS.filter((x) => x.group === "systems_boards") },
    { group: "academic", items: EDUCATION_MASTER_SECTIONS.filter((x) => x.group === "academic") },
    { group: "coaching", items: EDUCATION_MASTER_SECTIONS.filter((x) => x.group === "coaching") },
    { group: "books_relations", items: EDUCATION_MASTER_SECTIONS.filter((x) => x.group === "books_relations") },
  ];

  const renderCell = (row: any, col: SectionConfig["columns"][number]) => {
    const val = row[col.key];
    if (col.renderType === "id") {
      return <span className="font-mono text-xs text-muted-foreground">#{val}</span>;
    }
    if (col.renderType === "badge") {
      return val ? (
        <Badge variant="outline" className="text-[11px] font-medium capitalize">
          {String(val).replace(/_/g, " ")}
        </Badge>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    }
    if (col.renderType === "count") {
      return (
        <Badge variant="secondary" className="font-mono text-[11px]">
          {Number(val ?? 0)}
        </Badge>
      );
    }
    if (col.renderType === "date") {
      return val ? (
        <span className="text-xs text-muted-foreground">
          {new Date(val).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" })}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    }
    if (col.renderType === "link") {
      return val ? (
        <a
          href={String(val)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="size-3" /> Visit
        </a>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    }
    if (col.renderType === "verification") {
      const color =
        val === "Verified"
          ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/30"
          : val === "Rejected"
            ? "bg-rose-500/15 text-rose-700 border-rose-500/30"
            : "bg-amber-500/15 text-amber-700 border-amber-500/30";
      return <Badge className={`text-[11px] font-semibold ${color}`}>{val || "Pending Verification"}</Badge>;
    }
    if (col.renderType === "status") {
      if (row.is_archived || val === "archived") {
        return <Badge variant="secondary" className="text-[11px]">Archived</Badge>;
      }
      const active = typeof val === "boolean" ? val : val === "active";
      return active ? (
        <Badge className="bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 text-[11px]">
          Active
        </Badge>
      ) : (
        <Badge variant="outline" className="text-rose-600 border-rose-300 text-[11px]">
          Inactive
        </Badge>
      );
    }
    return <span className="text-xs sm:text-sm line-clamp-2 max-w-[260px]" title={val ? String(val) : ""}>{val || "—"}</span>;
  };

  const renderFormField = (field: FormFieldConfig) => {
    const val = formValues[field.key] ?? "";
    const setVal = (v: any) => setFormValues((prev) => ({ ...prev, [field.key]: v }));

    return (
      <div key={field.key} className={`space-y-1.5 ${field.colSpan === 2 ? "sm:col-span-2" : ""}`}>
        <Label className="text-xs font-semibold">
          {field.label}
          {field.required && <span className="text-rose-500 ml-0.5">*</span>}
        </Label>
        {field.type === "textarea" ? (
          <Textarea
            rows={3}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={field.placeholder}
            className="text-xs"
          />
        ) : field.type === "select" ? (
          <Select value={String(val || "")} onValueChange={setVal}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {(field.staticOptions || []).map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : field.type === "option_select" ? (
          <Select
            value={val ? String(val) : "none"}
            onValueChange={(v) => setVal(v === "none" ? "" : v)}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="text-xs text-muted-foreground">
                — None / Optional —
              </SelectItem>
              {(options[field.optionKey || ""] || []).map((opt: any) => (
                <SelectItem key={opt.id} value={String(opt.id)} className="text-xs">
                  {formatOptionLabel(opt)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input
            type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={field.placeholder}
            required={field.required}
            className="h-9 text-xs"
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Education & Coaching Master Data
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Centralised master governance for systems, boards, universities, courses, classes, subjects, coaching exams, and book mappings.
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant={activeSectionId === "overview" ? "default" : "outline"}
            size="sm"
            onClick={() => selectSection("overview")}
            className="gap-1.5 text-xs"
          >
            <LayoutDashboard className="size-3.5" />
            Overview
          </Button>
          <Button
            variant={activeSectionId === "book-mappings" ? "default" : "outline"}
            size="sm"
            onClick={() => selectSection("book-mappings")}
            className="gap-1.5 text-xs"
          >
            <Library className="size-3.5" />
            Book Academic Mappings
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void loadOverview();
              void loadOptions();
              if (activeSection) void loadSectionRows();
            }}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Main Split Shell */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Section Navigation */}
        <Card className="lg:col-span-3 border-border/80">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-bold">Master Sections</CardTitle>
            <CardDescription className="text-xs">17 centralised categories</CardDescription>
          </CardHeader>
          <CardContent className="p-2 space-y-4">
            <button
              type="button"
              onClick={() => selectSection("overview")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSectionId === "overview"
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted text-foreground"
              }`}
            >
              <span className="flex items-center gap-2">
                <LayoutDashboard className="size-3.5" />
                Summary & Architecture
              </span>
            </button>

            {groupedNav.map((grp) => (
              <div key={grp.group} className="space-y-1">
                <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {getGroupLabel(grp.group)}
                </p>
                {grp.items.map((sec) => {
                  const isActive = activeSectionId === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => selectSection(sec.id)}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                        isActive
                          ? "bg-primary/10 text-primary font-semibold"
                          : "hover:bg-muted/80 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className="truncate">{sec.shortTitle}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Right Workspace Content */}
        <div className="lg:col-span-9 space-y-6 min-w-0">
          {activeSectionId === "overview" || !activeSection ? (
            <div className="space-y-6">
              {/* 8 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {overviewCards.map((card) => (
                  <Card
                    key={card.label}
                    onClick={() => selectSection(card.section)}
                    className="cursor-pointer hover:border-primary/50 hover:shadow-sm transition-all"
                  >
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs text-muted-foreground font-medium">{card.label}</p>
                        <p className="text-2xl font-extrabold mt-1">
                          {loadingOverview ? "..." : card.count.toLocaleString()}
                        </p>
                      </div>
                      <div className={`p-2.5 rounded-xl ${card.tone}`}>
                        <card.icon className="size-5" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Extended Master Counters */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">All Master Data Registers</CardTitle>
                  <CardDescription className="text-xs">
                    Click any register below to search, filter, create, edit, archive, export, or inspect linked entities.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {[
                    { label: "Education Systems", val: s.total_education_systems, id: "education-systems" },
                    { label: "Curriculums", val: s.total_curriculums, id: "curriculums" },
                    { label: "Academic Levels", val: s.total_academic_levels, id: "academic-levels" },
                    { label: "Academic Years", val: s.total_academic_years, id: "academic-years" },
                    { label: "Years / Stages", val: s.total_academic_stages, id: "academic-stages" },
                    { label: "Semesters", val: s.total_semesters, id: "semesters" },
                    { label: "Specialisations", val: s.total_specialisations, id: "specialisations" },
                    { label: "Master Books", val: s.total_master_books, id: "books-catalog" },
                    { label: "Book Mappings", val: s.total_book_mappings, id: "book-mappings" },
                    { label: "Hierarchy Links", val: s.total_hierarchy_links, id: "hierarchy-links" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectSection(item.id)}
                      className="p-3 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 text-left transition-all"
                    >
                      <div className="text-lg font-bold">{item.val ?? 0}</div>
                      <div className="text-[11px] text-muted-foreground font-medium truncate">{item.label}</div>
                    </button>
                  ))}
                </CardContent>
              </Card>

              {/* Supported Parent-Child Pathways */}
              <Card>
                <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Network className="size-4 text-primary" />
                      Supported Configurable Academic Structures
                    </CardTitle>
                    <CardDescription className="text-xs">
                      School boards, universities, and competitive coaching maintain independent structures without rigid one-size-fits-all constraints.
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => selectSection("hierarchy-links")} className="text-xs">
                    Open Hierarchy Builder
                  </Button>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl border bg-card space-y-1.5">
                    <Badge variant="outline" className="text-[10px]">School K-12 Track</Badge>
                    <p className="font-semibold text-foreground">
                      Education System → Education Board → Curriculum → Class / Grade → Subject
                    </p>
                    <p className="text-muted-foreground">Supports CBSE, CISCE, State Boards, Open Boards, and IB/Cambridge.</p>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-card space-y-1.5">
                    <Badge variant="outline" className="text-[10px]">Higher Education Track</Badge>
                    <p className="font-semibold text-foreground">
                      Education System → University → Course / Programme → Year → Semester → Subject
                    </p>
                    <p className="text-muted-foreground">Supports UG/PG degrees, semesters, trimesters, and degree specialisations.</p>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-card space-y-1.5">
                    <Badge variant="outline" className="text-[10px]">Coaching & Exam Track</Badge>
                    <p className="font-semibold text-foreground">
                      Coaching Category → Competitive Exam → Stage / Level → Specialisation → Subject
                    </p>
                    <p className="text-muted-foreground">Supports UPSC, SSC, JEE, NEET, GATE, CAT, and certification prep books.</p>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            <Card className="border-border/80">
              <CardHeader className="pb-4 border-b space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle className="text-lg">{activeSection.title}</CardTitle>
                      <Badge variant="secondary" className="text-xs font-mono">
                        {total.toLocaleString()} records
                      </Badge>
                    </div>
                    <CardDescription className="text-xs mt-1">
                      {activeSection.description}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {activeSection.id === "education-boards" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setMergeOpen(true)}
                        className="gap-1.5 text-xs"
                      >
                        <GitMerge className="size-3.5" />
                        Merge Duplicate
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleExportCsv}
                      className="gap-1.5 text-xs"
                    >
                      <Download className="size-3.5" />
                      Export CSV
                    </Button>
                    {activeSection.allowCreate && (
                      <Button size="sm" onClick={handleOpenCreate} className="gap-1.5 text-xs">
                        <Plus className="size-3.5" />
                        Add New
                      </Button>
                    )}
                  </div>
                </div>

                {/* Search & Filters */}
                <div className="flex flex-col sm:flex-row gap-2.5 flex-wrap pt-1">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search by Name, Code, or Exact ID..."
                      className="pl-8 h-9 text-xs"
                    />
                  </div>

                  {activeSection.id !== "hierarchy-links" && (
                    <Select
                      value={statusFilter}
                      onValueChange={(v) => {
                        setStatusFilter(v);
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[150px] h-9 text-xs">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs">All Status</SelectItem>
                        <SelectItem value="active" className="text-xs">Active</SelectItem>
                        <SelectItem value="inactive" className="text-xs">Inactive</SelectItem>
                        <SelectItem value="archived" className="text-xs">Archived</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {activeSection.filter1 && (
                    <Select
                      value={filter1}
                      onValueChange={(v) => {
                        setFilter1(v);
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[190px] h-9 text-xs">
                        <SelectValue placeholder={activeSection.filter1.label} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs">All {activeSection.filter1.label}</SelectItem>
                        {activeSection.filter1.staticOptions
                          ? activeSection.filter1.staticOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                {opt.label}
                              </SelectItem>
                            ))
                          : (options[activeSection.filter1.optionKey || ""] || []).map((opt: any) => (
                              <SelectItem key={opt.id} value={String(opt.id)} className="text-xs">
                                {formatOptionLabel(opt)}
                              </SelectItem>
                            ))}
                      </SelectContent>
                    </Select>
                  )}

                  {activeSection.filter2 && (
                    <Select
                      value={filter2}
                      onValueChange={(v) => {
                        setFilter2(v);
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-[190px] h-9 text-xs">
                        <SelectValue placeholder={activeSection.filter2.label} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs">All {activeSection.filter2.label}</SelectItem>
                        {activeSection.filter2.staticOptions
                          ? activeSection.filter2.staticOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                {opt.label}
                              </SelectItem>
                            ))
                          : (options[activeSection.filter2.optionKey || ""] || []).map((opt: any) => (
                              <SelectItem key={opt.id} value={String(opt.id)} className="text-xs">
                                {formatOptionLabel(opt)}
                              </SelectItem>
                            ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {activeSection.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            onClick={() => handleSort(col.sortKey)}
                            className={`text-xs whitespace-nowrap ${col.sortKey ? "cursor-pointer hover:text-foreground select-none" : ""}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {col.label}
                              {col.sortKey && (
                                <ArrowDownUp className={`size-3 ${sortBy === col.sortKey ? "text-primary" : "text-muted-foreground/50"}`} />
                              )}
                            </span>
                          </TableHead>
                        ))}
                        <TableHead className="text-xs text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingRows ? (
                        <TableRow>
                          <TableCell colSpan={activeSection.columns.length + 1} className="h-40 text-center">
                            <Loader2 className="size-5 animate-spin mx-auto text-primary" />
                          </TableCell>
                        </TableRow>
                      ) : rows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={activeSection.columns.length + 1} className="h-36 text-center text-xs text-muted-foreground">
                            No records match your current search or filter criteria.
                          </TableCell>
                        </TableRow>
                      ) : (
                        rows.map((row) => (
                          <TableRow
                            key={row.uid || row.id}
                            onClick={() => void handleOpenDetails(row)}
                            className="cursor-pointer hover:bg-muted/40"
                          >
                            {activeSection.columns.map((col) => (
                              <TableCell key={col.key} className="py-2.5 align-middle">
                                {renderCell(row, col)}
                              </TableCell>
                            ))}
                            <TableCell className="text-right py-2.5" onClick={(e) => e.stopPropagation()}>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-7 w-7">
                                    <MoreHorizontal className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                  <DropdownMenuItem onClick={() => void handleOpenDetails(row)} className="text-xs gap-2">
                                    <Eye className="size-3.5" /> View Details
                                  </DropdownMenuItem>
                                  {activeSection.allowEdit && (
                                    <DropdownMenuItem onClick={() => handleOpenEdit(row)} className="text-xs gap-2">
                                      <Edit2 className="size-3.5" /> Edit Record
                                    </DropdownMenuItem>
                                  )}

                                  {activeSection.id === "book-mappings" && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => void handleStatusAction(row, "verify")}
                                        className="text-xs gap-2 text-emerald-700"
                                      >
                                        <ShieldCheck className="size-3.5" /> Mark Verified
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() => void handleStatusAction(row, "reject")}
                                        className="text-xs gap-2 text-rose-600"
                                      >
                                        <XCircle className="size-3.5" /> Mark Rejected
                                      </DropdownMenuItem>
                                    </>
                                  )}

                                  {activeSection.id !== "hierarchy-links" && (
                                    <>
                                      <DropdownMenuSeparator />
                                      {row.is_active === false || row.mapping_status === "inactive" ? (
                                        <DropdownMenuItem onClick={() => void handleStatusAction(row, "activate")} className="text-xs gap-2">
                                          <Power className="size-3.5 text-emerald-600" /> Activate
                                        </DropdownMenuItem>
                                      ) : (
                                        <DropdownMenuItem onClick={() => void handleStatusAction(row, "deactivate")} className="text-xs gap-2">
                                          <PowerOff className="size-3.5 text-amber-600" /> Deactivate
                                        </DropdownMenuItem>
                                      )}
                                      {activeSection.supportsArchive && (
                                        <DropdownMenuItem
                                          onClick={() =>
                                            void handleStatusAction(row, row.is_archived ? "unarchive" : "archive")
                                          }
                                          className="text-xs gap-2"
                                        >
                                          <Archive className="size-3.5" />
                                          {row.is_archived ? "Restore Archive" : "Archive Record"}
                                        </DropdownMenuItem>
                                      )}
                                    </>
                                  )}

                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    onClick={() => void handleStatusAction(row, "delete")}
                                    className="text-xs gap-2 text-rose-600"
                                  >
                                    <Trash2 className="size-3.5" /> Safe Delete / Check Dependencies
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination Bar */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t text-xs">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span>
                      Showing page <strong className="text-foreground">{page}</strong> of{" "}
                      <strong className="text-foreground">{pageCount}</strong> ({total.toLocaleString()} total)
                    </span>
                    <Select
                      value={String(limit)}
                      onValueChange={(v) => {
                        setLimit(Number(v));
                        setPage(1);
                      }}
                    >
                      <SelectTrigger className="h-7 w-[74px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[10, 20, 50, 100].map((n) => (
                          <SelectItem key={n} value={String(n)} className="text-xs">
                            {n} / pg
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <ChevronLeft className="size-3.5" /> Prev
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= pageCount}
                      onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      Next <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Add / Edit Record Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editingRow ? `Edit ${activeSection?.shortTitle} #${editingRow.id}` : `Add ${activeSection?.shortTitle}`}
            </DialogTitle>
            <DialogDescription className="text-xs">
              All dropdown options load directly from central database master tables.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveForm} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeSection?.formFields.map(renderFormField)}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingForm} className="gap-1.5">
                {savingForm && <Loader2 className="size-3.5 animate-spin" />}
                {editingRow ? "Update Record" : "Save Record"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Merge Duplicate Boards Dialog */}
      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <GitMerge className="size-4 text-primary" />
              Merge Duplicate Education Boards
            </DialogTitle>
            <DialogDescription className="text-xs">
              Safely migrates all mapped classes, courses, subjects, curriculums, institutions, and book mappings from the duplicate board into the canonical board before archiving the duplicate.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Duplicate Board (will be archived)</Label>
              <Select value={mergeSourceId} onValueChange={setMergeSourceId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select duplicate board" />
                </SelectTrigger>
                <SelectContent>
                  {(options.boards || []).map((b: any) => (
                    <SelectItem key={b.id} value={String(b.id)} className="text-xs">
                      #{b.id} — {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Canonical Board (keep & merge into)</Label>
              <Select value={mergeTargetId} onValueChange={setMergeTargetId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select canonical board" />
                </SelectTrigger>
                <SelectContent>
                  {(options.boards || []).map((b: any) => (
                    <SelectItem key={b.id} value={String(b.id)} className="text-xs">
                      #{b.id} — {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setMergeOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={mergingBoards} onClick={handleMergeBoards} className="gap-1.5">
              {mergingBoards && <Loader2 className="size-3.5 animate-spin" />}
              Merge & Archive Duplicate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Details + Associated Records Drawer */}
      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="text-base">
              {detailRow?.name || detailRow?.title || detailRow?.book_title || `Record #${detailRow?.id}`}
            </SheetTitle>
            <SheetDescription className="text-xs">
              {activeSection?.shortTitle} • Record ID #{detailRow?.id}
            </SheetDescription>
          </SheetHeader>

          {loadingDetails ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="size-5 animate-spin text-primary" />
            </div>
          ) : (
            <div className="space-y-5 mt-5">
              <div className="rounded-xl border bg-muted/20 p-4 space-y-2 text-xs">
                <p className="font-bold text-foreground mb-2">Complete Record Information</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(detailData?.record || detailRow || {})
                    .filter(([k, v]) => v !== null && v !== undefined && v !== "" && typeof v !== "object" && !k.startsWith("deleted"))
                    .map(([k, v]) => (
                      <div key={k} className="space-y-0.5">
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                          {k.replace(/_/g, " ")}
                        </span>
                        <span className="font-medium text-foreground break-words">{String(v)}</span>
                      </div>
                    ))}
                </div>
              </div>

              {detailData?.associations &&
                Object.entries(detailData.associations).map(([groupName, list]) => (
                  <div key={groupName} className="rounded-xl border p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Linked {groupName.replace(/([A-Z])/g, " $1")}
                      </h4>
                      <Badge variant="secondary" className="text-[10px]">{list.length}</Badge>
                    </div>
                    {list.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No linked records yet.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {list.map((item: any, idx: number) => (
                          <div key={item.id || item.mapping_id || idx} className="flex items-center justify-between p-2 rounded-lg bg-muted/30 text-xs">
                            <span className="font-medium truncate">
                              {item.name || item.title || item.subject_name || item.course_name || `#${item.id || item.mapping_id}`}
                            </span>
                            {(item.code || item.book_type || item.verification_status) && (
                              <Badge variant="outline" className="text-[10px] shrink-0 ml-2">
                                {item.verification_status || item.book_type || item.code}
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
