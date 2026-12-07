"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  FolderKanban,
  Plus,
  Search,
  Filter,
  Globe,
  Smartphone,
  Palette,
  Video,
  Database,
  TrendingUp,
  Code,
  Layers,
  Layout,
  Cpu,
  Box,
  GitFork,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ExternalLink,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Check,
  Clock,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useAuthStore } from "@/store";

export const ICON_MAP: Record<string, React.ElementType> = {
  FolderKanban,
  Globe,
  Smartphone,
  Palette,
  Video,
  Database,
  TrendingUp,
  Code,
  Layers,
  Layout,
  Cpu,
  Box,
  GitFork,
};

const PIPELINE_ROLES = [
  "Project Leader",
  "Business Analyst",
  "UI/UX Designer",
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "QA / Tester",
  "DevOps Engineer",
  "Digital Marketer",
  "Content Writer",
  "Video Editor",
  "Account Manager",
  "Client Approval",
];

interface PipelinePhase {
  id: string;
  name: string;
  description?: string;
  order: number;
  estimated_duration_hours?: number;
  assigned_role?: string;
  is_mandatory?: boolean;
  requires_approval?: boolean;
}

interface ProjectPipelineItem {
  id: number;
  project_type_id: number;
  project_type_name?: string;
  name: string;
  description?: string | null;
  status: "active" | "inactive";
  is_default: boolean;
  phases: PipelinePhase[];
  phases_count?: number;
}

export interface ProjectTypeItem {
  id: number;
  name: string;
  description?: string | null;
  icon?: string | null;
  status: "active" | "inactive";
  created_at: string;
  updated_at: string;
  pipelines_count?: number;
  pipelines?: Array<{
    id: number;
    name: string;
    is_default: boolean;
    status: string;
    phases_count: number;
  }>;
}

export default function ProjectTypesPage() {
  const { accessToken } = useAuthStore();
  const [projectTypes, setProjectTypes] = useState<ProjectTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Create / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<ProjectTypeItem | null>(null);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formIcon, setFormIcon] = useState("FolderKanban");
  const [formStatus, setFormStatus] = useState<"active" | "inactive">("active");
  const [saving, setSaving] = useState(false);

  // Create / Edit Pipeline Modal State
  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [editingPipeline, setEditingPipeline] = useState<ProjectPipelineItem | null>(null);
  const [pipeName, setPipeName] = useState("");
  const [pipeProjectTypeId, setPipeProjectTypeId] = useState<number | "">("");
  const [pipeDescription, setPipeDescription] = useState("");
  const [pipeStatus, setPipeStatus] = useState<"active" | "inactive">("active");
  const [pipeIsDefault, setPipeIsDefault] = useState(false);
  const [pipePhases, setPipePhases] = useState<PipelinePhase[]>([]);
  const [savingPipeline, setSavingPipeline] = useState(false);

  // View Pipelines Drawer/Modal for a Work Type
  const [viewingType, setViewingType] = useState<ProjectTypeItem | null>(null);
  const [typePipelines, setTypePipelines] = useState<ProjectPipelineItem[]>([]);
  const [loadingTypePipelines, setLoadingTypePipelines] = useState(false);

  // Fetch Project Types
  const fetchProjectTypes = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/operations/project-types", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.project_types)) {
        setProjectTypes(json.project_types);
      } else {
        toast.error(json.error || "Failed to load project types");
      }
    } catch {
      toast.error("Network error loading project types");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    fetchProjectTypes();
  }, [fetchProjectTypes]);

  const filteredTypes = useMemo(() => {
    return projectTypes.filter((pt) => {
      const matchesSearch =
        pt.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (pt.description && pt.description.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesStatus = statusFilter === "all" || pt.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [projectTypes, searchQuery, statusFilter]);

  const handleOpenCreate = () => {
    setEditingType(null);
    setFormName("");
    setFormDescription("");
    setFormIcon("FolderKanban");
    setFormStatus("active");
    setModalOpen(true);
  };

  const fetchPipelinesForType = useCallback(
    async (projectTypeId?: number) => {
      if (!accessToken) return;
      setLoadingTypePipelines(true);
      try {
        const qs = projectTypeId ? `?project_type_id=${projectTypeId}` : "";
        const res = await fetch(`/api/admin/operations/project-pipelines${qs}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const json = await res.json();
        if (res.ok && Array.isArray(json.pipelines)) {
          setTypePipelines(json.pipelines);
        } else {
          toast.error(json.error || "Failed to load pipelines");
        }
      } catch {
        toast.error("Network error loading pipelines");
      } finally {
        setLoadingTypePipelines(false);
      }
    },
    [accessToken]
  );

  const handleOpenViewPipelines = (pt: ProjectTypeItem) => {
    setViewingType(pt);
    void fetchPipelinesForType(pt.id);
  };

  const handleOpenCreatePipeline = (preselectedTypeId?: number) => {
    setEditingPipeline(null);
    setPipeName("");
    const fallbackTypeId =
      preselectedTypeId ||
      viewingType?.id ||
      projectTypes.find((p) => p.status === "active")?.id ||
      projectTypes[0]?.id ||
      "";
    setPipeProjectTypeId(fallbackTypeId);
    setPipeDescription("");
    setPipeStatus("active");
    setPipeIsDefault(false);
    setPipePhases([
      {
        id: "phase_1",
        name: "Requirement Gathering",
        description: "Analyze initial scope, client goals, and technical deliverables",
        order: 1,
        estimated_duration_hours: 8,
        assigned_role: "Business Analyst",
        is_mandatory: true,
        requires_approval: false,
      },
      {
        id: "phase_2",
        name: "Design & Planning",
        description: "Architecture blueprint, wireframes, and approval",
        order: 2,
        estimated_duration_hours: 16,
        assigned_role: "UI/UX Designer",
        is_mandatory: true,
        requires_approval: true,
      },
      {
        id: "phase_3",
        name: "Implementation",
        description: "Active development and sprint deliveries",
        order: 3,
        estimated_duration_hours: 40,
        assigned_role: "Full Stack Developer",
        is_mandatory: true,
        requires_approval: false,
      },
      {
        id: "phase_4",
        name: "Quality Assurance & Testing",
        description: "Functional testing, bug fixes, and performance check",
        order: 4,
        estimated_duration_hours: 12,
        assigned_role: "QA / Tester",
        is_mandatory: true,
        requires_approval: true,
      },
      {
        id: "phase_5",
        name: "Deployment & Completion",
        description: "Final client review, sign-off, and live launch",
        order: 5,
        estimated_duration_hours: 4,
        assigned_role: "Project Leader",
        is_mandatory: true,
        requires_approval: true,
      },
    ]);
    setPipelineModalOpen(true);
  };

  const handleOpenEditPipeline = (p: ProjectPipelineItem) => {
    setEditingPipeline(p);
    setPipeName(p.name);
    setPipeProjectTypeId(p.project_type_id);
    setPipeDescription(p.description || "");
    setPipeStatus(p.status);
    setPipeIsDefault(p.is_default);
    setPipePhases(
      Array.isArray(p.phases)
        ? p.phases.map((ph, idx) => ({ ...ph, order: idx + 1 }))
        : []
    );
    setPipelineModalOpen(true);
  };

  const handleAddPipePhase = () => {
    const nextOrder = pipePhases.length + 1;
    setPipePhases((prev) => [
      ...prev,
      {
        id: `phase_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: `Phase ${nextOrder}`,
        description: "",
        order: nextOrder,
        estimated_duration_hours: 8,
        assigned_role: "Project Leader",
        is_mandatory: true,
        requires_approval: false,
      },
    ]);
  };

  const handleUpdatePipePhase = (index: number, field: keyof PipelinePhase, value: any) => {
    setPipePhases((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleRemovePipePhase = (index: number) => {
    setPipePhases((prev) =>
      prev.filter((_, i) => i !== index).map((p, i) => ({ ...p, order: i + 1 }))
    );
  };

  const handleMovePipePhase = (index: number, direction: "up" | "down") => {
    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === pipePhases.length - 1) return;
    setPipePhases((prev) => {
      const copy = [...prev];
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy.map((p, i) => ({ ...p, order: i + 1 }));
    });
  };

  const handleSavePipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pipeName.trim()) {
      toast.error("Pipeline Name is required");
      return;
    }
    if (!pipeProjectTypeId) {
      toast.error("Please select a Work Type");
      return;
    }
    if (pipePhases.length === 0) {
      toast.error("A pipeline must have at least one phase");
      return;
    }

    setSavingPipeline(true);
    try {
      const normalizedPhases = pipePhases.map((p, idx) => ({
        ...p,
        order: idx + 1,
        name: p.name.trim() || `Phase ${idx + 1}`,
        estimated_duration_hours: Number(p.estimated_duration_hours || 0),
        is_mandatory: Boolean(p.is_mandatory),
        requires_approval: Boolean(p.requires_approval),
      }));

      const payload: any = {
        name: pipeName.trim(),
        project_type_id: Number(pipeProjectTypeId),
        description: pipeDescription.trim() || null,
        status: pipeStatus,
        is_default: pipeIsDefault,
        phases: normalizedPhases,
      };
      if (editingPipeline) payload.id = editingPipeline.id;

      const res = await fetch("/api/admin/operations/project-pipelines", {
        method: editingPipeline ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save pipeline");
      }

      toast.success(
        editingPipeline
          ? `Pipeline "${payload.name}" updated`
          : `Pipeline "${payload.name}" created`
      );
      setPipelineModalOpen(false);
      await fetchProjectTypes();
      if (viewingType) {
        void fetchPipelinesForType(viewingType.id);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save pipeline");
    } finally {
      setSavingPipeline(false);
    }
  };

  const handleSetDefaultPipeline = async (p: ProjectPipelineItem) => {
    if (p.is_default) return;
    try {
      const res = await fetch("/api/admin/operations/project-pipelines", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: p.id,
          name: p.name,
          project_type_id: p.project_type_id,
          is_default: true,
          status: "active",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to set default");
      toast.success(`"${p.name}" set as default pipeline`);
      await fetchProjectTypes();
      if (viewingType) void fetchPipelinesForType(viewingType.id);
    } catch (err: any) {
      toast.error(err.message || "Failed to update pipeline");
    }
  };

  const handleDeletePipeline = async (p: ProjectPipelineItem) => {
    if (!confirm(`Delete pipeline "${p.name}"? Existing works will keep their snapshot phases.`)) return;
    try {
      const res = await fetch(`/api/admin/operations/project-pipelines?id=${p.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete pipeline");
      toast.success(`Pipeline "${p.name}" deleted`);
      await fetchProjectTypes();
      if (viewingType) void fetchPipelinesForType(viewingType.id);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete pipeline");
    }
  };

  const totalBuilderHours = useMemo(
    () => pipePhases.reduce((sum, p) => sum + (Number(p.estimated_duration_hours) || 0), 0),
    [pipePhases]
  );

  const handleOpenEdit = (pt: ProjectTypeItem) => {
    setEditingType(pt);
    setFormName(pt.name);
    setFormDescription(pt.description || "");
    setFormIcon(pt.icon || "FolderKanban");
    setFormStatus(pt.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error("Please enter a project type name");
      return;
    }

    setSaving(true);
    try {
      const url = "/api/admin/operations/project-types";
      const method = editingType ? "PUT" : "POST";
      const body: any = {
        name: formName.trim(),
        description: formDescription.trim() || null,
        icon: formIcon,
        status: formStatus,
      };
      if (editingType) {
        body.id = editingType.id;
      }

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();

      if (res.ok) {
        toast.success(editingType ? "Project type updated successfully" : "Project type created successfully");
        setModalOpen(false);
        fetchProjectTypes();
      } else {
        toast.error(json.error || "Failed to save project type");
      }
    } catch {
      toast.error("Network error saving project type");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (pt: ProjectTypeItem) => {
    const nextStatus = pt.status === "active" ? "inactive" : "active";
    try {
      const res = await fetch("/api/admin/operations/project-types", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: pt.id,
          name: pt.name,
          status: nextStatus,
        }),
      });
      if (res.ok) {
        toast.success(`Project type "${pt.name}" is now ${nextStatus}`);
        setProjectTypes((prev) =>
          prev.map((item) => (item.id === pt.id ? { ...item, status: nextStatus } : item))
        );
      } else {
        const json = await res.json();
        toast.error(json.error || "Failed to update status");
      }
    } catch {
      toast.error("Network error updating status");
    }
  };

  const handleDelete = async (pt: ProjectTypeItem) => {
    if (!confirm(`Are you sure you want to remove project type "${pt.name}"? If it has existing projects, it will be safely deactivated.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/operations/project-types?id=${pt.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json();
      if (res.ok) {
        if (json.action === "deactivated") {
          toast.info(json.message || "Project type deactivated to protect existing project records.");
        } else {
          toast.success("Work type deleted successfully");
        }
        fetchProjectTypes();
      } else {
        toast.error(json.error || "Failed to delete work type");
      }
    } catch {
      toast.error("Network error deleting work type");
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Top Banner Header */}
      <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-gradient-to-br from-primary/10 via-background to-blue-500/5 p-6 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary/15 text-primary text-xs font-bold">
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Operations Configuration</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
              Work Type Management
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
              Define the classification of work your organization handles. Each work type can be linked with specialized workflow pipelines.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenCreatePipeline()}
              className="text-xs font-bold gap-1.5 cursor-pointer border-primary/30 text-primary hover:bg-primary/5"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Create Pipeline</span>
            </Button>
            <Button
              onClick={handleOpenCreate}
              size="sm"
              className="text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Work Type</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card p-3.5 rounded-xl border border-border/80 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search work types by name or description..."
            className="pl-9 text-xs h-9 bg-background"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-muted/40 p-0.5 rounded-lg border border-input text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                statusFilter === "all" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All ({projectTypes.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("active")}
              className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                statusFilter === "active" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Active ({projectTypes.filter((p) => p.status === "active").length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("inactive")}
              className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                statusFilter === "inactive" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Inactive ({projectTypes.filter((p) => p.status === "inactive").length})
            </button>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={fetchProjectTypes}
            title="Refresh list"
            className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Project Types Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl border bg-card p-5 animate-pulse space-y-3" />
          ))}
        </div>
      ) : filteredTypes.length === 0 ? (
        <div className="text-center py-16 px-4 bg-muted/10 border border-dashed rounded-2xl space-y-3">
          <FolderKanban className="w-12 h-12 text-muted-foreground/50 mx-auto" />
          <h3 className="font-bold text-sm text-foreground">No work types found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {searchQuery
              ? `No project types match "${searchQuery}". Try clearing the search.`
              : "No project types available. Click \"Create Project Type\" to add your first one."}
          </p>
          {searchQuery && (
            <Button variant="outline" size="sm" onClick={() => setSearchQuery("")} className="text-xs">
              Clear Search
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTypes.map((pt) => {
            const IconComponent = ICON_MAP[pt.icon || "FolderKanban"] || FolderKanban;
            const pipelines = Array.isArray(pt.pipelines) ? pt.pipelines : [];
            const defaultPipe = pipelines.find((p) => p.is_default);

            return (
              <div
                key={pt.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between transition-all bg-card hover:shadow-md ${
                  pt.status === "active" ? "border-border/80 hover:border-primary/50" : "border-border/40 opacity-75 bg-muted/10"
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header: Icon, Name, Status Badge */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 shadow-2xs">
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-foreground leading-tight flex items-center gap-1.5">
                          <span>{pt.name}</span>
                        </h3>
                        <span className="text-[10px] text-muted-foreground font-mono">ID: #{pt.id}</span>
                      </div>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-[10px] font-semibold h-5 shrink-0 ${
                        pt.status === "active"
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                          : "bg-muted text-muted-foreground border-border"
                      }`}
                    >
                      {pt.status === "active" ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed min-h-[32px]">
                    {pt.description || "No description provided for this project type."}
                  </p>

                  {/* Associated Pipelines pill */}
                  <div className="pt-2 border-t border-border/60">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <GitFork className="w-3.5 h-3.5 text-primary" />
                        <span>Workflows:</span>
                        <strong className="text-foreground">{pt.pipelines_count || pipelines.length}</strong>
                      </span>
                      {defaultPipe ? (
                        <span className="text-[10px] text-primary font-medium truncate max-w-[140px]" title={`Default: ${defaultPipe.name}`}>
                          ★ {defaultPipe.name}
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground italic">No default workflow</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-4 mt-3 border-t border-border/40 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenViewPipelines(pt)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      <span>View Pipelines</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenCreatePipeline(pt.id)}
                      title={`Create pipeline for ${pt.name}`}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      <span>Pipeline</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleStatus(pt)}
                      title={pt.status === "active" ? "Deactivate project type" : "Activate project type"}
                      className="h-7 text-[11px] px-2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {pt.status === "active" ? "Deactivate" : "Activate"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenEdit(pt)}
                      title="Edit project type"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-primary cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(pt)}
                      title="Delete or deactivate"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Project Type */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md w-[94vw] p-0 overflow-hidden shadow-2xl border">
          <DialogHeader className="px-6 pt-5 pb-4 border-b bg-muted/20">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-primary" />
              <span>{editingType ? "Edit Work Type" : "Create New Work Type"}</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Work Type Name *</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Website Development, Mobile App..."
                required
                className="text-xs h-9 bg-background"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Icon</Label>
              <div className="grid grid-cols-6 gap-2 pt-1">
                {Object.keys(ICON_MAP).map((iconKey) => {
                  const IconComp = ICON_MAP[iconKey];
                  const isSelected = formIcon === iconKey;
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      onClick={() => setFormIcon(iconKey)}
                      className={`h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                        isSelected
                          ? "bg-primary text-primary-foreground border-primary shadow-xs scale-105"
                          : "bg-background text-muted-foreground hover:bg-muted/80 border-input"
                      }`}
                      title={iconKey}
                    >
                      <IconComp className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Description (Optional)</Label>
              <Textarea
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Briefly describe what kind of deliverables and work fall under this category..."
                rows={3}
                className="text-xs bg-background resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Status</Label>
              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="radio"
                    name="type_status"
                    checked={formStatus === "active"}
                    onChange={() => setFormStatus("active")}
                    className="accent-primary"
                  />
                  <span>Active</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="radio"
                    name="type_status"
                    checked={formStatus === "inactive"}
                    onChange={() => setFormStatus("inactive")}
                    className="accent-primary"
                  />
                  <span>Inactive</span>
                </label>
              </div>
            </div>

            <DialogFooter className="pt-3 border-t flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)} className="text-xs font-semibold">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving} className="text-xs font-bold bg-primary text-primary-foreground">
                {saving ? "Saving..." : editingType ? "Update Project Type" : "Create Project Type"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: View Pipelines for Selected Work Type */}
      <Dialog open={Boolean(viewingType)} onOpenChange={(open) => !open && setViewingType(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 text-base font-bold pr-6">
              <span className="flex items-center gap-2">
                <GitFork className="w-4 h-4 text-primary" />
                <span>Pipelines — {viewingType?.name}</span>
              </span>
              {viewingType && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleOpenCreatePipeline(viewingType.id)}
                  className="h-7 text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Pipeline</span>
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {loadingTypePipelines ? (
              <div className="py-8 text-center text-xs text-muted-foreground">Loading pipelines...</div>
            ) : typePipelines.length === 0 ? (
              <div className="py-10 text-center border border-dashed rounded-xl bg-muted/20 space-y-2">
                <GitFork className="w-8 h-8 text-muted-foreground/50 mx-auto" />
                <p className="text-xs font-semibold text-foreground">No pipelines for this work type yet</p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleOpenCreatePipeline(viewingType?.id)}
                  className="text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Pipeline</span>
                </Button>
              </div>
            ) : (
              typePipelines.map((p) => {
                const phases = Array.isArray(p.phases) ? p.phases : [];
                const totalHours = phases.reduce((s, ph) => s + (Number(ph.estimated_duration_hours) || 0), 0);
                return (
                  <div key={p.id} className="rounded-xl border p-3.5 bg-card space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-foreground">{p.name}</h4>
                          {p.is_default && (
                            <Badge variant="secondary" className="text-[10px] py-0 px-1.5 gap-1">
                              <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                              Default
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                            {p.status}
                          </Badge>
                        </div>
                        {p.description && (
                          <p className="text-xs text-muted-foreground mt-0.5">{p.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!p.is_default && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSetDefaultPipeline(p)}
                            className="h-7 px-2 text-[11px] text-primary cursor-pointer"
                          >
                            Set Default
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenEditPipeline(p)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeletePipeline(p)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3 h-3 text-primary" />
                        {phases.length} phases
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-primary" />
                        {totalHours}h est.
                      </span>
                    </div>
                    {phases.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {phases.map((ph, idx) => (
                          <span
                            key={ph.id || idx}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-muted/60 border text-foreground/80"
                          >
                            {idx + 1}. {ph.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Create / Edit Pipeline */}
      <Dialog open={pipelineModalOpen} onOpenChange={setPipelineModalOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <GitFork className="w-5 h-5 text-primary" />
              {editingPipeline ? `Edit Pipeline: ${editingPipeline.name}` : "Create Pipeline"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSavePipeline} className="space-y-5 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-muted/20 p-4 rounded-xl border">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Pipeline Name *</Label>
                <Input
                  value={pipeName}
                  onChange={(e) => setPipeName(e.target.value)}
                  placeholder="e.g. Standard E-commerce Pipeline"
                  className="h-9 text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Work Type *</Label>
                <select
                  value={pipeProjectTypeId}
                  onChange={(e) => setPipeProjectTypeId(Number(e.target.value))}
                  className="h-9 text-xs w-full rounded-md border bg-background px-3 outline-none font-medium cursor-pointer"
                  required
                >
                  <option value="" disabled>
                    Select Work Type
                  </option>
                  {projectTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <Label className="text-xs font-bold">Description</Label>
                <Textarea
                  value={pipeDescription}
                  onChange={(e) => setPipeDescription(e.target.value)}
                  placeholder="Describe when this pipeline should be applied..."
                  rows={2}
                  className="text-xs resize-none"
                />
              </div>

              <div className="flex items-center gap-6 md:col-span-2 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pipeIsDefault}
                    onChange={(e) => setPipeIsDefault(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary h-4 w-4"
                  />
                  <span>Set as Default Pipeline for this Work Type</span>
                </label>

                <div className="flex items-center gap-2 ml-auto">
                  <span className="text-xs font-bold">Status:</span>
                  <select
                    value={pipeStatus}
                    onChange={(e) => setPipeStatus(e.target.value as "active" | "inactive")}
                    className="h-8 text-xs rounded-md border bg-background px-2 font-medium cursor-pointer"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <div>
                  <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Pipeline Phases ({pipePhases.length})
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Configure phases, duration, roles, and sign-off gates.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-muted-foreground">
                    Total: {totalBuilderHours}h
                  </span>
                  <Button
                    type="button"
                    onClick={handleAddPipePhase}
                    size="sm"
                    className="h-8 text-xs font-semibold gap-1 bg-primary text-primary-foreground cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Phase
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                {pipePhases.map((phase, idx) => (
                  <div
                    key={phase.id || idx}
                    className="bg-card rounded-xl border p-3.5 shadow-2xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold bg-muted px-2 py-0.5 rounded text-muted-foreground">
                          Step {idx + 1}
                        </span>
                        <Input
                          value={phase.name}
                          onChange={(e) => handleUpdatePipePhase(idx, "name", e.target.value)}
                          placeholder="Phase Name"
                          className="h-8 text-xs font-bold w-60"
                          required
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={idx === 0}
                          onClick={() => handleMovePipePhase(idx, "up")}
                          className="h-7 w-7 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={idx === pipePhases.length - 1}
                          onClick={() => handleMovePipePhase(idx, "down")}
                          className="h-7 w-7 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemovePipePhase(idx)}
                          className="h-7 w-7 text-destructive hover:bg-destructive/10 cursor-pointer ml-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Assigned Role / Dept</Label>
                        <input
                          list={`wt-roles-list-${idx}`}
                          value={phase.assigned_role || ""}
                          onChange={(e) => handleUpdatePipePhase(idx, "assigned_role", e.target.value)}
                          placeholder="Role"
                          className="h-8 text-xs w-full rounded-md border bg-background px-2.5 outline-none font-medium"
                        />
                        <datalist id={`wt-roles-list-${idx}`}>
                          {PIPELINE_ROLES.map((r) => (
                            <option key={r} value={r} />
                          ))}
                        </datalist>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Estimated Duration (Hours)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.5"
                          value={phase.estimated_duration_hours ?? 0}
                          onChange={(e) =>
                            handleUpdatePipePhase(idx, "estimated_duration_hours", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-xs font-mono"
                        />
                      </div>

                      <div className="flex items-center gap-4 pt-4">
                        <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={phase.is_mandatory ?? true}
                            onChange={(e) => handleUpdatePipePhase(idx, "is_mandatory", e.target.checked)}
                            className="rounded border-input text-primary h-3.5 w-3.5"
                          />
                          <span className="font-medium text-[11px]">Mandatory</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={phase.requires_approval ?? false}
                            onChange={(e) => handleUpdatePipePhase(idx, "requires_approval", e.target.checked)}
                            className="rounded border-input text-amber-600 h-3.5 w-3.5"
                          />
                          <span className="font-medium text-[11px] text-amber-700 dark:text-amber-400">
                            Requires Sign-off
                          </span>
                        </label>
                      </div>
                    </div>

                    <Input
                      value={phase.description || ""}
                      onChange={(e) => handleUpdatePipePhase(idx, "description", e.target.value)}
                      placeholder="Brief description / deliverables expected in this phase..."
                      className="h-7 text-[11px] bg-muted/20"
                    />
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPipelineModalOpen(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingPipeline}
                className="bg-primary text-primary-foreground font-semibold cursor-pointer"
              >
                {savingPipeline ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                ) : (
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                )}
                {editingPipeline ? "Update Pipeline" : "Create Pipeline"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

