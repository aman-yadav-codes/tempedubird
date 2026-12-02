"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ShoppingBag,
  Search,
  CheckCircle2,
  Sparkles,
  Tag,
  Boxes,
  Layers,
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  Truck,
  Building2,
  SlidersHorizontal,
  Flame,
  Megaphone,
  Gift,
  ExternalLink,
  ChevronRight,
  Star,
  Percent,
  BookOpen,
  X,
  MessageSquare,
  Send,
  ShoppingCart,
  Plus,
  Minus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrderCheckoutDialog } from "@/components/checkout/order-checkout-dialog";
import { CartDrawer } from "@/components/checkout/cart-drawer";
import { CartFloatingButton } from "@/components/checkout/cart-floating-button";
import { UniversalFeedbackDialog, type UniversalEntityTarget } from "@/components/public/universal-feedback-dialog";
import {
  isWeightBasedProduct,
  STANDARD_WEIGHT_OPTIONS,
  calculateWeightPrice,
  formatWeightPrice,
  formatGramsDisplay,
} from "@/lib/utils/weight-unit";
import { PortalBannerAd } from "@/components/public/portal-banner-ad";
import { FavoriteButton } from "@/components/shared/favorite-button";
import { CompactProductCard } from "@/components/shared/compact-product-card";
import { useCartStore } from "@/store";

export default function PublicProductsPage() {
  const isBusinessMode = process.env.NEXT_PUBLIC_APP_MODE === "business";
  const { addItem, updateQuantity, getItemQuantity } = useCartStore();
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [institutionInfo, setInstitutionInfo] = useState<{ id: number; name: string; slug?: string; logo_url?: string } | null>(null);
  const [isPlatformStore, setIsPlatformStore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedProgramId, setSelectedProgramId] = useState("all");
  const [programSearch, setProgramSearch] = useState("");
  const [selectedPriceRange, setSelectedPriceRange] = useState("all");

  // Feedback & Inquiry Dialog State
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [feedbackTarget, setFeedbackTarget] = useState<UniversalEntityTarget | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Load Products, Categories & Programs
  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/public/products").then((r) => r.json()),
      fetch("/api/admin/marketing/products/categories?active=true").then((r) => r.json()).catch(() => ({ categories: [] })),
      fetch("/api/admin/marketing/products/programs").then((r) => r.json()).catch(() => ({ programs: [] })),
    ])
      .then(([prodData, catData, progData]) => {
        if (prodData.products) {
          setProducts(prodData.products);
        }
        if (prodData.institution) {
          setInstitutionInfo(prodData.institution);
          setIsPlatformStore(false);
        } else {
          setIsPlatformStore(Boolean(prodData.is_platform_store));
        }
        if (catData.categories && Array.isArray(catData.categories)) {
          setCategories(catData.categories);
        }
        if (prodData.programs && Array.isArray(prodData.programs) && prodData.programs.length > 0) {
          setPrograms(prodData.programs);
        } else if (progData.programs && Array.isArray(progData.programs)) {
          setPrograms(progData.programs);
        }
      })
      .catch(() => toast.error("Failed to load store products"))
      .finally(() => setLoading(false));
  }, []);

  // Filtered Programs in Sidebar
  const filteredPrograms = useMemo(() => {
    const q = programSearch.trim().toLowerCase();
    if (!q) return programs;
    return programs.filter((p) =>
      (p.title || "").toLowerCase().includes(q) ||
      (p.institution_name || "").toLowerCase().includes(q)
    );
  }, [programs, programSearch]);

  // Selected Program Details
  const selectedProgramObj = useMemo(() => {
    if (selectedProgramId === "all") return null;
    return programs.find((p) => String(p.id) === String(selectedProgramId));
  }, [programs, selectedProgramId]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matches =
          p.title?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q);
        if (!matches) return false;
      }

      if (selectedCategory !== "all") {
        if (p.category !== selectedCategory && String(p.category_id) !== String(selectedCategory)) {
          return false;
        }
      }

      if (selectedProgramId !== "all") {
        const progNum = Number(selectedProgramId);
        const hasInArray = Array.isArray(p.program_ids) && p.program_ids.includes(progNum);
        const hasInAssociated = Array.isArray(p.associated_programs) && p.associated_programs.some((ap: any) => Number(ap.id) === progNum);
        if (!hasInArray && !hasInAssociated) {
          return false;
        }
      }

      if (selectedPriceRange !== "all") {
        const price = Number(p.sale_price !== null && p.sale_price !== undefined ? p.sale_price : p.price);
        if (selectedPriceRange === "under-1000" && price >= 1000) return false;
        if (selectedPriceRange === "1000-3000" && (price < 1000 || price > 3000)) return false;
        if (selectedPriceRange === "above-3000" && price <= 3000) return false;
      }

      return true;
    });
  }, [products, search, selectedCategory, selectedProgramId, selectedPriceRange]);

  // Most Searched / Popular Products (Top 4)
  const mostSearchedProducts = useMemo(() => {
    return products.slice(0, 4);
  }, [products]);

  const handleOrderInquiry = (prod: any) => {
    setSelectedProduct(prod);
    setEnquiryOpen(true);
  };

  return (
    <div className={isBusinessMode ? "min-h-screen bg-slate-50/50 text-slate-900" : "min-h-screen bg-background"}>
      {/* HERO SECTION */}
      {isBusinessMode ? (
        <div className="container mx-auto px-4 pt-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-sky-100/90 via-sky-50 to-blue-100/70 border border-sky-200/70 p-6 sm:p-10 shadow-xs">
            {/* Right scenic overlay */}
            <div className="absolute right-0 top-0 bottom-0 w-2/5 opacity-25 pointer-events-none overflow-hidden hidden md:block">
              <div className="absolute inset-0 bg-gradient-to-r from-sky-50 via-transparent to-transparent z-10" />
              <img
                src="/images/hero-books.jpg"
                alt="Products Catalog"
                className="w-full h-full object-cover object-right"
              />
            </div>

            <div className="relative z-10 max-w-4xl lg:max-w-5xl space-y-2">
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                <Link href="/" className="hover:text-blue-600 transition-colors">Home</Link>
                <ChevronRight className="size-3 text-slate-400" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("all");
                    setSelectedProgramId("all");
                    setSelectedPriceRange("all");
                    setSearch("");
                  }}
                  className="hover:text-blue-600 transition-colors font-medium cursor-pointer"
                >
                  Products
                </button>
                {selectedCategory !== "all" && (
                  <>
                    <ChevronRight className="size-3 text-slate-400" />
                    <span className="text-blue-600 font-bold">{selectedCategory}</span>
                  </>
                )}
              </nav>

              <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight leading-tight sm:whitespace-nowrap truncate">
                {selectedCategory !== "all" ? selectedCategory : "Products"}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                {institutionInfo?.name
                  ? `Browse trusted products, authentic supplies, and retail merchandise from ${institutionInfo.name}.`
                  : "Browse trusted products, brands, and retail merchandise."}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <section className="relative overflow-hidden bg-gradient-to-b from-primary/10 via-background to-background border-b border-border py-10 sm:py-14">
          <div className="container mx-auto px-4 text-center max-w-3xl space-y-3.5">
            <Badge variant="outline" className="text-xs font-extrabold uppercase px-3 py-1 bg-primary/10 text-primary border-primary/20">
              {institutionInfo?.name ? `${institutionInfo.name} Store` : "Official Store & Catalog"}
            </Badge>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-foreground tracking-tight">
              {institutionInfo?.name ? `${institutionInfo.name} Products & Catalog` : "Products & Store Catalog"}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl mx-auto">
              {institutionInfo?.name
                ? `Explore verified products, authentic supplies, and premium offerings available from ${institutionInfo.name}.`
                : "Discover verified products, supplies, and exclusive merchandise from top providers."}
            </p>

            {/* SEARCH BAR */}
            <div className="pt-2 max-w-xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products, items, brands, or categories..."
                  className="pl-10 h-10 text-xs bg-card rounded-xl shadow-xs"
                />
              </div>
              {search && (
                <Button variant="ghost" size="sm" onClick={() => setSearch("")} className="text-xs font-bold">
                  Clear
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* MAIN TWO-COLUMN LAYOUT */}
      <main className="container mx-auto px-4 py-6 pb-24 sm:pb-8">
        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {/* ================= LEFT MAIN CONTENT: 3 LISTINGS PER ROW ================= */}
          <div className="flex-1 min-w-0 w-full space-y-5">
            {/* Unified Filter Bar with Dropdowns */}
            <div className="p-3.5 bg-card border border-border rounded-2xl shadow-2xs space-y-3">
              {isBusinessMode && (
                <div className="relative flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search products, items, brands, or categories..."
                      className="pl-10 h-9 text-xs bg-background rounded-xl"
                    />
                  </div>
                  {search && (
                    <Button variant="ghost" size="sm" onClick={() => setSearch("")} className="text-xs font-bold h-9">
                      Clear
                    </Button>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Results Count & Active Status */}
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-muted-foreground">
                    Showing <strong className="text-foreground text-sm font-black">{filteredProducts.length}</strong> items
                  </span>
                  {(selectedCategory !== "all" || selectedProgramId !== "all" || selectedPriceRange !== "all" || search.trim()) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedCategory("all");
                        setSelectedProgramId("all");
                        setSelectedPriceRange("all");
                        setSearch("");
                      }}
                      className="text-[11px] h-7 px-2 font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20"
                    >
                      Clear All Filters
                    </Button>
                  )}
                </div>

                {/* Dropdown Filters Grid / Row */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* 1. Category Dropdown */}
                  <div className="w-[180px] sm:w-[200px]">
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                      <SelectTrigger className="h-9 text-xs font-bold bg-background border-border shadow-2xs">
                        <div className="flex items-center gap-1.5 truncate">
                          <Tag className="w-3.5 h-3.5 text-primary shrink-0" />
                          <SelectValue placeholder="All Categories" />
                        </div>
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        <SelectItem value="all">
                          All Categories ({products.length})
                        </SelectItem>
                        {categories.map((cat) => (
                          <SelectItem key={cat.id || cat.name} value={cat.name}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 2. Collection / Program Dropdown (if available) */}
                  {programs.length > 0 && (
                    <div className="w-[200px] sm:w-[230px]">
                      <Select value={selectedProgramId} onValueChange={setSelectedProgramId}>
                        <SelectTrigger className="h-9 text-xs font-bold bg-background border-border shadow-2xs">
                          <div className="flex items-center gap-1.5 truncate">
                            <Layers className="w-3.5 h-3.5 text-primary shrink-0" />
                            <SelectValue placeholder="All Collections & Programs" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          <SelectItem value="all">
                            All Collections & Programs ({programs.length})
                          </SelectItem>
                          {programs.map((prog) => (
                            <SelectItem key={prog.id} value={String(prog.id)}>
                              {prog.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* 3. Price Filter Dropdown */}
                  <div className="w-[130px] sm:w-[150px]">
                    <Select value={selectedPriceRange} onValueChange={setSelectedPriceRange}>
                      <SelectTrigger className="h-9 text-xs font-bold bg-background border-border shadow-2xs">
                        <SelectValue placeholder="All Prices" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Prices</SelectItem>
                        <SelectItem value="under-1000">Under ₹1,000</SelectItem>
                        <SelectItem value="1000-3000">₹1,000 - ₹3,000</SelectItem>
                        <SelectItem value="above-3000">Above ₹3,000</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Active Filter Badges Pills Row */}
              {(selectedCategory !== "all" || selectedProgramId !== "all" || selectedPriceRange !== "all") && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
                  <span className="text-[11px] font-bold text-muted-foreground mr-1">Active Filters:</span>

                  {selectedCategory !== "all" && (
                    <Badge
                      variant="secondary"
                      className="text-[11px] font-bold py-0.5 px-2 bg-primary/10 text-primary border border-primary/20 flex items-center gap-1.5"
                    >
                      <Tag className="h-3 w-3 shrink-0" />
                      <span>Category: {selectedCategory}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedCategory("all")}
                        className="hover:text-rose-600 cursor-pointer ml-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  )}

                  {selectedProgramObj && (
                    <Badge
                      variant="secondary"
                      className="text-[11px] font-bold py-0.5 px-2 bg-primary/10 text-primary border border-primary/20 flex items-center gap-1.5"
                    >
                      <GraduationCap className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[220px]">Course: {selectedProgramObj.title}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedProgramId("all")}
                        className="hover:text-rose-600 cursor-pointer ml-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  )}

                  {selectedPriceRange !== "all" && (
                    <Badge
                      variant="secondary"
                      className="text-[11px] font-bold py-0.5 px-2 bg-primary/10 text-primary border border-primary/20 flex items-center gap-1.5"
                    >
                      <span>
                        Price:{" "}
                        {selectedPriceRange === "under-1000"
                          ? "Under ₹1,000"
                          : selectedPriceRange === "1000-3000"
                            ? "₹1,000 - ₹3,000"
                            : "Above ₹3,000"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedPriceRange("all")}
                        className="hover:text-rose-600 cursor-pointer ml-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {/* Top Product Advertisement Spot */}
            <PortalBannerAd section="product" placement="top" pageKind="listing" hideFallback />

            {/* 3 LISTINGS PER ROW GRID */}
            {loading ? (
              <div className="p-16 text-center text-xs text-muted-foreground">Loading products...</div>
            ) : filteredProducts.length === 0 ? (
              <Card className="p-12 text-center space-y-3 bg-card border-border rounded-2xl">
                <ShoppingBag className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                <h3 className="font-bold text-sm text-foreground">No products match your criteria</h3>
                <p className="text-xs text-muted-foreground">Try clearing filters or searching for different terms.</p>
                <Button size="sm" onClick={() => { setSearch(""); setSelectedCategory("all"); setSelectedProgramId("all"); setSelectedPriceRange("all"); }}>
                  Reset Filters
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredProducts.map((prod) => (
                  <CompactProductCard
                    key={prod.id}
                    product={prod}
                    business={prod.institution_name ? {
                      id: prod.institution_id || prod.business_id,
                      name: prod.institution_name,
                      slug: prod.institution_slug || "",
                      institution_profile_id: prod.institution_id,
                    } : undefined}
                  />
                ))}
              </div>
            )}

            <PortalBannerAd section="product" placement="middle" pageKind="listing" spotIndex={1} hideFallback className="mt-6" />
          </div>

          {/* ================= RIGHT SIDEBAR ================= */}
          <aside className="w-full lg:w-80 xl:w-88 shrink-0 space-y-6 sticky-right-sidebar">
            {/* 1. PRODUCT CATEGORIES FILTER WIDGET */}
            <Card className="p-4 bg-card border-border shadow-xs rounded-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
                  <Tag className="w-4 h-4 text-primary" />
                  Product Categories
                </h3>
                <span className="text-[10px] font-bold text-muted-foreground">
                  {categories.length} Categories
                </span>
              </div>

              {/* Categories Selection List */}
              <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center justify-between cursor-pointer ${selectedCategory === "all"
                      ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                      : "hover:bg-muted text-foreground"
                    }`}
                >
                  <span className="truncate">All Categories</span>
                  <Badge variant={selectedCategory === "all" ? "outline" : "secondary"} className="text-[10px] ml-1 shrink-0">
                    {products.length}
                  </Badge>
                </button>

                {categories.map((cat) => {
                  const isSelected = selectedCategory === cat.name;
                  const count = products.filter((p) => (p.category_name || p.category) === cat.name).length;
                  return (
                    <button
                      key={cat.id || cat.name}
                      type="button"
                      onClick={() => setSelectedCategory(isSelected ? "all" : cat.name)}
                      className={`w-full text-left p-2 rounded-lg text-xs transition flex items-center justify-between cursor-pointer ${isSelected
                          ? "bg-primary/10 border border-primary/30 text-primary font-bold shadow-2xs"
                          : "hover:bg-muted text-foreground border border-transparent"
                        }`}
                    >
                      <span className="truncate font-semibold text-xs">{cat.name}</span>
                      <div className="flex items-center gap-1.5">
                        {count > 0 && (
                          <span className="text-[10px] text-muted-foreground font-medium">({count})</span>
                        )}
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* 2. OPTIONAL COLLECTIONS / PROGRAMS FILTER WIDGET */}
            {programs.length > 0 && (
              <Card className="p-4 bg-card border-border shadow-xs rounded-2xl space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Collections & Programs
                  </h3>
                  <span className="text-[10px] font-bold text-muted-foreground">
                    {programs.length} Options
                  </span>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={programSearch}
                    onChange={(e) => setProgramSearch(e.target.value)}
                    placeholder="Search collections..."
                    className="pl-8 pr-7 h-8 text-xs bg-background rounded-lg border-border"
                  />
                  {programSearch && (
                    <button
                      type="button"
                      onClick={() => setProgramSearch("")}
                      className="absolute right-2 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Selected Active Chip */}
                {selectedProgramObj && (
                  <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-between text-xs">
                    <div className="truncate min-w-0 pr-2">
                      <span className="font-bold text-primary block truncate">{selectedProgramObj.title}</span>
                      {selectedProgramObj.institution_name && (
                        <span className="text-[10px] text-muted-foreground block truncate">
                          {selectedProgramObj.institution_name}
                        </span>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedProgramId("all")}
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-600 shrink-0 cursor-pointer"
                      title="Clear filter"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}

                {/* Scrollable Selection List */}
                <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                  <button
                    type="button"
                    onClick={() => setSelectedProgramId("all")}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center justify-between cursor-pointer ${selectedProgramId === "all"
                        ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                        : "hover:bg-muted text-foreground"
                      }`}
                  >
                    <span className="truncate">All Collections</span>
                    <Badge variant={selectedProgramId === "all" ? "outline" : "secondary"} className="text-[10px] ml-1 shrink-0">
                      {products.length}
                    </Badge>
                  </button>

                  {filteredPrograms.map((prog) => {
                    const isSelected = String(prog.id) === String(selectedProgramId);
                    return (
                      <button
                        key={prog.id}
                        type="button"
                        onClick={() => setSelectedProgramId(isSelected ? "all" : String(prog.id))}
                        className={`w-full text-left p-2 rounded-lg text-xs transition flex flex-col gap-0.5 cursor-pointer ${isSelected
                            ? "bg-primary/10 border border-primary/30 text-primary font-bold shadow-2xs"
                            : "hover:bg-muted text-foreground border border-transparent"
                          }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 w-full">
                          <span className="truncate font-bold text-xs">{prog.title}</span>
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Dynamic Product Banner Ad (Right Sidebar) */}
            <PortalBannerAd
              section="product"
              placement="right_sidebar"
              pageKind="listing"
              spotIndex={2}
              hideFallback
              fallbackBadge="STORE EXCLUSIVE"
              fallbackTitle="Authentic Products & Genuine Supplies"
              fallbackDescription="Order verified items, genuine products, and premium supplies with reliable direct delivery."
              fallbackCta="View Catalog"
              fallbackUrl="/products"
            />

            {/* 3. MOST SEARCHED / TRENDING PRODUCTS WIDGET */}
            <Card className="p-4 bg-card border-border shadow-xs rounded-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
                  <Flame className="w-4 h-4 text-rose-500" />
                  Featured & Trending Products
                </h3>
                <Badge variant="outline" className="text-[10px] font-bold bg-rose-500/10 text-rose-600 border-rose-500/20">
                  Popular
                </Badge>
              </div>

              <div className="space-y-2.5">
                {mostSearchedProducts.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => handleOrderInquiry(p)}
                    className="p-2 rounded-xl border border-border/60 hover:border-primary/40 hover:bg-muted/40 transition-all cursor-pointer flex items-center gap-3 group"
                  >
                    <img
                      src={p.image_url || "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&q=80"}
                      alt={p.title}
                      className="w-12 h-12 rounded-lg object-cover bg-muted shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-xs text-foreground truncate group-hover:text-primary transition-colors">
                        {p.title}
                      </h4>
                      <div className="flex items-center justify-between mt-0.5">
                        <div className="flex items-baseline gap-1">
                          <span className="text-xs font-black text-foreground">
                            ₹{Number(p.sale_price || p.price).toLocaleString("en-IN")}
                          </span>
                          {((p as any).unit || (p as any).unit_of_measurement) && (
                            <span className="text-[10px] text-muted-foreground font-semibold">
                              / {(p as any).unit || (p as any).unit_of_measurement}
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] text-emerald-600 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          Featured
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* 4. PROMOTIONAL BANNERS */}
            <div className="space-y-4">
              {/* Primary Ad Banner */}
              <div className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white shadow-md border border-indigo-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px] font-extrabold uppercase bg-indigo-500/20 text-indigo-300 border-indigo-500/30 flex items-center gap-1">
                    <Megaphone className="w-3 h-3 text-indigo-400" /> Special Offer
                  </Badge>
                  <span className="text-[10px] font-bold text-indigo-400">Limited Time</span>
                </div>

                <div className="space-y-1">
                  <h4 className="font-black text-base leading-snug">
                    Exclusive Savings & Bulk Order Discounts
                  </h4>
                  <p className="text-xs text-indigo-200/80 leading-relaxed">
                    Enjoy promotional discount coupons and special wholesale pricing on qualified catalog orders.
                  </p>
                </div>

                <div className="pt-1 flex items-center justify-between">
                  <span className="text-xs font-black text-amber-300">Code: SAVE20</span>
                  <Link href="/products">
                    <Button size="sm" className="h-7 text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white gap-1 rounded-lg">
                      Explore Deals <ArrowRight className="w-3 h-3" />
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Secondary Ad Banner */}
              <div className="relative overflow-hidden rounded-2xl p-4 bg-gradient-to-br from-emerald-500/15 via-background to-emerald-500/5 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-black text-foreground">Verified Fast Delivery</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Order any product from our store and get reliable, safely packaged doorstep delivery.
                </p>
                <div className="pt-1">
                  <Link href="/products" className="text-[11px] font-extrabold text-primary hover:underline flex items-center gap-1 cursor-pointer">
                    <span>Shop All Items</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Product Order Checkout Dialog */}
      {selectedProduct && (
        <OrderCheckoutDialog
          open={enquiryOpen}
          onOpenChange={setEnquiryOpen}
          item={{
            id: selectedProduct.id,
            name: selectedProduct.title || selectedProduct.name,
            type: "product",
            price: selectedProduct.sale_price || selectedProduct.price,
            provider_name: selectedProduct.institution_name || "Official Store",
            institution_id: selectedProduct.institution_id,
          }}
          country="IN"
        />
      )}

      {/* Universal Feedback Dialog */}
      <UniversalFeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        target={feedbackTarget}
      />

      {/* Cart Drawer & Floating Cart Trigger */}
      <CartDrawer />
      <CartFloatingButton />
    </div>
  );
}

function PublicCatalogProductCard({
  prod,
  onOpenFeedback,
}: {
  prod: any;
  onOpenFeedback: (prod: any) => void;
}) {
  const { addItem, getItemQuantity, updateQuantity } = useCartStore();

  const rawUnit = prod.unit || prod.unit_of_measurement || "";
  const weightMeta = useMemo(() => isWeightBasedProduct(rawUnit), [rawUnit]);

  const [selectedWeightKey, setSelectedWeightKey] = useState<string>(weightMeta.defaultKey);
  const [showCustom, setShowCustom] = useState(false);
  const [customGrams, setCustomGrams] = useState<string>("250");

  const basePrice = Number(
    prod.sale_price !== null && prod.sale_price !== undefined ? prod.sale_price : prod.price
  ) || 0;
  const baseRegularPrice = prod.price ? Number(prod.price) : null;

  const { targetGrams, displayUnit, effectivePrice, effectiveRegularPrice, cartItemId } = useMemo(() => {
    if (!weightMeta.isWeight) {
      return {
        targetGrams: 0,
        displayUnit: rawUnit || "unit",
        effectivePrice: basePrice,
        effectiveRegularPrice: baseRegularPrice,
        cartItemId: String(prod.id),
      };
    }

    let grams = 1000;
    let label = "1 kg";

    if (showCustom) {
      grams = Math.max(10, Number(customGrams) || 100);
      label = formatGramsDisplay(grams);
    } else {
      const opt = STANDARD_WEIGHT_OPTIONS.find((o) => o.key === selectedWeightKey) || STANDARD_WEIGHT_OPTIONS[3];
      grams = opt.grams;
      label = opt.label;
    }

    const price = calculateWeightPrice(basePrice, weightMeta.baseGrams, grams);
    const regPrice = baseRegularPrice
      ? calculateWeightPrice(baseRegularPrice, weightMeta.baseGrams, grams)
      : null;

    const cId = `${prod.id}_${showCustom ? `${grams}g` : selectedWeightKey}`;

    return {
      targetGrams: grams,
      displayUnit: label,
      effectivePrice: price,
      effectiveRegularPrice: regPrice,
      cartItemId: cId,
    };
  }, [
    weightMeta,
    rawUnit,
    basePrice,
    baseRegularPrice,
    selectedWeightKey,
    showCustom,
    customGrams,
    prod.id,
  ]);

  const hasDiscount = Boolean(
    effectiveRegularPrice && effectiveRegularPrice > effectivePrice
  );

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const currentCartQty = mounted ? getItemQuantity(cartItemId) : 0;

  const handleAddToCart = () => {
    const added = addItem(
      {
        id: cartItemId,
        name: weightMeta.isWeight ? `${prod.title} (${displayUnit})` : prod.title,
        price: effectivePrice,
        regular_price: effectiveRegularPrice,
        image_url: prod.image_url,
        brand: prod.institution_name,
        unit: displayUnit,
        business_id: prod.business_id,
        business_name: prod.institution_name,
        institution_id: prod.institution_id,
        item_type: "product",
      },
      1
    );
    if (added) {
      toast.success(`${prod.title} (${displayUnit}) added to cart!`);
    }
  };

  return (
    <Card
      key={prod.id}
      className="overflow-hidden border-border bg-card shadow-2xs hover:shadow-md hover:border-primary/40 transition-all flex flex-col justify-between rounded-2xl group"
    >
      <div className="space-y-3">
        {/* Product Image */}
        <div className="relative h-44 w-full bg-muted overflow-hidden">
          <img
            src={prod.image_url || "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&q=80"}
            alt={prod.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
            <Badge variant="secondary" className="text-[10px] font-extrabold bg-background/90 backdrop-blur-xs text-foreground shadow-2xs">
              {prod.category}
            </Badge>
            {prod.badge_text && (
              <Badge variant="outline" className="text-[10px] font-extrabold bg-primary text-primary-foreground border-transparent shadow-2xs">
                {prod.badge_text}
              </Badge>
            )}
          </div>
          <div className="absolute top-2.5 right-2.5 z-10">
            <FavoriteButton
              entityType="product"
              entityId={prod.id}
              title={prod.title}
              subtitle={prod.institution_name}
              imageUrl={prod.image_url}
              targetUrl="/products"
              price={prod.price ? `₹${prod.price}` : undefined}
              badge={prod.category}
              size="sm"
            />
          </div>
        </div>

        {/* Title & Institution */}
        <div className="px-4 space-y-1">
          {prod.institution_name && (
            <span className="text-[10px] font-bold text-primary flex items-center gap-1">
              <Building2 className="h-3 w-3" /> {prod.institution_name}
            </span>
          )}
          <h3 className="font-extrabold text-sm text-foreground line-clamp-2 leading-snug">{prod.title}</h3>
          <p className="text-xs text-muted-foreground line-clamp-2">{prod.description}</p>
        </div>

        {/* Associated Academic Course Tags */}
        {Array.isArray(prod.associated_programs) && prod.associated_programs.length > 0 && (
          <div className="px-4 flex flex-wrap gap-1 pt-0.5">
            {prod.associated_programs.slice(0, 2).map((prog: any) => (
              <span
                key={prog.id}
                className="text-[9px] font-bold text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded-md flex items-center gap-1"
              >
                <GraduationCap className="w-2.5 h-2.5" />
                <span className="truncate max-w-[120px]">{prog.title}</span>
              </span>
            ))}
            {prod.associated_programs.length > 2 && (
              <span className="text-[9px] font-semibold text-muted-foreground self-center">
                +{prod.associated_programs.length - 2} more
              </span>
            )}
          </div>
        )}

        {/* Features Preview */}
        {Array.isArray(prod.features) && prod.features.length > 0 && (
          <div className="px-4 space-y-1">
            {prod.features.slice(0, 2).map((f: string, idx: number) => (
              <div key={idx} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">{f}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Weight & Grams Selection (for items priced in KG or weight units) */}
      {weightMeta.isWeight && (
        <div className="px-4 pb-2 pt-2 border-t border-dashed border-border/70 space-y-1.5 bg-muted/20">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-muted-foreground">Order Quantity:</span>
            <span className="font-extrabold text-foreground bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded text-[11px] border border-rose-200 dark:border-rose-900">
              {displayUnit}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {STANDARD_WEIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setSelectedWeightKey(opt.key);
                  setShowCustom(false);
                }}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${selectedWeightKey === opt.key && !showCustom
                    ? "bg-rose-600 text-white shadow-2xs"
                    : "bg-background hover:bg-muted text-muted-foreground hover:text-foreground border border-border"
                  }`}
              >
                {opt.shortLabel}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustom(!showCustom)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${showCustom
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "bg-background hover:bg-muted text-muted-foreground hover:text-foreground border border-border"
                }`}
            >
              Custom g
            </button>
          </div>

          {showCustom && (
            <div className="flex items-center gap-1.5 p-1.5 rounded-lg bg-background border border-border text-xs mt-1">
              <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                Grams:
              </span>
              <input
                type="number"
                min="10"
                step="50"
                placeholder="e.g. 350"
                value={customGrams}
                onChange={(e) => setCustomGrams(e.target.value)}
                className="w-20 h-6 text-xs px-1.5 rounded border bg-background font-mono font-bold"
              />
              <span className="text-[11px] font-bold text-rose-600 shrink-0">
                = ₹{formatWeightPrice(effectivePrice)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Price & Action */}
      <div className="p-4 border-t border-border mt-3 space-y-3 bg-muted/20">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-black text-foreground">
              ₹{formatWeightPrice(effectivePrice)}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">
              / {displayUnit}
            </span>
            {hasDiscount && (
              <span className="text-[11px] text-muted-foreground line-through">
                ₹{formatWeightPrice(effectiveRegularPrice!)}
              </span>
            )}
          </div>
          <span className="text-[9px] text-emerald-600 font-bold block">
            Verified Delivery
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/50">
          <button
            type="button"
            onClick={() => onOpenFeedback(prod)}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50/70 text-xs font-bold text-amber-800 transition hover:bg-amber-100 cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-600" />
            <span>Reviews & Q&A</span>
          </button>

          {currentCartQty > 0 ? (
            <div className="flex h-9 items-center justify-between border border-rose-300 dark:border-rose-900 rounded-md overflow-hidden bg-background px-1 shadow-2xs">
              <button
                type="button"
                onClick={() => updateQuantity(cartItemId, currentCartQty - 1)}
                className="size-7 flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Minus className="size-3" />
              </button>
              <span className="text-xs font-black text-rose-600">
                {currentCartQty} in Cart
              </span>
              <button
                type="button"
                onClick={() => updateQuantity(cartItemId, currentCartQty + 1)}
                className="size-7 flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Plus className="size-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAddToCart}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white transition cursor-pointer shadow-xs"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Add to Cart</span>
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
