"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bed,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CalendarCheck2,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  CreditCard,
  ExternalLink,
  GraduationCap,
  Heart,
  Home,
  IndianRupee,
  Layers,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  TrendingUp,
  User,
  Users,
  Utensils,
  Wrench,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddBusinessProfileButton } from "@/components/business/add-business-profile-button";
import { hasAdminPagePermission } from "@/lib/auth/permissions";
import { useAuthStore } from "@/store";
import { buildBusinessSeoUrl } from "@/lib/utils/seo-slug";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

export type SellerSummaryPayload = {
  businesses: any[];
  activeBusiness: any | null;
  isAcademic: boolean;
  branches: any[];
  metrics: {
    products: number;
    services: number;
    courses: number;
    jobs: number;
    verticalCounts: Record<string, number>;
    staff: number;
    bookingsTotal: number;
    bookingsPending: number;
    bookingsConfirmed: number;
    bookingsValue: number;
    ordersTotal: number;
    ordersPending: number;
    ordersRevenue: number;
    enquiriesTotal: number;
    enquiriesNew: number;
    tasksTotal: number;
    tasksPending: number;
    tasksInProgress: number;
    tasksCompleted: number;
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
    reviewsCount: number;
    avgRating: number;
    favoritesCount: number;
  };
  recentBookings: any[];
  recentOrders: any[];
  recentEnquiries: any[];
  recentTasks: any[];
  monthlyChart: Array<{
    month_label: string;
    bookings: number;
    orders: number;
    enquiries: number;
  }>;
};

interface SellerWorkspaceDashboardProps {
  sellerSummary: SellerSummaryPayload;
  institutionData?: {
    cards?: Array<{ label: string; value: string; hint: string }>;
    actionRequired?: {
      pendingEnquiries?: any[];
      unverifiedDocuments?: any[];
      openTickets?: any[];
    };
    latestRecords?: {
      recentAdmissions?: any[];
    };
  } | null;
  notifications?: Array<{
    notification_id: string;
    title: string;
    message: string;
    created_at: string;
  }>;
  onSelectBusiness: (businessId: number) => void;
  refreshing?: boolean;
}

type VerticalMeta = {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  relevantCategories: string[];
};

const VERTICAL_CONFIG: VerticalMeta[] = [
  { key: "products", label: "Products", href: "/workspace/marketing/products", icon: Package, relevantCategories: ["all"] },
  { key: "services", label: "Services", href: "/workspace/marketing/services", icon: Wrench, relevantCategories: ["all"] },
  { key: "rooms", label: "Rooms & Stays", href: "/workspace/marketing/rooms", icon: Bed, relevantCategories: ["hospitality", "hotel", "travel", "resort", "event"] },
  { key: "properties", label: "Properties", href: "/workspace/marketing/properties", icon: Home, relevantCategories: ["real-estate", "property"] },
  { key: "vehicles", label: "Vehicles", href: "/workspace/marketing/vehicles", icon: Car, relevantCategories: ["automotive", "transport", "vehicle"] },
  { key: "events", label: "Events", href: "/workspace/marketing/events", icon: Calendar, relevantCategories: ["hospitality", "event", "education", "coaching", "it"] },
  { key: "dishes", label: "Dishes & Menu", href: "/workspace/marketing/dishes", icon: Utensils, relevantCategories: ["food", "restaurant", "cafe", "dining", "hospitality"] },
  { key: "places", label: "Places to Visit", href: "/workspace/marketing/places", icon: Compass, relevantCategories: ["travel", "places", "tourism", "hospitality"] },
  { key: "courses", label: "Courses", href: "/workspace/marketing/courses", icon: GraduationCap, relevantCategories: ["education", "coaching", "school", "college", "it"] },
  { key: "jobs", label: "Job Openings", href: "/workspace/staff/jobs", icon: Briefcase, relevantCategories: ["all"] },
];

export function SellerWorkspaceDashboard({
  sellerSummary,
  institutionData,
  notifications = [],
  onSelectBusiness,
  refreshing = false,
}: SellerWorkspaceDashboardProps) {
  const { user } = useAuthStore();
  const [greeting] = useState(() => {
    const h = new Date().getHours();
    return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
  });

  const activeBiz = sellerSummary.activeBusiness;
  const m = sellerSummary.metrics;
  const catSlug = String(activeBiz?.category_slug || activeBiz?.category_name || "").toLowerCase();
  const catName = activeBiz?.category_name || activeBiz?.business_type || "Business Workspace";

  const storefrontHref = useMemo(() => {
    if (!activeBiz) return "/explore";
    return buildBusinessSeoUrl(activeBiz);
  }, [activeBiz]);

  // Dynamically determine which catalog verticals belong to this business type OR have seller data
  const relevantVerticalCards = useMemo(() => {
    const counts = m.verticalCounts || {};
    return VERTICAL_CONFIG.map((cfg) => ({
      ...cfg,
      count: Number(counts[cfg.key] ?? 0),
    })).filter((item) => {
      if (item.count > 0) return true;
      if (item.relevantCategories.includes("all")) return true;
      return item.relevantCategories.some((kw) => catSlug.includes(kw));
    });
  }, [m.verticalCounts, catSlug]);

  // Dynamic KPI cards tailored by business type & real provided data
  const kpiCards = useMemo(() => {
    const list: Array<{
      label: string;
      value: string;
      hint: string;
      href: string;
      icon: React.ComponentType<{ className?: string }>;
      tone: string;
    }> = [];

    if (sellerSummary.isAcademic && institutionData?.cards?.length) {
      for (const c of institutionData.cards) {
        list.push({
          label: c.label,
          value: c.value,
          hint: c.hint,
          href: "/workspace/students",
          icon: GraduationCap,
          tone: "border-l-indigo-500",
        });
      }
    }

    list.push(
      {
        label: "Service Bookings",
        value: String(m.bookingsTotal),
        hint: `${m.bookingsPending} pending • ${m.bookingsConfirmed} confirmed`,
        href: "/workspace/sales/bookings",
        icon: CalendarCheck2,
        tone: "border-l-cyan-500",
      },
      {
        label: "Orders & Commerce",
        value: String(m.ordersTotal),
        hint: `₹${m.ordersRevenue.toLocaleString("en-IN")} total • ${m.ordersPending} active`,
        href: "/workspace/sales/orders",
        icon: ShoppingCart,
        tone: "border-l-orange-500",
      },
      {
        label: "Customer Enquiries",
        value: String(m.enquiriesTotal),
        hint: `${m.enquiriesNew} awaiting follow-up`,
        href: "/workspace/sales/enquiries",
        icon: MessageSquare,
        tone: "border-l-sky-500",
      },
      {
        label: "Catalog & Listings",
        value: String(
          Object.values(m.verticalCounts || {}).reduce((acc, v) => acc + Number(v || 0), 0)
        ),
        hint: `${m.products} Products • ${m.services} Services`,
        href: "/workspace/marketing/products",
        icon: Package,
        tone: "border-l-emerald-500",
      },
      {
        label: "Work & Staff Tasks",
        value: String(m.tasksTotal),
        hint: `${m.tasksInProgress} in progress • ${m.staff} Staff`,
        href: "/workspace/operations/work",
        icon: Briefcase,
        tone: "border-l-violet-500",
      },
      {
        label: "Net Finance Cashflow",
        value: `₹${m.netCashflow.toLocaleString("en-IN")}`,
        hint: `₹${m.totalIncome.toLocaleString("en-IN")} in • ₹${m.totalExpense.toLocaleString("en-IN")} out`,
        href: "/workspace/finance/transactions",
        icon: IndianRupee,
        tone: "border-l-rose-500",
      }
    );

    return list.slice(0, 6);
  }, [m, sellerSummary.isAcademic, institutionData]);

  // Dynamic Quick Shortcuts filtered strictly by permissions & business type
  const quickShortcuts = useMemo(() => {
    const raw = [
      {
        title: "Bookings & Calendar",
        description: "Manage customer appointments and switch to live monthly calendar view.",
        href: "/workspace/sales/bookings",
        permHref: "/admin/sales/bookings",
        icon: CalendarCheck2,
        tone: "bg-cyan-500/10 text-cyan-600",
      },
      {
        title: "Orders & Fulfillment",
        description: "Track product orders, payment statuses, and customer deliveries.",
        href: "/workspace/sales/orders",
        permHref: "/admin/sales/orders",
        icon: ShoppingCart,
        tone: "bg-orange-500/10 text-orange-600",
      },
      {
        title: "Customer Enquiries",
        description: "Respond to direct storefront enquiries and open chats with leads.",
        href: "/workspace/sales/enquiries",
        permHref: "/admin/sales/enquiries",
        icon: MessageSquare,
        tone: "bg-sky-500/10 text-sky-600",
      },
      {
        title: "Work & Deliverables",
        description: "Assign tasks to team members and monitor hourly progress.",
        href: "/workspace/operations/work",
        permHref: "/admin/operations/work",
        icon: Briefcase,
        tone: "bg-violet-500/10 text-violet-600",
      },
      {
        title: "Manage Products",
        description: "Add or update catalog items, prices, stock, and SKUs.",
        href: "/workspace/marketing/products",
        permHref: "/admin/marketing/products",
        icon: Package,
        tone: "bg-emerald-500/10 text-emerald-600",
      },
      {
        title: "Manage Services",
        description: "Configure bookable services, pricing tiers, and durations.",
        href: "/workspace/marketing/services",
        permHref: "/admin/marketing/services",
        icon: Wrench,
        tone: "bg-indigo-500/10 text-indigo-600",
      },
      {
        title: "Finance & Invoices",
        description: "Record income receipts, expense bills, and GST invoices.",
        href: "/workspace/finance/transactions",
        permHref: "/admin/finance/transactions",
        icon: CreditCard,
        tone: "bg-rose-500/10 text-rose-600",
      },
      {
        title: "Staff & Permissions",
        description: "Manage employees, attendance logs, and role permissions.",
        href: "/workspace/staff",
        permHref: "/admin/staff",
        icon: Users,
        tone: "bg-amber-500/10 text-amber-600",
      },
    ];
    return raw.filter((item) => hasAdminPagePermission(user, item.permHref));
  }, [user]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* 1. Active Business Profile Hero Card */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-rose-950 to-slate-900 p-6 sm:p-7 text-white shadow-xl border border-rose-900/30 relative overflow-hidden">
        <div className="relative z-10 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4">
              {activeBiz?.logo_url ? (
                <img
                  src={activeBiz.logo_url}
                  alt={activeBiz.name}
                  className="size-16 rounded-2xl object-cover border-2 border-white/80 shadow-md shrink-0 bg-white"
                />
              ) : (
                <div className="size-16 rounded-2xl bg-white/10 text-white flex items-center justify-center font-black text-2xl border border-white/20 shrink-0">
                  {activeBiz?.name?.[0]?.toUpperCase() || <Building2 className="size-7" />}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className="bg-emerald-500 text-white font-bold text-[10px] gap-1">
                    <ShieldCheck className="size-3" /> {catName}
                  </Badge>
                  {activeBiz?.subcategory_name && (
                    <Badge variant="secondary" className="bg-white/15 text-white border-0 text-[10px]">
                      {activeBiz.subcategory_name}
                    </Badge>
                  )}
                  {activeBiz?.is_verified && (
                    <Badge variant="outline" className="border-emerald-400/60 text-emerald-300 text-[10px]">
                      Verified Store
                    </Badge>
                  )}
                  {refreshing && (
                    <Badge variant="outline" className="border-white/30 text-white/80 text-[10px]">
                      Syncing...
                    </Badge>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                  {greeting}, {user?.full_name || "Partner"}!
                </h1>

                <div className="flex items-center gap-3 text-xs text-white/80 flex-wrap">
                  <span className="font-bold text-white">
                    {activeBiz?.name || "Workspace Overview"}
                  </span>
                  {(activeBiz?.city || activeBiz?.state) && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5 text-rose-400" />
                      {[activeBiz.city, activeBiz.state].filter(Boolean).join(", ")}
                    </span>
                  )}
                  {activeBiz?.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="size-3.5 text-emerald-400" />
                      {activeBiz.phone}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-amber-300 font-semibold">
                    <Star className="size-3.5 fill-amber-300" />
                    {m.avgRating || "5.0"} ({m.reviewsCount} reviews) • {m.favoritesCount} saves
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button size="sm" asChild className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-1.5">
                <Link href="/workspace/sales/bookings">
                  <CalendarCheck2 className="size-3.5" /> Bookings ({m.bookingsTotal})
                </Link>
              </Button>
              <Button size="sm" variant="secondary" asChild className="text-xs font-bold gap-1.5">
                <Link href="/workspace/company">
                  <Settings className="size-3.5" /> Edit Business Data
                </Link>
              </Button>
              <AddBusinessProfileButton />
            </div>
          </div>

          {/* Multi-Business / Branch Switcher when multiple businesses exist */}
          {sellerSummary.businesses.length > 1 && (
            <div className="pt-4 border-t border-white/15 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                <Layers className="size-3.5 text-rose-400" /> Switch Active Business Workspace:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {sellerSummary.businesses.map((biz) => {
                  const isSel = Number(biz.id) === Number(activeBiz?.id);
                  return (
                    <button
                      key={biz.id}
                      type="button"
                      onClick={() => onSelectBusiness(Number(biz.id))}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSel
                          ? "bg-white text-slate-900 border-white shadow-md"
                          : "bg-white/10 text-white border-white/15 hover:bg-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold opacity-80 truncate">
                          {biz.category_name || "Business"}
                        </span>
                        {isSel && (
                          <Badge className="bg-emerald-600 text-white text-[9px]">Active</Badge>
                        )}
                      </div>
                      <p className="font-extrabold text-xs mt-1 truncate">{biz.name}</p>
                      <p className={`text-[10px] truncate ${isSel ? "text-slate-600" : "text-white/70"}`}>
                        {[biz.locality, biz.city].filter(Boolean).join(", ") || "Varanasi"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Dynamic Business KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((kpi) => {
          const IconComp = kpi.icon;
          return (
            <Link key={kpi.label} href={kpi.href}>
              <Card className={`p-3.5 h-full border-l-4 ${kpi.tone} hover:shadow-md transition-shadow cursor-pointer flex flex-col justify-between`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-muted-foreground leading-tight">
                    {kpi.label}
                  </span>
                  <IconComp className="size-4 text-muted-foreground shrink-0" />
                </div>
                <p className="text-xl font-black text-foreground mt-1.5">{kpi.value}</p>
                <span className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">{kpi.hint}</span>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* 3. Dynamic Business-Type Verticals & Provided Data */}
      <Card className="rounded-2xl border shadow-xs">
        <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <span>Catalog &amp; Provided Data — {catName}</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Modules adapted to your registered business type and active listings
            </CardDescription>
          </div>
          {sellerSummary.branches.length > 0 && (
            <Badge variant="outline" className="text-xs font-semibold">
              {sellerSummary.branches.length} Branch{sellerSummary.branches.length === 1 ? "" : "es"}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="p-4 pt-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {relevantVerticalCards.map((v) => {
              const IconComp = v.icon;
              return (
                <Link key={v.key} href={v.href}>
                  <div className="p-3 rounded-xl border bg-muted/20 hover:bg-primary/5 hover:border-primary/40 transition-colors flex items-center justify-between gap-2 cursor-pointer">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                        <IconComp className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{v.label}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {v.count > 0 ? `${v.count} active` : "Add listings"}
                        </p>
                      </div>
                    </div>
                    <Badge variant={v.count > 0 ? "default" : "outline"} className="text-xs font-bold shrink-0">
                      {v.count}
                    </Badge>
                  </div>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 4. Performance Trends & Live Finance Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8 rounded-2xl border shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="size-4 text-primary" />
              <span>6-Month Activity Trend ({activeBiz?.name || "Business"})</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Monthly customer bookings, marketplace orders, and incoming enquiries for your business
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2">
            <div className="h-56 w-full">
              {sellerSummary.monthlyChart?.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sellerSummary.monthlyChart}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month_label" fontSize={11} />
                    <YAxis fontSize={11} allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="bookings" fill="#06b6d4" radius={[4, 4, 0, 0]} name="Bookings" />
                    <Bar dataKey="orders" fill="#f97316" radius={[4, 4, 0, 0]} name="Orders" />
                    <Bar dataKey="enquiries" fill="#0ea5e9" radius={[4, 4, 0, 0]} name="Enquiries" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  No monthly activity recorded yet.
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 rounded-2xl border shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <IndianRupee className="size-4 text-emerald-600" />
              <span>Financial &amp; Commerce Summary</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Live cashflow and order/booking pipeline values
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-3 text-xs flex-1">
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 flex items-center justify-between">
              <span className="font-semibold text-emerald-900">Recorded Income</span>
              <span className="text-sm font-black text-emerald-700">₹{m.totalIncome.toLocaleString("en-IN")}</span>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/70 flex items-center justify-between">
              <span className="font-semibold text-rose-900">Recorded Expenses</span>
              <span className="text-sm font-black text-rose-700">₹{m.totalExpense.toLocaleString("en-IN")}</span>
            </div>
            <div className="p-3 rounded-xl bg-muted/50 border flex items-center justify-between">
              <span className="font-semibold text-foreground">Bookings Value</span>
              <span className="font-extrabold text-primary">₹{m.bookingsValue.toLocaleString("en-IN")}</span>
            </div>
            <div className="p-3 rounded-xl bg-muted/50 border flex items-center justify-between">
              <span className="font-semibold text-foreground">Orders Revenue</span>
              <span className="font-extrabold text-orange-600">₹{m.ordersRevenue.toLocaleString("en-IN")}</span>
            </div>
            <Button asChild size="sm" variant="outline" className="w-full h-8 text-xs font-bold">
              <Link href="/workspace/finance/transactions">
                Open Finance Ledger <ArrowRight className="size-3.5 ml-1" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* 5. Live Data Queues: Bookings, Orders, Enquiries, Work Tasks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Incoming Bookings */}
        <Card className="rounded-2xl border shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                <CalendarCheck2 className="size-4 text-cyan-600" />
                <span>Incoming Bookings &amp; Schedule</span>
              </CardTitle>
              <CardDescription className="text-[11px]">
                Latest customer bookings for {activeBiz?.name || "your store"}
              </CardDescription>
            </div>
            <Link href="/workspace/sales/bookings" className="text-xs font-bold text-primary hover:underline">
              View All ({m.bookingsTotal})
            </Link>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            {sellerSummary.recentBookings.length > 0 ? (
              sellerSummary.recentBookings.map((bk) => (
                <div key={bk.id} className="p-2.5 rounded-xl border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{bk.service_name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {bk.customer_name} • {bk.booking_date || "TBD"} {bk.booking_time ? `(${bk.booking_time})` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="outline" className="text-[10px] capitalize">{bk.status}</Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-muted-foreground text-xs">No bookings received yet.</p>
            )}
          </CardContent>
        </Card>

        {/* Recent Orders */}
        <Card className="rounded-2xl border shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                <ShoppingCart className="size-4 text-orange-600" />
                <span>Recent Customer Orders</span>
              </CardTitle>
              <CardDescription className="text-[11px]">
                Product &amp; catalog purchases made at your storefront
              </CardDescription>
            </div>
            <Link href="/workspace/sales/orders" className="text-xs font-bold text-primary hover:underline">
              View All ({m.ordersTotal})
            </Link>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            {sellerSummary.recentOrders.length > 0 ? (
              sellerSummary.recentOrders.map((ord) => (
                <div key={ord.id} className="p-2.5 rounded-xl border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">
                      {ord.order_number} — {ord.order_title || "Order"}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {ord.customer_name} • ₹{Number(ord.amount || 0).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {ord.fulfillment_status}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-muted-foreground text-xs">No orders recorded yet.</p>
            )}
          </CardContent>
        </Card>

        {/* Enquiries */}
        <Card className="rounded-2xl border shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                <MessageSquare className="size-4 text-sky-600" />
                <span>Customer Enquiries &amp; Leads</span>
              </CardTitle>
              <CardDescription className="text-[11px]">
                Direct questions and quotes requested by visitors
              </CardDescription>
            </div>
            <Link href="/workspace/sales/enquiries" className="text-xs font-bold text-primary hover:underline">
              View All ({m.enquiriesTotal})
            </Link>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            {sellerSummary.recentEnquiries.length > 0 ? (
              sellerSummary.recentEnquiries.map((enq) => (
                <div key={enq.id} className="p-2.5 rounded-xl border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">
                      {enq.customer_name} {enq.customer_phone ? `• ${enq.customer_phone}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground line-clamp-1">
                      {enq.message || enq.title || "Enquiry"}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">{enq.status || "new"}</Badge>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-muted-foreground text-xs">No enquiries received yet.</p>
            )}
          </CardContent>
        </Card>

        {/* Operations / Work Tasks */}
        <Card className="rounded-2xl border shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                <Briefcase className="size-4 text-violet-600" />
                <span>Team Operations &amp; Active Work</span>
              </CardTitle>
              <CardDescription className="text-[11px]">
                Staff deliverables &amp; assigned tasks across your workspace
              </CardDescription>
            </div>
            <Link href="/workspace/operations/work" className="text-xs font-bold text-primary hover:underline">
              Open Work ({m.tasksTotal})
            </Link>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            {sellerSummary.recentTasks.length > 0 ? (
              sellerSummary.recentTasks.map((t) => (
                <div key={t.id} className="p-2.5 rounded-xl border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{t.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {t.assigned_employee_name || "Unassigned"} {t.deadline ? `• Due ${String(t.deadline).slice(0, 10)}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {t.status || "pending"}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-muted-foreground text-xs">No active work items.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 6. Academic Students/Admissions Section (Shown ONLY for Education/Coaching Businesses with academic data) */}
      {sellerSummary.isAcademic &&
        institutionData?.latestRecords?.recentAdmissions &&
        institutionData.latestRecords.recentAdmissions.length > 0 && (
          <Card className="rounded-2xl border shadow-xs">
            <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <GraduationCap className="size-4 text-primary" />
                  <span>Recent Student Admissions &amp; Enrollments</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Latest enrollments in your institution programs
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="ghost" className="text-xs font-bold">
                <Link href="/workspace/students">View Students</Link>
              </Button>
            </CardHeader>
            <CardContent className="p-4 pt-2 grid gap-3 sm:grid-cols-3 text-xs">
              {institutionData.latestRecords.recentAdmissions.map((adm) => (
                <div key={adm.id} className="p-3 rounded-xl border bg-muted/20 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground">{adm.student_name}</span>
                    <Badge variant="outline" className="text-[10px]">{adm.status || "Active"}</Badge>
                  </div>
                  <p className="text-[11px] text-primary">{adm.program_name}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

      {/* 7. Quick Shortcuts (Permission-Filtered) */}
      {quickShortcuts.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-foreground">Quick Workspace Actions</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {quickShortcuts.map((sc) => {
              const IconComp = sc.icon;
              return (
                <Link key={sc.href} href={sc.href}>
                  <Card className="p-4 hover:border-primary/50 transition-all cursor-pointer h-full flex flex-col justify-between space-y-2">
                    <div className="space-y-2">
                      <div className={`p-2.5 rounded-xl w-fit ${sc.tone}`}>
                        <IconComp className="size-5" />
                      </div>
                      <h3 className="text-xs font-bold text-foreground">{sc.title}</h3>
                      <p className="text-[11px] text-muted-foreground">{sc.description}</p>
                    </div>
                    <span className="text-[11px] font-bold text-primary inline-flex items-center gap-1 pt-1">
                      Open <ArrowRight className="size-3" />
                    </span>
                  </Card>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 8. Recent Notifications */}
      {notifications.length > 0 && (
        <Card className="p-5 rounded-2xl border shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">Recent Activity &amp; Notifications</h2>
          </div>
          <div className="space-y-2">
            {notifications.map((n) => (
              <div key={n.notification_id} className="p-2.5 rounded-xl bg-muted/30 border text-xs flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-foreground">{n.title}</p>
                  <p className="text-muted-foreground text-[11px] line-clamp-1">{n.message}</p>
                </div>
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
