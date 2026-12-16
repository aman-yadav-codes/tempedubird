"use client";

import { useState } from "react";
import { Plus, Edit3, Trash2, Sparkles, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type PromotionPackageAdminItem = {
  id: number;
  name: string;
  slug: string;
  price: string | number;
  currency: string;
  duration_days: number;
  placement_type: string;
  featured_visibility: boolean;
  description?: string | null;
  features?: string[];
  is_active: boolean;
  sort_order?: number;
  articles_count?: number;
};

interface Props {
  packages: PromotionPackageAdminItem[];
  accessToken?: string | null;
  onRefresh: () => Promise<void> | void;
}

export function BlogPromotionPackagesPanel({ packages, accessToken, onRefresh }: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [durationDays, setDurationDays] = useState("30");
  const [placementType, setPlacementType] = useState("Featured Blog Header & Sponsored Card");
  const [featuredVisibility, setFeaturedVisibility] = useState(true);
  const [description, setDescription] = useState("");
  const [featuresText, setFeaturesText] = useState("");
  const [isActive, setIsActive] = useState(true);

  const openCreate = () => {
    setEditingId(null);
    setName("");
    setPrice("");
    setCurrency("INR");
    setDurationDays("30");
    setPlacementType("Sponsored Blog Feed & Featured Placement");
    setFeaturedVisibility(true);
    setDescription("");
    setFeaturesText("");
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (pkg: PromotionPackageAdminItem) => {
    setEditingId(pkg.id);
    setName(pkg.name);
    setPrice(String(pkg.price ?? ""));
    setCurrency(pkg.currency || "INR");
    setDurationDays(String(pkg.duration_days || 30));
    setPlacementType(pkg.placement_type || "");
    setFeaturedVisibility(Boolean(pkg.featured_visibility));
    setDescription(pkg.description || "");
    setFeaturesText(Array.isArray(pkg.features) ? pkg.features.join("\n") : "");
    setIsActive(Boolean(pkg.is_active));
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Please enter package name");
      return;
    }
    if (price.trim() === "" || Number(price) < 0) {
      toast.error("Please enter a valid price");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/content/blog/promotion-packages", {
        method: editingId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: name.trim(),
          price: Number(price),
          currency: currency.trim().toUpperCase() || "INR",
          duration_days: Number(durationDays) || 30,
          placement_type: placementType.trim(),
          featured_visibility: featuredVisibility,
          description: description.trim(),
          features: featuresText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
          is_active: isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save package");
      toast.success(editingId ? "Promotion package updated" : "Promotion package created");
      setModalOpen(false);
      await onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save package");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/content/blog/promotion-packages?id=${id}`, {
        method: "DELETE",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      if (!res.ok) throw new Error("Failed to delete package");
      toast.success("Promotion package deleted");
      await onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleToggleActive = async (pkg: PromotionPackageAdminItem) => {
    try {
      const res = await fetch("/api/admin/content/blog/promotion-packages", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          ...pkg,
          price: Number(pkg.price),
          is_active: !pkg.is_active,
        }),
      });
      if (!res.ok) throw new Error("Failed to toggle package");
      toast.success(`Package ${!pkg.is_active ? "activated" : "deactivated"}`);
      await onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span>Article Promotion Packages</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Configure prices, currencies, duration, placement types, and featured visibility shown on /content-creation.
          </p>
        </div>
        <Button size="sm" onClick={openCreate} className="text-xs font-bold gap-1.5">
          <Plus className="size-4" /> Create Promotion Package
        </Button>
      </div>

      {packages.length === 0 ? (
        <Card className="p-8 text-center space-y-2">
          <p className="text-sm font-bold">No Promotion Packages Configured Yet</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Create configurable packages (e.g. Basic Article Promotion, Featured Article Promotion, Premium Article Promotion) with custom pricing and duration.
          </p>
          <div className="pt-2">
            <Button size="sm" onClick={openCreate} className="text-xs gap-1.5">
              <Plus className="size-3.5" /> Add First Package
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {packages.map((pkg) => (
            <Card key={pkg.id} className="p-5 flex flex-col justify-between gap-4 border-border/80">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-black text-base text-foreground">{pkg.name}</h4>
                    <p className="text-xs text-muted-foreground">{pkg.placement_type}</p>
                  </div>
                  <Badge className={pkg.is_active ? "bg-emerald-500/15 text-emerald-700" : "bg-slate-200 text-slate-600"}>
                    {pkg.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-primary">
                    {pkg.currency} {Number(pkg.price || 0).toLocaleString()}
                  </span>
                  <span className="text-xs text-muted-foreground">/ {pkg.duration_days} days</span>
                </div>

                {pkg.featured_visibility && (
                  <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-700 bg-amber-50">
                    Includes Featured Placement
                  </Badge>
                )}

                {pkg.description && <p className="text-xs text-muted-foreground">{pkg.description}</p>}

                {Array.isArray(pkg.features) && pkg.features.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {pkg.features.map((f, i) => (
                      <li key={i} className="text-xs flex items-start gap-1.5">
                        <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t text-xs">
                <span className="text-muted-foreground">{pkg.articles_count || 0} article(s)</span>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => void handleToggleActive(pkg)} className="h-7 text-[11px]">
                    {pkg.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => openEdit(pkg)} className="h-7 w-7">
                    <Edit3 className="size-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => void handleDelete(pkg.id)} className="h-7 w-7 text-destructive">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Promotion Package" : "Create Article Promotion Package"}</DialogTitle>
            <DialogDescription className="text-xs">
              Configure pricing, duration, and visibility placement for sponsored 143GB blog articles.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Package Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Featured Article Promotion" className="text-xs h-9" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Price *</Label>
                <Input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="999" className="text-xs h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Currency</Label>
                <Input value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="INR" className="text-xs h-9" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Duration (Days) *</Label>
                <Input type="number" min="1" value={durationDays} onChange={(e) => setDurationDays(e.target.value)} className="text-xs h-9" />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Placement Type</Label>
              <Input
                value={placementType}
                onChange={(e) => setPlacementType(e.target.value)}
                placeholder="e.g. Top Sponsored Spot & Category Pin"
                className="text-xs h-9"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Description</Label>
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Package Highlights (one per line)</Label>
              <Textarea rows={3} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} placeholder="Sponsored badge&#10;Homepage featured blog highlight&#10;Author company link" className="text-xs" />
            </div>
            <div className="flex items-center gap-5 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input type="checkbox" checked={featuredVisibility} onChange={(e) => setFeaturedVisibility(e.target.checked)} />
                <span>Featured Visibility Included</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                <span>Active &amp; Available</span>
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void handleSave()}>
              {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              Save Package
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
