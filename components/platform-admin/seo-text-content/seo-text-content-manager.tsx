"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";

interface SeoTextContentItem {
  id: number;
  page_url: string;
  normalized_url: string;
  heading: string | null;
  content: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export function SeoTextContentManager() {
  const { accessToken } = useAuthStore();
  const [items, setItems] = useState<SeoTextContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  // Form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [heading, setHeading] = useState("");
  const [content, setContent] = useState("");
  const [isActive, setIsActive] = useState(true);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }, [accessToken]);

  const loadItems = useCallback(
    async (searchTerm = "") => {
      setLoading(true);
      try {
        const q = searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : "";
        const res = await fetch(`/api/platformadmin/seo-text-content${q}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        const data = await res.json();
        if (data?.success && Array.isArray(data.data)) {
          setItems(data.data);
        } else {
          toast.error(data?.error || "Failed to load text content entries");
        }
      } catch {
        toast.error("Failed to fetch SEO text contents");
      } finally {
        setLoading(false);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    let active = true;
    fetch("/api/platformadmin/seo-text-content", {
      headers: authHeaders(),
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.success && Array.isArray(data.data)) {
          setItems(data.data);
        }
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch SEO text contents");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authHeaders]);

  const resetForm = () => {
    setEditingId(null);
    setPageUrl("");
    setHeading("");
    setContent("");
    setIsActive(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pageUrl.trim() || !content.trim()) {
      toast.error("Please enter both Page URL and Text Content.");
      return;
    }

    setSaving(true);
    try {
      const method = editingId ? "PATCH" : "POST";
      const payload = editingId
        ? { id: editingId, page_url: pageUrl.trim(), heading: heading.trim(), content: content.trim(), is_active: isActive }
        : { page_url: pageUrl.trim(), heading: heading.trim(), content: content.trim(), is_active: isActive };

      const res = await fetch("/api/platformadmin/seo-text-content", {
        method,
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        toast.success(editingId ? "Text content updated successfully" : "Text content saved successfully");
        resetForm();
        loadItems(search);
      } else {
        toast.error(data?.error || "Failed to save text content");
      }
    } catch {
      toast.error("Network error while saving text content");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item: SeoTextContentItem) => {
    setEditingId(item.id);
    setPageUrl(item.page_url);
    setHeading(item.heading || "");
    setContent(item.content);
    setIsActive(item.is_active);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleToggleActive = async (item: SeoTextContentItem) => {
    try {
      const res = await fetch("/api/platformadmin/seo-text-content", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ id: item.id, is_active: !item.is_active }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setItems((prev) => prev.map((row) => (row.id === item.id ? data.data : row)));
        toast.success(!item.is_active ? "Text content activated" : "Text content paused");
      } else {
        toast.error(data?.error || "Failed to update status");
      }
    } catch {
      toast.error("Failed to toggle status");
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/platformadmin/seo-text-content?id=${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setItems((prev) => prev.filter((row) => row.id !== id));
        if (editingId === id) resetForm();
        toast.success("Text content deleted");
      } else {
        toast.error(data?.error || "Failed to delete entry");
      }
    } catch {
      toast.error("Failed to delete entry");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="size-6 text-primary" />
            Text Content
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Add custom SEO text content for any listing or category URL. It appears automatically below the locations section on that page.
          </p>
        </div>
        <Badge variant="outline" className="w-fit text-xs px-3 py-1 font-semibold gap-1.5">
          <CheckCircle2 className="size-3.5 text-emerald-600" />
          <span>{items.filter((i) => i.is_active).length} Active Pages</span>
        </Badge>
      </div>

      {/* Add / Edit Form Card */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Plus className="size-4 text-primary" />
            <span>{editingId ? "Edit Page Text Content" : "Add Text Content by Page URL"}</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Paste a full page URL (e.g. <code>http://localhost:3000/explore?type=course</code> or <code>/vehicles/in-varanasi</code>) and write the text content to display below the Explore Locations links.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="seo-page-url" className="text-xs font-semibold">
                  Page URL *
                </Label>
                <div className="relative">
                  <Globe className="size-3.5 text-muted-foreground absolute left-3 top-3" />
                  <Input
                    id="seo-page-url"
                    value={pageUrl}
                    onChange={(e) => setPageUrl(e.target.value)}
                    placeholder="e.g. /explore?type=course or /courses/in-varanasi"
                    className="pl-9 text-xs"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seo-text-heading" className="text-xs font-semibold">
                  Section Heading (Optional)
                </Label>
                <Input
                  id="seo-text-heading"
                  value={heading}
                  onChange={(e) => setHeading(e.target.value)}
                  placeholder="e.g. Best Verified Courses in India"
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="seo-text-content" className="text-xs font-semibold">
                Text Content *
              </Label>
              <Textarea
                id="seo-text-content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write descriptive SEO paragraphs, local insights, or highlights for this page..."
                rows={5}
                className="text-xs leading-relaxed"
                required
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Switch checked={isActive} onCheckedChange={setIsActive} />
                <span>Show on public page</span>
              </label>

              <div className="flex items-center gap-2">
                {editingId && (
                  <Button type="button" variant="outline" size="sm" onClick={resetForm} className="gap-1.5 text-xs cursor-pointer">
                    <X className="size-3.5" />
                    Cancel Edit
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={saving} className="gap-1.5 text-xs font-semibold cursor-pointer">
                  {saving && <Loader2 className="size-3.5 animate-spin" />}
                  {editingId ? "Update Text Content" : "Save Text Content"}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Saved Entries Table */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold">Configured URL Text Content</CardTitle>
              <CardDescription className="text-xs">
                Manage existing page URL mappings and edit or toggle visibility anytime.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-72">
              <div className="relative flex-1">
                <Search className="size-3.5 text-muted-foreground absolute left-3 top-2.5" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") loadItems(search);
                  }}
                  placeholder="Search URL or text..."
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => loadItems(search)} className="h-8 text-xs cursor-pointer">
                Filter
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 flex items-center justify-center text-muted-foreground text-xs gap-2">
              <Loader2 className="size-4 animate-spin" />
              Loading entries...
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground text-xs border rounded-xl bg-muted/20">
              No text content added yet. Use the form above to add content for any page URL.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 bg-card"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={item.normalized_url}
                        target="_blank"
                        className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 break-all"
                      >
                        <span>{item.normalized_url}</span>
                        <ExternalLink className="size-3 shrink-0" />
                      </Link>
                      <Badge variant={item.is_active ? "default" : "secondary"} className="text-[10px]">
                        {item.is_active ? "Active" : "Paused"}
                      </Badge>
                    </div>
                    {item.heading && (
                      <p className="text-xs font-semibold text-foreground">{item.heading}</p>
                    )}
                    <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line">
                      {item.content}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Switch
                      checked={item.is_active}
                      onCheckedChange={() => handleToggleActive(item)}
                      aria-label="Toggle active"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8 cursor-pointer"
                      onClick={() => handleEdit(item)}
                      title="Edit"
                    >
                      <Edit3 className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8 text-destructive hover:text-destructive cursor-pointer"
                      onClick={() => handleDelete(item.id)}
                      title="Delete"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
