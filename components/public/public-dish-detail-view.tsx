"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  UtensilsCrossed,
  Store,
  MapPin,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Phone,
  MessageCircle,
  Clock,
  Flame,
  Sparkles,
  ArrowRight,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useAuthStore, checkAuthOrPrompt } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";

interface Props {
  dish: any;
  restaurant?: any;
}

export function PublicDishDetailView({ dish, restaurant }: Props) {
  const { user } = useAuthStore();

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: user?.full_name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    quantity: "1",
    notes: `Hi, I would like to order / enquire about "${dish.name || dish.title}". Please confirm availability and delivery / dine-in details.`,
  });
  const [submitting, setSubmitting] = useState(false);

  const price = Number(dish.price || dish.discounted_price || 0);
  const regularPrice = dish.regular_price ? Number(dish.regular_price) : null;
  const hasDiscount = Boolean(regularPrice && regularPrice > price);
  const discountPercent = hasDiscount && regularPrice ? Math.round(((regularPrice - price) / regularPrice) * 100) : 0;

  const restName = restaurant?.name || dish.business_name || "Verified Local Restaurant";
  const restLocation = [dish.business_locality || restaurant?.locality, dish.business_city || restaurant?.city, dish.business_state || restaurant?.state].filter(Boolean).join(", ") || "Varanasi";
  const restPhone = restaurant?.phone || dish.business_phone || "+91 9415887766";
  const restWhatsapp = restaurant?.whatsapp || dish.business_whatsapp || restPhone.replace(/[^0-9]/g, "");
  const businessSlug = restaurant?.slug || dish.business_slug || dish.business_id;
  const businessUrl = businessSlug ? `/business/${businessSlug}` : (restaurant ? buildBusinessSeoUrl(restaurant) : "#");

  const imageUrl = dish.image_url || dish.default_image_url || dish.featured_image || "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80";

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator.share({
        title: dish.name || dish.title,
        text: `Check out ${dish.name || dish.title} at ${restName} in ${restLocation}`,
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Dish URL copied to clipboard!");
    }
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.phone.trim()) {
      toast.error("Please provide your phone number");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_id: dish.business_id || restaurant?.id,
          name: form.name.trim() || "Customer",
          phone: form.phone.trim(),
          email: form.email.trim() || undefined,
          message: form.notes.trim(),
          source: "dish_detail_page",
          metadata: {
            dish_id: dish.id,
            dish_title: dish.name || dish.title,
            price: price,
            quantity: form.quantity,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && (data.success || data.id)) {
        toast.success("Order enquiry sent successfully! The restaurant will contact you shortly.");
        setOrderModalOpen(false);
      } else {
        toast.error(data.error || "Failed to submit enquiry. Please try calling directly.");
      }
    } catch {
      toast.error("Network error. Please call the restaurant directly.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 pb-16">
      {/* Top Breadcrumb */}
      <div className="bg-background border-b border-border/60 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center flex-wrap gap-2 text-xs text-muted-foreground font-medium">
          <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
          <ChevronRight className="size-3.5" />
          <Link href="/explore?type=dishes" className="hover:text-foreground transition-colors">Dishes & Menu</Link>
          <ChevronRight className="size-3.5" />
          <Link href={`/explore?type=dishes&city=${encodeURIComponent(dish.business_city || "Varanasi")}`} className="hover:text-foreground transition-colors">
            {dish.business_city || "Varanasi"}
          </Link>
          <ChevronRight className="size-3.5" />
          <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-xs">{dish.name || dish.title}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT COLUMN: Dish Image & Highlights (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="relative rounded-2xl overflow-hidden border border-border/80 bg-background shadow-xs aspect-4/3 w-full">
              <Image
                src={imageUrl}
                alt={dish.name || dish.title}
                fill
                priority
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
              {/* Overlay Badges */}
              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
                <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                  <CheckCircle2 className="size-3" /> Freshly Prepared
                </Badge>
                {dish.is_featured && (
                  <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs px-2.5 py-1 flex items-center gap-1 shadow-sm">
                    <Sparkles className="size-3" /> Chef's Special
                  </Badge>
                )}
              </div>

              {hasDiscount && (
                <div className="absolute top-3 right-3 z-10">
                  <Badge className="bg-rose-600 text-white font-bold text-xs px-2.5 py-1 shadow-sm">
                    {discountPercent}% OFF
                  </Badge>
                </div>
              )}
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 gap-3">
              {dish.prep_time_minutes ? (
                <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                  <div className="size-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Clock className="size-5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground font-medium">Prep Time</div>
                    <div className="text-sm font-bold text-foreground">{dish.prep_time_minutes} mins</div>
                  </div>
                </div>
              ) : null}

              {dish.spice_level ? (
                <div className="rounded-xl border border-border/70 bg-background p-3 flex items-center gap-3">
                  <div className="size-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <Flame className="size-5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground font-medium">Spice Level</div>
                    <div className="text-sm font-bold text-foreground">{dish.spice_level}</div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* RIGHT COLUMN: Dish Information & Actions (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Header info */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <Badge variant="outline" className="border-rose-200 text-rose-600 bg-rose-50/50 text-xs font-semibold px-2.5 py-0.5">
                  <UtensilsCrossed className="size-3 mr-1" />
                  {dish.menu_category_name || "Specialty Dish"}
                </Badge>
                <Button variant="ghost" size="sm" onClick={handleShare} className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                  <Share2 className="size-3.5" /> Share
                </Button>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {dish.name || dish.title}
              </h1>

              {/* Price Display */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-3xl sm:text-4xl font-black text-rose-600 tracking-tight">
                  ₹{price.toFixed(0)}
                </span>
                {hasDiscount && (
                  <span className="text-lg sm:text-xl font-medium text-muted-foreground line-through">
                    ₹{regularPrice?.toFixed(0)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground font-medium">inclusive of taxes</span>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-2 border-t border-border/60 pt-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">About this Dish</h2>
              <p className="text-sm sm:text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                {dish.description || "Authentic freshly prepared specialty dish made with premium culinary ingredients, traditional recipes, and authentic flavor profiles."}
              </p>
            </div>

            {/* Ingredients & Allergens if available */}
            {(dish.ingredients || dish.portion_size) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-border/60 pt-4">
                {dish.portion_size && (
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Portion Size</span>
                    <p className="text-sm font-semibold text-foreground">{dish.portion_size}</p>
                  </div>
                )}
                {dish.ingredients && (
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Key Ingredients</span>
                    <p className="text-sm font-semibold text-foreground">{dish.ingredients}</p>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons Bar */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                size="lg"
                onClick={(e) => {
                  if (!checkAuthOrPrompt("Please sign in to order or enquire about this dish", e)) return;
                  setOrderModalOpen(true);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-md h-12 gap-2"
              >
                <UtensilsCrossed className="size-4" /> Order / Enquire Now
              </Button>
              {restPhone && (
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="border-border hover:bg-muted/60 font-semibold text-sm h-12 gap-2"
                >
                  <a
                    href={`tel:${restPhone}`}
                    onClick={(e) => {
                      if (!checkAuthOrPrompt("Please sign in to contact or call the restaurant", e)) return;
                    }}
                  >
                    <Phone className="size-4 text-emerald-600" /> Call Restaurant
                  </a>
                </Button>
              )}
              {restWhatsapp && (
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/50 text-emerald-700 font-semibold text-sm h-12 gap-2"
                >
                  <a
                    href={`https://wa.me/${restWhatsapp}?text=${encodeURIComponent(`Hi, I am interested in ordering "${dish.name || dish.title}".`)}`}
                    onClick={(e) => {
                      if (!checkAuthOrPrompt("Please sign in to message on WhatsApp", e)) return;
                    }}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="size-4 text-emerald-600" /> WhatsApp
                  </a>
                </Button>
              )}
            </div>

            {/* Restaurant Profile Card */}
            <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden mt-6 bg-background">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Store className="size-4 text-rose-600" />
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Served By</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-foreground">
                    {restName}
                  </h3>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3.5 text-muted-foreground/70 shrink-0" />
                    {restLocation}
                  </p>
                </div>
                {businessUrl !== "#" && (
                  <Button asChild variant="secondary" size="sm" className="gap-1.5 font-semibold text-xs shrink-0">
                    <Link href={businessUrl}>
                      View Restaurant & Menu <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>

          </div>
        </div>
      </div>

      {/* Order / Enquiry Dialog */}
      <Dialog open={orderModalOpen} onOpenChange={setOrderModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <UtensilsCrossed className="size-5 text-rose-600" />
              Order / Enquire: {dish.name || dish.title}
            </DialogTitle>
            <DialogDescription>
              Submit your order request directly to <strong>{restName}</strong>. They will call or message to confirm.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleOrderSubmit} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Your Full Name *</label>
              <Input
                placeholder="e.g. Rahul Sharma"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="text-xs h-9"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Phone Number *</label>
                <Input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                  className="text-xs h-9"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Quantity</label>
                <Input
                  type="number"
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Email (Optional)</label>
              <Input
                type="email"
                placeholder="e.g. rahul@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Instructions / Delivery Note</label>
              <Textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOrderModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="bg-rose-600 hover:bg-rose-700 text-white font-bold gap-1.5">
                {submitting ? "Sending..." : "Confirm & Send Request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
