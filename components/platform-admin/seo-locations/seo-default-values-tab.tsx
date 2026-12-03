"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Loader2,
  Lock,
  MapPin,
  Save,
  SearchCheck,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { isPlatformAdminUser } from "@/lib/auth/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ImageUploadInput } from "@/components/shared/image-upload-input";
import type { PreferredDomainMode } from "@/lib/db/seo-defaults";

interface SeoDefaultsFormState {
  google_analytics_tag: string;
  search_console_tag: string;
  bing_webmaster_tag: string;
  google_business_profile_url: string;
  favicon_url: string;
  sitemap_url: string;
  sitemap_xml: string;
  sitemap_filename: string;
  robots_txt_content: string;
  robots_filename: string;
  force_https: boolean;
  preferred_domain: PreferredDomainMode;
}

const INITIAL_FORM: SeoDefaultsFormState = {
  google_analytics_tag: "",
  search_console_tag: "",
  bing_webmaster_tag: "",
  google_business_profile_url: "",
  favicon_url: "",
  sitemap_url: "",
  sitemap_xml: "",
  sitemap_filename: "",
  robots_txt_content: "",
  robots_filename: "",
  force_https: false,
  preferred_domain: "default",
};

const DEFAULT_ROBOTS_TEMPLATE = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /workspace/
Disallow: /admin/
Disallow: /platformadmin/

Sitemap: /sitemap.xml`;

function parseGaPreview(raw: string): string {
  const m = raw.match(/\b(G-[A-Z0-9]+|GT-[A-Z0-9]+|AW-[A-Z0-9]+|UA-\d+-\d+)\b/i);
  return m?.[1] ? m[1].toUpperCase() : !raw.trim().startsWith("<") ? raw.trim() : "";
}

function parseMetaContentPreview(raw: string): string {
  const m = raw.match(/content\s*=\s*["']([^"']+)["']/i);
  return m?.[1] ? m[1].trim() : !raw.trim().startsWith("<") ? raw.trim() : "";
}

export function SeoDefaultValuesTab() {
  const { user, accessToken } = useAuthStore();
  const isPlatformAdmin = isPlatformAdminUser(user);
  const [form, setForm] = useState<SeoDefaultsFormState>(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scopeMeta, setScopeMeta] = useState<{
    isBusinessMode: boolean;
    businessId: number | null;
    businessName: string | null;
    scopeKey: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/platformadmin/seo-defaults", {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      credentials: "include",
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (ok && json?.success && json.data) {
          const d = json.data;
          setForm({
            google_analytics_tag: d.google_analytics_tag || "",
            search_console_tag: d.search_console_tag || "",
            bing_webmaster_tag: d.bing_webmaster_tag || "",
            google_business_profile_url: d.google_business_profile_url || "",
            favicon_url: d.favicon_url || "",
            sitemap_url: d.sitemap_url || "",
            sitemap_xml: d.sitemap_xml || "",
            sitemap_filename: d.sitemap_filename || "",
            robots_txt_content: d.robots_txt_content || "",
            robots_filename: d.robots_filename || "",
            force_https: Boolean(d.force_https),
            preferred_domain: d.preferred_domain || "default",
          });
          if (json.scope) setScopeMeta(json.scope);
        } else {
          toast.error(json?.error || "Failed to load SEO default values");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Network error loading SEO defaults");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, user?.id]);

  const handleFileUpload = (
    file: File | undefined,
    kind: "sitemap" | "robots",
  ) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be under 5MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (kind === "sitemap") {
        if (!text.includes("<urlset") && !text.includes("<sitemapindex")) {
          toast.error("Invalid sitemap XML: must contain <urlset> or <sitemapindex>");
          return;
        }
        setForm((prev) => ({
          ...prev,
          sitemap_xml: text,
          sitemap_filename: file.name,
        }));
        toast.success(`Loaded ${file.name} (${text.length.toLocaleString()} chars)`);
      } else {
        setForm((prev) => ({
          ...prev,
          robots_txt_content: text,
          robots_filename: file.name,
        }));
        toast.success(`Loaded ${file.name} (${text.length.toLocaleString()} chars)`);
      }
    };
    reader.onerror = () => {
      toast.error(`Failed to read ${file.name}`);
    };
    reader.readAsText(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/platformadmin/seo-defaults", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        if (json.scope) setScopeMeta(json.scope);
        toast.success(json.message || "SEO default values saved");
      } else {
        toast.error(json?.error || "Failed to save SEO default values");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Network error saving SEO defaults");
    } finally {
      setSaving(false);
    }
  };

  const gaPreview = parseGaPreview(form.google_analytics_tag);
  const gscPreview = parseMetaContentPreview(form.search_console_tag);
  const bingPreview = parseMetaContentPreview(form.bing_webmaster_tag);

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
        <Loader2 className="size-6 animate-spin text-primary" />
        <span>Loading SEO Default Values...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Scope Status Banner */}
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] font-extrabold uppercase bg-background">
              {scopeMeta?.isBusinessMode && !isPlatformAdmin
                ? `Business Mode • ID #${scopeMeta.businessId}`
                : "Platform Admin Mode • Global"}
            </Badge>
            {scopeMeta?.isBusinessMode && !isPlatformAdmin && scopeMeta?.businessName && (
              <span className="text-xs font-bold text-foreground">{scopeMeta.businessName}</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Configure sitewide Google Analytics, Search Console, Bing Webmaster verification tags, Google Business Profile, favicon, HTTPS &amp; www domain rules, sitemap, and robots.txt.
          </p>
        </div>

        <Button
          type="submit"
          disabled={saving}
          className="rounded-xl font-bold text-xs px-5 gap-1.5 shrink-0 cursor-pointer"
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
          <span>{saving ? "Saving..." : "Save Default Values"}</span>
        </Button>
      </div>

      {/* 1. Analytics & Webmaster Verification Tags */}
      <Card className="rounded-2xl border shadow-xs bg-card">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <SearchCheck className="size-4 text-primary" />
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Analytics, Webmaster &amp; Business Verification Tags
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Paste Measurement ID / verification tokens or full HTML meta/script tags — values are extracted and applied automatically.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Google Analytics Tag */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ga-tag" className="text-xs font-bold">
                  Google Analytics Tag (GA4)
                </Label>
                {gaPreview && (
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    ID: {gaPreview}
                  </Badge>
                )}
              </div>
              <Textarea
                id="ga-tag"
                rows={3}
                value={form.google_analytics_tag}
                onChange={(e) => setForm((p) => ({ ...p, google_analytics_tag: e.target.value }))}
                placeholder="G-XXXXXXXXXX or paste full Google tag (<script async src=...>) snippet"
                className="text-xs font-mono rounded-xl"
              />
            </div>

            {/* Google Search Console Tag */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="gsc-tag" className="text-xs font-bold">
                  Google Search Console Tag
                </Label>
                {gscPreview && (
                  <Badge variant="secondary" className="text-[10px] font-mono max-w-[180px] truncate">
                    token: {gscPreview}
                  </Badge>
                )}
              </div>
              <Textarea
                id="gsc-tag"
                rows={3}
                value={form.search_console_tag}
                onChange={(e) => setForm((p) => ({ ...p, search_console_tag: e.target.value }))}
                placeholder='<meta name="google-site-verification" content="your-token" /> or verification token'
                className="text-xs font-mono rounded-xl"
              />
            </div>

            {/* Bing Webmaster Tools */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="bing-tag" className="text-xs font-bold">
                  Bing Webmaster Tools Tag
                </Label>
                {bingPreview && (
                  <Badge variant="secondary" className="text-[10px] font-mono max-w-[180px] truncate">
                    msvalidate.01: {bingPreview}
                  </Badge>
                )}
              </div>
              <Input
                id="bing-tag"
                value={form.bing_webmaster_tag}
                onChange={(e) => setForm((p) => ({ ...p, bing_webmaster_tag: e.target.value }))}
                placeholder='<meta name="msvalidate.01" content="..." /> or token'
                className="h-10 text-xs font-mono rounded-xl"
              />
            </div>

            {/* Google Business Profile */}
            <div className="space-y-1.5">
              <Label htmlFor="gbp-url" className="text-xs font-bold flex items-center gap-1.5">
                <MapPin className="size-3.5 text-primary" />
                <span>Google Business Profile URL</span>
              </Label>
              <Input
                id="gbp-url"
                value={form.google_business_profile_url}
                onChange={(e) => setForm((p) => ({ ...p, google_business_profile_url: e.target.value }))}
                placeholder="https://g.page/r/... or https://maps.google.com/?cid=..."
                className="h-10 text-xs rounded-xl"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Domain, HTTPS & Favicon Settings */}
      <Card className="rounded-2xl border shadow-xs bg-card">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <ShieldCheck className="size-4 text-primary" />
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Security, Preferred Domain (www) &amp; Favicon Icon
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Control HTTPS enforcement, canonical www domain preference, and your browser tab favicon icon.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Favicon Upload */}
            <div className="space-y-2">
              <ImageUploadInput
                value={form.favicon_url}
                onChange={(url) => setForm((p) => ({ ...p, favicon_url: url }))}
                label="Favicon Icon (.ico, .png, .svg)"
                helperText="Recommended: 32x32 or 64x64 square icon"
                placeholder="https://.../favicon.ico"
                folder="seo-favicon"
              />
            </div>

            {/* Force HTTPS + Preferred Domain */}
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="force-https" className="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <Lock className="size-3.5 text-emerald-600" />
                    <span>Force HTTPS</span>
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically redirect insecure http:// traffic to https:// on production domains.
                  </p>
                </div>
                <Switch
                  id="force-https"
                  checked={form.force_https}
                  onCheckedChange={(checked) => setForm((p) => ({ ...p, force_https: checked }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="preferred-domain" className="text-xs font-bold flex items-center gap-1.5">
                  <Globe className="size-3.5 text-primary" />
                  <span>One Preferred Domain (www)</span>
                </Label>
                <select
                  id="preferred-domain"
                  value={form.preferred_domain}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      preferred_domain: e.target.value as PreferredDomainMode,
                    }))
                  }
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 cursor-pointer"
                >
                  <option value="default">Default (No Automatic Domain Redirect)</option>
                  <option value="www">Prefer www (Redirect non-www to www.yourdomain.com)</option>
                  <option value="non-www">Prefer non-www (Redirect www to apex domain)</option>
                </select>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Sitemap XML & robots.txt Upload */}
      <Card className="rounded-2xl border shadow-xs bg-card">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <FileCode2 className="size-4 text-primary" />
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Sitemap XML &amp; robots.txt Upload
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Upload or edit custom sitemap.xml and robots.txt files served directly at /sitemap.xml and /robots.txt.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Sitemap Upload */}
            <div className="space-y-3 p-4 rounded-xl border border-border/80 bg-muted/10">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label className="text-xs font-bold flex items-center gap-1.5">
                  <FileCode2 className="size-3.5 text-primary" />
                  <span>Sitemap Upload (sitemap.xml)</span>
                </Label>
                <div className="flex items-center gap-2">
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                  >
                    <span>View /sitemap.xml</span>
                    <ExternalLink className="size-3" />
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 text-xs font-bold text-primary cursor-pointer transition-colors">
                  <Upload className="size-3.5" />
                  <span>Upload sitemap.xml</span>
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      handleFileUpload(e.target.files?.[0], "sitemap");
                      e.target.value = "";
                    }}
                  />
                </label>

                {form.sitemap_xml && (
                  <>
                    <Badge variant="outline" className="text-[10px] font-semibold gap-1">
                      <CheckCircle2 className="size-3 text-emerald-600" />
                      <span>{form.sitemap_filename || "sitemap.xml"}</span>
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setForm((p) => ({ ...p, sitemap_xml: "", sitemap_filename: "" }))
                      }
                      className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-500/10"
                    >
                      <Trash2 className="size-3 mr-1" /> Clear
                    </Button>
                  </>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="sitemap-url" className="text-[11px] font-semibold text-muted-foreground">
                  Or External Sitemap URL (optional)
                </Label>
                <Input
                  id="sitemap-url"
                  value={form.sitemap_url}
                  onChange={(e) => setForm((p) => ({ ...p, sitemap_url: e.target.value }))}
                  placeholder="https://yourdomain.com/sitemap.xml"
                  className="h-9 text-xs rounded-xl bg-background"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="sitemap-xml-editor" className="text-[11px] font-semibold text-muted-foreground">
                  Uploaded Sitemap XML Content (leave blank for auto-generated sitemap)
                </Label>
                <Textarea
                  id="sitemap-xml-editor"
                  rows={6}
                  value={form.sitemap_xml}
                  onChange={(e) => setForm((p) => ({ ...p, sitemap_xml: e.target.value }))}
                  placeholder='<?xml version="1.0" encoding="UTF-8"?>...'
                  className="text-[11px] font-mono rounded-xl bg-background"
                />
              </div>
            </div>

            {/* robots.txt Upload */}
            <div className="space-y-3 p-4 rounded-xl border border-border/80 bg-muted/10">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label className="text-xs font-bold flex items-center gap-1.5">
                  <FileText className="size-3.5 text-primary" />
                  <span>robots.txt Upload &amp; Editor</span>
                </Label>
                <div className="flex items-center gap-2">
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                  >
                    <span>View /robots.txt</span>
                    <ExternalLink className="size-3" />
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 text-xs font-bold text-primary cursor-pointer transition-colors">
                  <Upload className="size-3.5" />
                  <span>Upload robots.txt</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      handleFileUpload(e.target.files?.[0], "robots");
                      e.target.value = "";
                    }}
                  />
                </label>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      robots_txt_content: DEFAULT_ROBOTS_TEMPLATE,
                      robots_filename: "robots.txt",
                    }))
                  }
                  className="h-8 text-[11px] font-semibold rounded-xl"
                >
                  Use Default Template
                </Button>

                {form.robots_txt_content && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setForm((p) => ({ ...p, robots_txt_content: "", robots_filename: "" }))
                    }
                    className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-500/10"
                  >
                    <Trash2 className="size-3 mr-1" /> Clear
                  </Button>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="robots-editor" className="text-[11px] font-semibold text-muted-foreground">
                  robots.txt Directives
                </Label>
                <Textarea
                  id="robots-editor"
                  rows={9}
                  value={form.robots_txt_content}
                  onChange={(e) => setForm((p) => ({ ...p, robots_txt_content: e.target.value }))}
                  placeholder={DEFAULT_ROBOTS_TEMPLATE}
                  className="text-[11px] font-mono rounded-xl bg-background"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={saving}
          className="rounded-xl font-bold text-xs px-6 h-10 gap-2 cursor-pointer shadow-sm"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          <span>{saving ? "Saving SEO Default Values..." : "Save SEO Default Values"}</span>
        </Button>
      </div>
    </form>
  );
}
