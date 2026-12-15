"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ALL_SCHEMA_PAGE_TYPES,
  type SchemaAuditUrlReport,
  type SeoSchemaPageType,
  type SeoSchemaSettings,
} from "@/lib/seo/schema/types";

const SCHEMA_SUBTYPE_CHOICES = [
  "LocalBusiness",
  "Restaurant",
  "CafeOrCoffeeShop",
  "FastFoodRestaurant",
  "Bakery",
  "BarOrPub",
  "Hotel",
  "LodgingBusiness",
  "Resort",
  "Hostel",
  "BedAndBreakfast",
  "Campground",
  "Hospital",
  "Dentist",
  "MedicalClinic",
  "Pharmacy",
  "VeterinaryCare",
  "School",
  "CollegeOrUniversity",
  "EducationalOrganization",
  "RealEstateAgent",
  "AutoDealer",
  "AutoRepair",
  "TravelAgency",
  "SportsActivityLocation",
  "ExerciseGym",
  "BeautySalon",
  "HairSalon",
  "DaySpa",
  "BankOrCreditUnion",
  "InsuranceAgency",
  "AccountingService",
  "LegalService",
  "ProfessionalService",
  "Store",
  "OnlineStore",
  "TouristAttraction",
  "EventVenue",
];

export function SeoSchemaManager() {
  const { accessToken } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [settings, setSettings] = useState<SeoSchemaSettings | null>(null);
  const [businessCategories, setBusinessCategories] = useState<Array<{ id: number; name: string; slug: string }>>([]);
  const [defaultCategoryMap, setDefaultCategoryMap] = useState<Record<string, string>>({});

  // Manual URL Override Form
  const [overridePath, setOverridePath] = useState("");
  const [overrideType, setOverrideType] = useState("");
  const [overrideDisabled, setOverrideDisabled] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");

  // Live JSON-LD Validator Playground
  const [testJson, setTestJson] = useState(
    JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "Product",
        name: "Sample Business Item",
        image: ["https://www.143panda.com/favicon.ico"],
        offers: {
          "@type": "Offer",
          price: 999,
          priceCurrency: "INR",
          availability: "https://schema.org/InStock",
        },
      },
      null,
      2
    )
  );
  const [testResult, setTestResult] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "valid" | "warning" | "error" | "disabled">("all");

  const authHeaders = useMemo(
    (): Record<string, string> =>
      accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    [accessToken]
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/platformadmin/seo-schema", {
        headers: authHeaders,
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load schema config");
      setSettings(json.data);
      setBusinessCategories(json.businessCategories || []);
      setDefaultCategoryMap(json.defaultCategoryMap || {});
    } catch (err: any) {
      toast.error(err.message || "Failed to load schema manager");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (accessToken) void fetchData();
  }, [accessToken, fetchData]);

  const handleSave = async (nextSettings: SeoSchemaSettings) => {
    setSaving(true);
    try {
      const res = await fetch("/api/platformadmin/seo-schema", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(nextSettings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save schema settings");
      setSettings(json.data);
      toast.success("Structured data configuration saved");
    } catch (err: any) {
      toast.error(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleRunAudit = async () => {
    setAuditing(true);
    try {
      const res = await fetch("/api/platformadmin/seo-schema", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ action: "run_audit" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Audit failed");
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              last_validated_at: json.last_validated_at,
              validation_summary: json.summary,
            }
          : prev
      );
      toast.success(`Audited ${json.summary?.total_checked || 0} live URLs`);
    } catch (err: any) {
      toast.error(err.message || "Audit failed");
    } finally {
      setAuditing(false);
    }
  };

  const handleValidatePlayground = async () => {
    try {
      const res = await fetch("/api/platformadmin/seo-schema", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ action: "validate_jsonld", payload: testJson }),
      });
      const json = await res.json();
      setTestResult(json.validation);
    } catch {
      toast.error("Failed to run validator");
    }
  };

  const togglePageType = (key: SeoSchemaPageType, enabled: boolean) => {
    if (!settings) return;
    setSettings({
      ...settings,
      enabled_page_types: {
        ...settings.enabled_page_types,
        [key]: enabled,
      },
    });
  };

  const handleAddOverride = () => {
    if (!settings) return;
    const clean = overridePath.trim();
    if (!clean.startsWith("/")) {
      toast.error("URL path must start with '/' (e.g. /business/my-store)");
      return;
    }
    if (overrideType && !/^[A-Z][A-Za-z0-9]+$/.test(overrideType.trim())) {
      toast.error("Schema.org @type must be PascalCase (e.g. Restaurant)");
      return;
    }
    const nextOverrides = {
      ...settings.url_overrides,
      [clean]: {
        disabled: overrideDisabled,
        schema_type: overrideType.trim() || undefined,
        note: overrideNote.trim() || undefined,
        updated_at: new Date().toISOString(),
      },
    };
    const next = { ...settings, url_overrides: nextOverrides };
    setSettings(next);
    setOverridePath("");
    setOverrideType("");
    setOverrideDisabled(false);
    setOverrideNote("");
    void handleSave(next);
  };

  const filteredAuditItems: SchemaAuditUrlReport[] = useMemo(() => {
    const list = settings?.validation_summary?.items || [];
    if (statusFilter === "all") return list;
    return list.filter((i) => i.status === statusFilter);
  }, [settings?.validation_summary?.items, statusFilter]);

  if (loading || !settings) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[360px] text-muted-foreground gap-2">
        <Loader2 className="size-5 animate-spin" />
        Loading Structured Data & Schema Engine...
      </div>
    );
  }

  const summary = settings.validation_summary;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Code2 className="size-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">
              Structured Data & Schema.org Engine
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Control JSON-LD structured data per vertical, category-to-Schema mappings, Google review eligibility policy, and live validation across www.143panda.com.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="outline"
            onClick={handleRunAudit}
            disabled={auditing}
            className="gap-2"
          >
            {auditing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            Run Site Schema Audit
          </Button>
          <Button
            onClick={() => handleSave(settings)}
            disabled={saving}
            className="gap-2"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save Configuration
          </Button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground font-medium">Enabled Templates</p>
            <p className="text-2xl font-bold mt-1">
              {Object.values(settings.enabled_page_types).filter(Boolean).length} /{" "}
              {ALL_SCHEMA_PAGE_TYPES.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground font-medium">Last Audit Checked</p>
            <p className="text-2xl font-bold mt-1">{summary?.total_checked ?? 0}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              {settings.last_validated_at
                ? new Date(settings.last_validated_at).toLocaleString()
                : "Not audited yet"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-emerald-600 font-medium">Valid Schemas</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {summary?.valid_count ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-amber-600 font-medium">Warnings (Optional)</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">
              {summary?.warning_count ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-destructive font-medium">Errors (Missing Req.)</p>
            <p className="text-2xl font-bold text-destructive mt-1">
              {summary?.error_count ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Global Policy Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="size-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">
                Enforce Google Self-Serving Review Restrictions
              </p>
              <p className="text-xs text-muted-foreground">
                Suppresses direct Review/AggregateRating snippets on LocalBusiness/Organization profiles while keeping valid DB reviews on Products, Courses, and Services.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">Currency</Label>
              <Input
                value={settings.default_currency}
                onChange={(e) =>
                  setSettings({ ...settings, default_currency: e.target.value.toUpperCase() })
                }
                className="w-20 h-8 text-xs font-mono"
              />
            </div>
            <Switch
              checked={settings.enforce_google_review_policy}
              onCheckedChange={(checked) =>
                setSettings({ ...settings, enforce_google_review_policy: checked })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="page-types" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="page-types">Page Type Switches</TabsTrigger>
          <TabsTrigger value="categories">Category → Schema Mapping</TabsTrigger>
          <TabsTrigger value="audit">Audit & Validation Report</TabsTrigger>
          <TabsTrigger value="overrides">Manual URL Overrides</TabsTrigger>
          <TabsTrigger value="validator">Live JSON-LD Validator</TabsTrigger>
        </TabsList>

        {/* Tab 1: Enable/Disable per page type */}
        <TabsContent value="page-types">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Structured Data by Page Type</CardTitle>
              <CardDescription>
                Enable or disable JSON-LD output per vertical. BreadcrumbList and WebPage align automatically with active canonical URLs.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {ALL_SCHEMA_PAGE_TYPES.map((item) => {
                const enabled = settings.enabled_page_types[item.key] !== false;
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border p-3.5 flex items-start justify-between gap-3 bg-card"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold">{item.label}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {item.gscGroup}
                        </Badge>
                      </div>
                      <p className="text-[11px] font-mono text-primary">
                        {item.primarySchema}
                      </p>
                      <p className="text-xs text-muted-foreground leading-snug">
                        {item.description}
                      </p>
                    </div>
                    <Switch
                      checked={enabled}
                      onCheckedChange={(checked) => togglePageType(item.key, checked)}
                    />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Category -> Schema Mapping */}
        <TabsContent value="categories">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Business Category → Schema.org Subtype Mapping
              </CardTitle>
              <CardDescription>
                Businesses automatically inherit specific Schema.org types from their subcategory/category, or you can override any root business category below.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {businessCategories.map((cat) => {
                const slugKey = (cat.slug || "").toLowerCase();
                const currentOverride = settings.category_schema_overrides[slugKey] || "";
                const defaultType = defaultCategoryMap[slugKey] || "LocalBusiness";
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{cat.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Default: <span className="font-mono text-foreground">{defaultType}</span>
                      </p>
                    </div>
                    <Select
                      value={currentOverride || "__default__"}
                      onValueChange={(val) => {
                        const nextMap = { ...settings.category_schema_overrides };
                        if (val === "__default__") {
                          delete nextMap[slugKey];
                        } else {
                          nextMap[slugKey] = val;
                        }
                        setSettings({
                          ...settings,
                          category_schema_overrides: nextMap,
                        });
                      }}
                    >
                      <SelectTrigger className="w-52 h-8 text-xs">
                        <SelectValue placeholder="Use Default" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__default__">
                          Auto ({defaultType})
                        </SelectItem>
                        {SCHEMA_SUBTYPE_CHOICES.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Validation Report */}
        <TabsContent value="audit">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Site Structured Data Health & Missing Fields Report
                </CardTitle>
                <CardDescription>
                  Audits live PostgreSQL records across Businesses, Products, Services, Stays, Properties, Events, Vehicles, Dishes, Jobs, Courses, and Blogs.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={statusFilter}
                  onValueChange={(v: any) => setStatusFilter(v)}
                >
                  <SelectTrigger className="w-36 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="valid">Valid</SelectItem>
                    <SelectItem value="warning">Warnings</SelectItem>
                    <SelectItem value="error">Errors</SelectItem>
                    <SelectItem value="disabled">Disabled</SelectItem>
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" onClick={handleRunAudit} disabled={auditing}>
                  <RefreshCw className={`size-3.5 mr-1 ${auditing ? "animate-spin" : ""}`} />
                  Re-Audit
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {filteredAuditItems.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground border rounded-xl">
                  Click &ldquo;Run Site Schema Audit&rdquo; to inspect live URLs and detect missing required properties.
                </div>
              ) : (
                filteredAuditItems.map((row) => (
                  <div
                    key={row.id}
                    className="rounded-xl border p-3.5 flex flex-col md:flex-row md:items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {row.status === "valid" && (
                          <Badge className="bg-emerald-600 text-white text-[10px]">
                            <CheckCircle2 className="size-3 mr-1" /> Valid
                          </Badge>
                        )}
                        {row.status === "warning" && (
                          <Badge className="bg-amber-500 text-white text-[10px]">
                            <AlertTriangle className="size-3 mr-1" /> Warning
                          </Badge>
                        )}
                        {row.status === "error" && (
                          <Badge variant="destructive" className="text-[10px]">
                            <XCircle className="size-3 mr-1" /> Error
                          </Badge>
                        )}
                        {row.status === "disabled" && (
                          <Badge variant="secondary" className="text-[10px]">
                            Disabled
                          </Badge>
                        )}
                        <span className="font-semibold text-sm">{row.entityName}</span>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {row.schemaTypes.join(", ") || "none"}
                        </Badge>
                      </div>
                      <p className="text-xs font-mono text-muted-foreground truncate">
                        {row.url}
                      </p>
                      {row.missingRequired.length > 0 && (
                        <ul className="text-xs text-destructive list-disc pl-4 pt-1">
                          {row.missingRequired.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      )}
                      {row.warnings.length > 0 && (
                        <ul className="text-xs text-amber-700 dark:text-amber-400 list-disc pl-4 pt-1">
                          {row.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(
                          `https://www.143panda.com${row.url}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium"
                      >
                        Rich Results Test <ExternalLink className="size-3" />
                      </a>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Manual URL Overrides */}
        <TabsContent value="overrides">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Exceptional Per-URL Manual Schema Overrides
              </CardTitle>
              <CardDescription>
                Override the detected Schema.org type or disable schema for an exceptional path. All overrides are still checked against Google eligibility rules.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end border p-4 rounded-xl bg-muted/30">
                <div>
                  <Label className="text-xs">Relative URL Path</Label>
                  <Input
                    value={overridePath}
                    onChange={(e) => setOverridePath(e.target.value)}
                    placeholder="/business/143gb"
                    className="h-9 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Schema.org @type (optional)</Label>
                  <Input
                    value={overrideType}
                    onChange={(e) => setOverrideType(e.target.value)}
                    placeholder="ProfessionalService"
                    className="h-9 text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Reason / Note</Label>
                  <Input
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                    placeholder="Verified agency subtype"
                    className="h-9 text-xs mt-1"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <Switch
                      checked={overrideDisabled}
                      onCheckedChange={setOverrideDisabled}
                    />
                    <span className="text-xs">Disable</span>
                  </div>
                  <Button size="sm" onClick={handleAddOverride} className="gap-1">
                    <Plus className="size-3.5" /> Add
                  </Button>
                </div>
              </div>

              {Object.entries(settings.url_overrides).length === 0 ? (
                <p className="text-xs text-muted-foreground">No per-URL overrides configured.</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(settings.url_overrides).map(([path, ov]) => (
                    <div
                      key={path}
                      className="flex items-center justify-between border rounded-xl p-3 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold">{path}</span>
                        {ov.disabled ? (
                          <Badge variant="destructive" className="ml-2 text-[10px]">
                            Disabled
                          </Badge>
                        ) : ov.schema_type ? (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            @type: {ov.schema_type}
                          </Badge>
                        ) : null}
                        {ov.note && (
                          <span className="ml-2 text-muted-foreground">— {ov.note}</span>
                        )}
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          const nextOv = { ...settings.url_overrides };
                          delete nextOv[path];
                          const next = { ...settings, url_overrides: nextOv };
                          setSettings(next);
                          void handleSave(next);
                        }}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Ad-hoc Validator Playground */}
        <TabsContent value="validator">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">JSON-LD Google Required Fields Validator</CardTitle>
              <CardDescription>
                Paste any Schema.org JSON-LD snippet to verify JSON syntax, duplicate @ids, and Google required fields locally.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={12}
                value={testJson}
                onChange={(e) => setTestJson(e.target.value)}
                className="font-mono text-xs"
              />
              <Button onClick={handleValidatePlayground} className="gap-2">
                <CheckCircle2 className="size-4" /> Validate JSON-LD
              </Button>
              {testResult && (
                <div className="border rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    {testResult.valid ? (
                      <Badge className="bg-emerald-600 text-white">Valid Schema</Badge>
                    ) : (
                      <Badge variant="destructive">Invalid / Missing Required Fields</Badge>
                    )}
                    <span className="font-mono text-muted-foreground">
                      Detected types: {testResult.schemaTypes?.join(", ")}
                    </span>
                  </div>
                  {testResult.errors?.map((e: any, i: number) => (
                    <p key={i} className="text-destructive">
                      Error [{e.schemaType}.{e.field}]: {e.message}
                    </p>
                  ))}
                  {testResult.warnings?.map((w: any, i: number) => (
                    <p key={i} className="text-amber-600">
                      Warning [{w.schemaType}.{w.field}]: {w.message}
                    </p>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
