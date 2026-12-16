"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Layers,
  Link2,
  Loader2,
  MapPin,
  MousePointerClick,
  Plus,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImageUploadInput } from "@/components/shared/image-upload-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface SeoMetaRecord {
  id?: number;
  page_path: string;
  template_name?: string;
  page_type?: string;
  entity_type?: string;
  meta_title?: string;
  meta_description?: string;
  keywords?: string[] | string;
  og_title?: string;
  og_description?: string;
  og_image?: string;
  og_url?: string;
  canonical_url?: string;
  robots_directive?: string;
  schema_markup_type?: string;
  is_active?: boolean;
}

interface TextContentRecord {
  id: number;
  page_url: string;
  normalized_url: string;
  heading?: string | null;
  content: string;
  is_active: boolean;
}

interface LinkRowItem {
  url: string;
  normalizedUrl: string;
  label: string;
  vertical: string;
  verticalLabel: string;
  kind: "vertical" | "category" | "location" | "category_location" | "listing" | "custom";
  isActive: boolean;
  analytics: {
    clicks: number;
    views: number;
    impressions: number;
    searches: number;
    unique_visitors: number;
  };
  seo: SeoMetaRecord | null;
  textContent: TextContentRecord | null;
}

interface DetailAnalyticsData {
  url: string;
  summary: {
    clicks: number;
    views: number;
    impressions: number;
    searches: number;
    unique_visitors: number;
  };
  buttonClicks: Array<{ button_name: string; count: number }>;
  locations: Array<{ location: string; count: number }>;
  recentEvents: Array<{
    id: number;
    event_type: string;
    page_name: string | null;
    page_url: string | null;
    button_name: string | null;
    keywords: string | null;
    location: string | null;
    anonymous_id: string | null;
    created_at: string;
  }>;
}

const VERTICAL_OPTIONS = [
  { value: "all", label: "All Listing Types" },
  { value: "business", label: "Businesses" },
  { value: "product", label: "Products" },
  { value: "service", label: "Services" },
  { value: "professional", label: "Professionals" },
  { value: "course", label: "Courses" },
  { value: "job", label: "Jobs" },
  { value: "property", label: "Property" },
  { value: "vehicle", label: "Vehicle" },
  { value: "event", label: "Events" },
  { value: "dish", label: "Dishes" },
  { value: "room", label: "Rooms" },
  { value: "financial", label: "Finance" },
  { value: "places", label: "Places to Visit" },
  { value: "custom", label: "Custom URLs" },
];

const PAGE_SIZE = 100;

export function SeoLinksManager() {
  const { accessToken } = useAuthStore();

  const [items, setItems] = useState<LinkRowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    totalLinks: 0,
    filteredLinks: 0,
    seoConfigured: 0,
    contentConfigured: 0,
    totalClicks: 0,
    totalViews: 0,
    totalImpressions: 0,
  });

  // Filters & pagination
  const [isBusinessMode, setIsBusinessMode] = useState<boolean>(
    process.env.NEXT_PUBLIC_APP_MODE === "business"
  );
  const [allowedVerticals, setAllowedVerticals] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [vertical, setVertical] = useState("all");
  const [kind, setKind] = useState("all");
  const [configured, setConfigured] = useState("all");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [togglingUrl, setTogglingUrl] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const visibleVerticalOptions = useMemo(() => {
    if (!isBusinessMode) return VERTICAL_OPTIONS;
    if (allowedVerticals === null) {
      return VERTICAL_OPTIONS.filter((opt) => opt.value === "all" || opt.value === "business");
    }
    const allowedSet = new Set(allowedVerticals.map((v) => v.toLowerCase()));
    return VERTICAL_OPTIONS.filter(
      (opt) => opt.value === "all" || opt.value === "custom" || allowedSet.has(opt.value)
    );
  }, [isBusinessMode, allowedVerticals]);

  const effectiveVertical = useMemo(
    () => (visibleVerticalOptions.some((opt) => opt.value === vertical) ? vertical : "all"),
    [visibleVerticalOptions, vertical]
  );

  // Analytics Dialog State
  const [analyticsTargetUrl, setAnalyticsTargetUrl] = useState<string | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<DetailAnalyticsData | null>(null);

  // SEO Setup Dialog State
  const [seoModalOpen, setSeoModalOpen] = useState(false);
  const [savingSeo, setSavingSeo] = useState(false);
  const [seoForm, setSeoForm] = useState({
    page_path: "",
    template_name: "",
    meta_title: "",
    meta_description: "",
    keywords: "",
    og_title: "",
    og_description: "",
    og_image: "",
    og_url: "",
    canonical_url: "",
    robots_directive: "index, follow",
    schema_markup_type: "WebPage",
    is_active: true,
  });

  // Content Popup Dialog State
  const [contentModalOpen, setContentModalOpen] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [contentForm, setContentForm] = useState({
    id: null as number | null,
    page_url: "",
    heading: "",
    content: "",
    is_active: true,
  });

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }, [accessToken]);

  const fetchLinks = useCallback(
    async (targetPage = page, signal?: AbortSignal, searchOverride?: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(targetPage));
        params.set("limit", String(PAGE_SIZE));
        if (effectiveVertical !== "all") params.set("vertical", effectiveVertical);
        if (kind !== "all") params.set("kind", kind);
        if (configured !== "all") params.set("configured", configured);
        const queryText = searchOverride !== undefined ? searchOverride.trim() : debouncedSearch;
        if (queryText) params.set("search", queryText);

        const res = await fetch(`/api/platformadmin/seo-links?${params.toString()}`, {
          headers: authHeaders(),
          cache: "no-store",
          signal,
        });
        const data = await res.json();
        if (signal?.aborted) return;
        if (data?.success) {
          if (typeof data.isBusinessMode === "boolean") {
            setIsBusinessMode(data.isBusinessMode);
          }
          if (Array.isArray(data.allowedVerticals)) {
            setAllowedVerticals(data.allowedVerticals);
          } else if (data.isBusinessMode === false) {
            setAllowedVerticals(null);
          }
          setItems(Array.isArray(data.items) ? data.items : []);
          if (data.summary) setSummary(data.summary);
          setPage(data.page || targetPage);
          setPageCount(data.pageCount || 1);
        } else {
          toast.error(data?.error || "Failed to load links");
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        toast.error("Network error while loading links");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [authHeaders, configured, debouncedSearch, effectiveVertical, kind, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchLinks(page, controller.signal);
    return () => controller.abort();
  }, [fetchLinks, page]);

  // Open Analytics Dialog
  const openAnalyticsDialog = async (url: string) => {
    setAnalyticsTargetUrl(url);
    setAnalyticsLoading(true);
    setAnalyticsData(null);
    try {
      const res = await fetch(`/api/platformadmin/seo-links?detailUrl=${encodeURIComponent(url)}`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const data = await res.json();
      if (data?.success) {
        setAnalyticsData(data);
      } else {
        toast.error(data?.error || "Failed to load URL analytics");
      }
    } catch {
      toast.error("Failed to fetch URL analytics");
    } finally {
      setAnalyticsLoading(false);
    }
  };

  // Open SEO Popup Dialog
  const openSeoDialog = (row: LinkRowItem | null, customUrl = "") => {
    const targetPath = row?.url || customUrl;
    const existing = row?.seo;
    const kwList = Array.isArray(existing?.keywords)
      ? existing.keywords.join(", ")
      : typeof existing?.keywords === "string"
      ? existing.keywords
      : "";

    setSeoForm({
      page_path: existing?.page_path || targetPath,
      template_name: existing?.template_name || row?.label || "",
      meta_title: existing?.meta_title || (row?.label ? `${row.label} | 143Panda` : ""),
      meta_description:
        existing?.meta_description ||
        (row?.label ? `Explore verified ${row.label} listings, pricing, contact info, and reviews.` : ""),
      keywords: kwList,
      og_title: existing?.og_title || existing?.meta_title || row?.label || "",
      og_description: existing?.og_description || existing?.meta_description || "",
      og_image: existing?.og_image || "",
      og_url: existing?.og_url || targetPath,
      canonical_url: existing?.canonical_url || targetPath,
      robots_directive: existing?.robots_directive || "index, follow",
      schema_markup_type: existing?.schema_markup_type || "CollectionPage",
      is_active: existing?.is_active !== undefined ? Boolean(existing.is_active) : true,
    });
    setSeoModalOpen(true);
  };

  const handleSaveSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seoForm.page_path.trim() || !seoForm.meta_title.trim()) {
      toast.error("Page URL and Meta Title are required.");
      return;
    }
    setSavingSeo(true);
    try {
      const res = await fetch("/api/admin/seo", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          page_path: seoForm.page_path.trim(),
          template_name: seoForm.template_name.trim(),
          page_type: "static",
          entity_type: "general",
          meta_title: seoForm.meta_title.trim(),
          meta_description: seoForm.meta_description.trim(),
          keywords: seoForm.keywords,
          og_title: seoForm.og_title.trim(),
          og_description: seoForm.og_description.trim(),
          og_image: seoForm.og_image.trim(),
          og_url: seoForm.og_url.trim(),
          canonical_url: seoForm.canonical_url.trim(),
          robots_directive: seoForm.robots_directive,
          schema_markup_type: seoForm.schema_markup_type,
          is_active: seoForm.is_active,
        }),
      });
      const data = await res.json();
      if (res.ok && (data?.success || data?.id || data?.tag)) {
        toast.success("SEO settings saved for link");
        setSeoModalOpen(false);
        fetchLinks(page);
      } else {
        toast.error(data?.error || "Failed to save SEO settings");
      }
    } catch {
      toast.error("Network error while saving SEO settings");
    } finally {
      setSavingSeo(false);
    }
  };

  // Open Text Content Popup Dialog
  const openContentDialog = (row: LinkRowItem | null, customUrl = "") => {
    const existing = row?.textContent;
    setContentForm({
      id: existing?.id || null,
      page_url: existing?.page_url || row?.url || customUrl,
      heading: existing?.heading || "",
      content: existing?.content || "",
      is_active: existing ? Boolean(existing.is_active) : true,
    });
    setContentModalOpen(true);
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentForm.page_url.trim() || !contentForm.content.trim()) {
      toast.error("Page URL and Text Content are required.");
      return;
    }
    setSavingContent(true);
    try {
      const res = await fetch("/api/platformadmin/seo-text-content", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          page_url: contentForm.page_url.trim(),
          heading: contentForm.heading.trim(),
          content: contentForm.content.trim(),
          is_active: contentForm.is_active,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        toast.success("Text content saved for URL");
        setContentModalOpen(false);
        fetchLinks(page);
      } else {
        toast.error(data?.error || "Failed to save text content");
      }
    } catch {
      toast.error("Network error while saving text content");
    } finally {
      setSavingContent(false);
    }
  };

  const handleDeleteContent = async () => {
    if (!contentForm.id) return;
    setSavingContent(true);
    try {
      const res = await fetch(`/api/platformadmin/seo-text-content?id=${contentForm.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        toast.success("Text content removed");
        setContentModalOpen(false);
        fetchLinks(page);
      } else {
        toast.error(data?.error || "Failed to delete text content");
      }
    } catch {
      toast.error("Failed to remove text content");
    } finally {
      setSavingContent(false);
    }
  };

  const handleToggleLinkActive = async (row: LinkRowItem) => {
    const nextActive = !row.isActive;
    setTogglingUrl(row.normalizedUrl);
    setItems((prev) =>
      prev.map((item) =>
        item.normalizedUrl === row.normalizedUrl ? { ...item, isActive: nextActive } : item
      )
    );
    try {
      const res = await fetch("/api/platformadmin/seo-links", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ url: row.url, is_active: nextActive }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        toast.success(nextActive ? "Link activated" : "Link set inactive");
      } else {
        setItems((prev) =>
          prev.map((item) =>
            item.normalizedUrl === row.normalizedUrl ? { ...item, isActive: row.isActive } : item
          )
        );
        toast.error(data?.error || "Failed to update link status");
      }
    } catch {
      setItems((prev) =>
        prev.map((item) =>
          item.normalizedUrl === row.normalizedUrl ? { ...item, isActive: row.isActive } : item
        )
      );
      toast.error("Network error while toggling link status");
    } finally {
      setTogglingUrl(null);
    }
  };

  const handleCopyUrl = (url: string) => {
    const full = typeof window !== "undefined" ? `${window.location.origin}${url}` : url;
    navigator.clipboard.writeText(full);
    toast.success("Copied URL to clipboard");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Link2 className="size-6 text-primary" />
            Links
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            View all SEO listing &amp; discovery URLs, inspect per-link Analytics (clicks, views, impressions), configure SEO tags, and manage bottom page Text Content.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openSeoDialog(null, "/")}
            className="gap-1.5 text-xs cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add Custom SEO URL
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => openContentDialog(null, "/courses-in-varanasi")}
            className="gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <FileText className="size-3.5" />
            Add Custom Text Content
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">Total Links</p>
            <p className="text-2xl font-black mt-1">{summary.totalLinks.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">Total Clicks</p>
            <p className="text-2xl font-black mt-1 text-blue-600">{summary.totalClicks.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">Total Views</p>
            <p className="text-2xl font-black mt-1 text-emerald-600">{summary.totalViews.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">Impressions</p>
            <p className="text-2xl font-black mt-1 text-amber-600">{summary.totalImpressions.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">SEO Set</p>
            <p className="text-2xl font-black mt-1">{summary.seoConfigured.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase">Content Set</p>
            <p className="text-2xl font-black mt-1">{summary.contentConfigured.toLocaleString()}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="size-3.5 text-muted-foreground absolute left-3 top-3" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search URLs, categories, locations..."
              className="pl-9 text-xs h-9"
            />
          </div>

          <Select
            value={effectiveVertical}
            onValueChange={(v) => {
              setVertical(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full lg:w-48 h-9 text-xs">
              <SelectValue placeholder="Listing Type" />
            </SelectTrigger>
            <SelectContent>
              {visibleVerticalOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={kind}
            onValueChange={(v) => {
              setKind(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full lg:w-48 h-9 text-xs">
              <SelectValue placeholder="URL Pattern" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Link Types</SelectItem>
              <SelectItem value="vertical" className="text-xs">Vertical Pages</SelectItem>
              <SelectItem value="listing" className="text-xs">Listing &amp; Detail Pages</SelectItem>
              <SelectItem value="category" className="text-xs">Category Pages</SelectItem>
              <SelectItem value="location" className="text-xs">Location Pages</SelectItem>
              <SelectItem value="category_location" className="text-xs">Category + Location</SelectItem>
              <SelectItem value="custom" className="text-xs">Custom URLs</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={configured}
            onValueChange={(v) => {
              setConfigured(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full lg:w-44 h-9 text-xs">
              <SelectValue placeholder="Config Filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Config States</SelectItem>
              <SelectItem value="active" className="text-xs">Active Links Only</SelectItem>
              <SelectItem value="inactive" className="text-xs">Inactive Links Only</SelectItem>
              <SelectItem value="seo" className="text-xs">Has SEO Setup</SelectItem>
              <SelectItem value="content" className="text-xs">Has Text Content</SelectItem>
              <SelectItem value="either" className="text-xs">SEO or Content Set</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDebouncedSearch(search.trim());
              fetchLinks(page, undefined, search);
            }}
            className="h-9 gap-1.5 text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </CardContent>
      </Card>

      {/* Links List */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading SEO links...
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-xs text-muted-foreground">
              No matching links found for the selected filters.
            </div>
          ) : (
            <div className="divide-y">
              {items.map((row) => (
                <div
                  key={row.normalizedUrl}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {/\[[^\]]+\]/.test(row.url) ? (
                        <span
                          title="Dynamic route template"
                          className="text-xs sm:text-sm font-bold text-foreground inline-flex items-center gap-1 break-all"
                        >
                          <span>{row.url}</span>
                        </span>
                      ) : (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs sm:text-sm font-bold text-primary hover:underline inline-flex items-center gap-1 break-all"
                        >
                          <span>{row.url}</span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(row.url)}
                        className="text-muted-foreground hover:text-foreground p-1 rounded cursor-pointer"
                        title="Copy Full URL"
                      >
                        <Copy className="size-3" />
                      </button>
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {row.verticalLabel}
                      </Badge>
                      {row.seo && (
                        <Badge className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                          <CheckCircle2 className="size-2.5 mr-1" />
                          SEO Set
                        </Badge>
                      )}
                      {row.textContent && (
                        <Badge className="text-[10px] bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30">
                          <FileText className="size-2.5 mr-1" />
                          Content Set
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground/80">{row.label}</span>
                      <span className="inline-flex items-center gap-1">
                        <MousePointerClick className="size-3 text-blue-500" />
                        {row.analytics.clicks} clicks
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="size-3 text-emerald-500" />
                        {row.analytics.views} views
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Layers className="size-3 text-amber-500" />
                        {row.analytics.impressions} impressions
                      </span>
                    </div>
                  </div>

                  {/* Active Toggle + 3 Action Buttons: Analytics | SEO | Content */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="flex items-center gap-2 pr-3 mr-1 border-r border-border/70 cursor-pointer select-none">
                      <Switch
                        checked={row.isActive}
                        disabled={togglingUrl === row.normalizedUrl}
                        onCheckedChange={() => handleToggleLinkActive(row)}
                        aria-label={`Toggle ${row.url} active`}
                      />
                      <span
                        className={`text-xs font-semibold w-14 ${
                          row.isActive ? "text-emerald-600" : "text-muted-foreground"
                        }`}
                      >
                        {row.isActive ? "Active" : "Inactive"}
                      </span>
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openAnalyticsDialog(row.url)}
                      className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <BarChart3 className="size-3.5 text-blue-600" />
                      Analytics
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openSeoDialog(row)}
                      className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Tags className="size-3.5 text-emerald-600" />
                      SEO
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openContentDialog(row)}
                      className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <FileText className="size-3.5 text-amber-600" />
                      Content
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination Footer */}
          {pageCount > 1 && (
            <div className="p-4 border-t flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {page} of {pageCount} ({summary.filteredLinks.toLocaleString()} links · {PAGE_SIZE} per page)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 text-xs cursor-pointer"
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  className="h-8 text-xs cursor-pointer"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ================= 1. ANALYTICS POPUP ================= */}
      <Dialog open={Boolean(analyticsTargetUrl)} onOpenChange={(open) => !open && setAnalyticsTargetUrl(null)}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <BarChart3 className="size-4 text-blue-600" />
              Link Analytics Overview
            </DialogTitle>
            <DialogDescription className="text-xs break-all">
              URL: <span className="font-semibold text-foreground">{analyticsTargetUrl}</span>
            </DialogDescription>
          </DialogHeader>

          {analyticsLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading clicks, views &amp; impressions...
            </div>
          ) : analyticsData ? (
            <div className="space-y-5">
              {/* Totals Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="rounded-xl border p-3 bg-muted/20">
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <MousePointerClick className="size-3 text-blue-600" /> Clicks
                  </div>
                  <div className="text-xl font-black mt-1">{analyticsData.summary.clicks}</div>
                </div>
                <div className="rounded-xl border p-3 bg-muted/20">
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Eye className="size-3 text-emerald-600" /> Views
                  </div>
                  <div className="text-xl font-black mt-1">{analyticsData.summary.views}</div>
                </div>
                <div className="rounded-xl border p-3 bg-muted/20">
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Layers className="size-3 text-amber-600" /> Impressions
                  </div>
                  <div className="text-xl font-black mt-1">{analyticsData.summary.impressions}</div>
                </div>
                <div className="rounded-xl border p-3 bg-muted/20">
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Search className="size-3 text-purple-600" /> Searches
                  </div>
                  <div className="text-xl font-black mt-1">{analyticsData.summary.searches}</div>
                </div>
                <div className="rounded-xl border p-3 bg-muted/20">
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Users className="size-3 text-indigo-600" /> Visitors
                  </div>
                  <div className="text-xl font-black mt-1">{analyticsData.summary.unique_visitors}</div>
                </div>
              </div>

              {/* Option Clicks & Top Locations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border p-4 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Option Clicks Breakdown
                  </h4>
                  {analyticsData.buttonClicks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No button click events recorded for this URL yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {analyticsData.buttonClicks.map((b) => (
                        <div key={b.button_name} className="flex items-center justify-between text-xs border-b last:border-b-0 pb-1.5 last:pb-0">
                          <span className="font-medium truncate pr-2">{b.button_name}</span>
                          <Badge variant="secondary" className="text-[10px] font-bold">{b.count}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border p-4 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3" /> Top Locations
                  </h4>
                  {analyticsData.locations.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No visitor location data recorded yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {analyticsData.locations.map((loc) => (
                        <div key={loc.location} className="flex items-center justify-between text-xs border-b last:border-b-0 pb-1.5 last:pb-0">
                          <span className="font-medium truncate pr-2">{loc.location}</span>
                          <Badge variant="secondary" className="text-[10px] font-bold">{loc.count}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Activity Events */}
              <div className="rounded-xl border p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Recent Clicks, Views &amp; Impressions
                </h4>
                {analyticsData.recentEvents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No analytics events recorded yet for this link.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y text-xs">
                    {analyticsData.recentEvents.map((ev) => (
                      <div key={ev.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="text-[10px] uppercase font-bold">
                            {ev.event_type}
                          </Badge>
                          <span className="font-medium truncate">
                            {ev.button_name || ev.keywords || ev.page_name || ev.page_url}
                          </span>
                          {ev.location && (
                            <span className="text-[11px] text-muted-foreground">({ev.location})</span>
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {new Date(ev.created_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ================= 2. SEO SETUP POPUP ================= */}
      <Dialog open={seoModalOpen} onOpenChange={setSeoModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Tags className="size-4 text-emerald-600" />
              Setup SEO Metadata
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure Meta Title, Description, Keywords, Open Graph tags, Canonical URL, Robots, and Schema Markup for this link.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSeo} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Page URL / Path *</Label>
                <Input
                  value={seoForm.page_path}
                  onChange={(e) => setSeoForm((p) => ({ ...p, page_path: e.target.value }))}
                  placeholder="/courses-in-varanasi"
                  className="text-xs h-9"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Page Name / Label</Label>
                <Input
                  value={seoForm.template_name}
                  onChange={(e) => setSeoForm((p) => ({ ...p, template_name: e.target.value }))}
                  placeholder="Courses in Varanasi"
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Meta Title *</Label>
              <Input
                value={seoForm.meta_title}
                onChange={(e) => setSeoForm((p) => ({ ...p, meta_title: e.target.value }))}
                placeholder="Top Verified Courses in Varanasi | 143Panda"
                className="text-xs h-9"
                required
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Meta Description</Label>
              <Textarea
                value={seoForm.meta_description}
                onChange={(e) => setSeoForm((p) => ({ ...p, meta_description: e.target.value }))}
                rows={3}
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Keywords (comma-separated)</Label>
              <Input
                value={seoForm.keywords}
                onChange={(e) => setSeoForm((p) => ({ ...p, keywords: e.target.value }))}
                placeholder="courses in varanasi, coaching centers, classes"
                className="text-xs h-9"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">OG Title</Label>
                <Input
                  value={seoForm.og_title}
                  onChange={(e) => setSeoForm((p) => ({ ...p, og_title: e.target.value }))}
                  className="text-xs h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Canonical URL</Label>
                <Input
                  value={seoForm.canonical_url}
                  onChange={(e) => setSeoForm((p) => ({ ...p, canonical_url: e.target.value }))}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">OG Description</Label>
              <Textarea
                value={seoForm.og_description}
                onChange={(e) => setSeoForm((p) => ({ ...p, og_description: e.target.value }))}
                rows={2}
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">OG Image URL</Label>
                <ImageUploadInput
                  value={seoForm.og_image}
                  onChange={(val) => setSeoForm((p) => ({ ...p, og_image: val }))}
                  placeholder="/images/og-cover.jpg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">OG URL</Label>
                <Input
                  value={seoForm.og_url}
                  onChange={(e) => setSeoForm((p) => ({ ...p, og_url: e.target.value }))}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Robots Directive</Label>
                <Select
                  value={seoForm.robots_directive}
                  onValueChange={(v) => setSeoForm((p) => ({ ...p, robots_directive: v }))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="index, follow" className="text-xs">index, follow</SelectItem>
                    <SelectItem value="noindex, follow" className="text-xs">noindex, follow</SelectItem>
                    <SelectItem value="index, nofollow" className="text-xs">index, nofollow</SelectItem>
                    <SelectItem value="noindex, nofollow" className="text-xs">noindex, nofollow</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Schema Markup Type</Label>
                <Select
                  value={seoForm.schema_markup_type}
                  onValueChange={(v) => setSeoForm((p) => ({ ...p, schema_markup_type: v }))}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CollectionPage" className="text-xs">CollectionPage</SelectItem>
                    <SelectItem value="WebPage" className="text-xs">WebPage</SelectItem>
                    <SelectItem value="LocalBusiness" className="text-xs">LocalBusiness</SelectItem>
                    <SelectItem value="EducationalOrganization" className="text-xs">EducationalOrganization</SelectItem>
                    <SelectItem value="Product" className="text-xs">Product</SelectItem>
                    <SelectItem value="Service" className="text-xs">Service</SelectItem>
                    <SelectItem value="Course" className="text-xs">Course</SelectItem>
                    <SelectItem value="JobPosting" className="text-xs">JobPosting</SelectItem>
                    <SelectItem value="Place" className="text-xs">Place</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Switch
                  checked={seoForm.is_active}
                  onCheckedChange={(v) => setSeoForm((p) => ({ ...p, is_active: v }))}
                />
                <span>Active SEO Override</span>
              </label>

              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setSeoModalOpen(false)} className="text-xs">
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingSeo} className="gap-1.5 text-xs font-semibold cursor-pointer">
                  {savingSeo && <Loader2 className="size-3.5 animate-spin" />}
                  Save SEO Tags
                </Button>
              </DialogFooter>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ================= 3. TEXT CONTENT POPUP ================= */}
      <Dialog open={contentModalOpen} onOpenChange={setContentModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FileText className="size-4 text-amber-600" />
              Page Text Content
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add or edit descriptive text content displayed directly below the Explore Locations links on this URL.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveContent} className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Page URL *</Label>
              <div className="relative">
                <Globe className="size-3.5 text-muted-foreground absolute left-3 top-3" />
                <Input
                  value={contentForm.page_url}
                  onChange={(e) => setContentForm((p) => ({ ...p, page_url: e.target.value }))}
                  placeholder="/courses-in-varanasi"
                  className="pl-9 text-xs h-9"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Section Heading (Optional)</Label>
              <Input
                value={contentForm.heading}
                onChange={(e) => setContentForm((p) => ({ ...p, heading: e.target.value }))}
                placeholder="e.g. Verified Courses & Institutes"
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Text Content *</Label>
              <Textarea
                value={contentForm.content}
                onChange={(e) => setContentForm((p) => ({ ...p, content: e.target.value }))}
                placeholder="Write descriptive text content for this listing page..."
                rows={6}
                className="text-xs leading-relaxed"
                required
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Switch
                  checked={contentForm.is_active}
                  onCheckedChange={(v) => setContentForm((p) => ({ ...p, is_active: v }))}
                />
                <span>Show on public page</span>
              </label>

              <div className="flex items-center gap-2">
                {contentForm.id && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={savingContent}
                    onClick={handleDeleteContent}
                    className="gap-1.5 text-xs text-destructive hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={() => setContentModalOpen(false)} className="text-xs">
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingContent} className="gap-1.5 text-xs font-semibold cursor-pointer">
                  {savingContent && <Loader2 className="size-3.5 animate-spin" />}
                  Save Content
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
