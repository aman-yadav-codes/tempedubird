"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  Building2,
  Briefcase,
  Package,
  Layers,
  CheckCircle2,
  Clock,
  MessageSquare,
  Star,
  CreditCard,
  TrendingUp,
  Globe,
  RefreshCw,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CalendarCheck2,
  ShoppingCart,
  Heart,
  Mail,
  Code2,
  Filter,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
} from "recharts";

type BusinessCategoryOption = {
  id: number;
  name: string;
  slug: string;
  business_count: number;
};

type CategoryBreakdownItem = {
  id: number;
  name: string;
  slug: string;
  businesses: number;
  products: number;
  services: number;
  bookings: number;
  orders: number;
  enquiries: number;
};

type VerticalBreakdownItem = {
  code: string;
  label: string;
  count: number;
};

type DashboardData = {
  filters?: {
    country: string;
    categoryId: number | null;
    selectedCategoryName: string | null;
  };
  businessCategories: BusinessCategoryOption[];
  categoryBreakdown: CategoryBreakdownItem[];
  verticalBreakdown: VerticalBreakdownItem[];
  statistics: {
    totalUsers: number;
    totalCustomers: number;
    totalBusinessOwners: number;
    totalProfessionals: number;
    totalBusinessListings: number;
    totalProfessionalProfiles: number;
    totalMasterProducts: number;
    totalMasterServices: number;
    totalVerifiedListings: number;
    pendingApprovals: number;
    totalReviews: number;
    totalEnquiries: number;
    totalBookings: number;
    totalOrders: number;
    totalSubscribers: number;
    totalFavorites: number;
    activeSubscriptions: number;
    totalRevenue: number;
  };
  countryAnalytics: {
    india: { businesses: number; professionals: number; products: number; services: number };
    usa: { businesses: number; professionals: number; products: number; services: number };
  };
  charts: Array<{
    month: string;
    registrations: number;
    businesses: number;
    professionals: number;
    enquiries: number;
    bookings: number;
    orders: number;
    revenue: number;
  }>;
  recentActivity: {
    users: any[];
    businesses: any[];
    professionals: any[];
    verificationRequests: any[];
    enquiries: any[];
    bookings: any[];
    orders: any[];
    reports: any[];
  };
};

export function PlatformAnalyticsDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [countryFilter, setCountryFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [chartMetric, setChartMetric] = useState<"growth" | "revenue" | "interactions" | "commerce">("growth");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const url = new URL("/api/admin/analytics/dashboard", window.location.origin);
      if (countryFilter !== "all") url.searchParams.set("country", countryFilter);
      if (categoryFilter !== "all") url.searchParams.set("categoryId", categoryFilter);
      const res = await fetch(url.toString(), { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load dashboard data");
      setData(json);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, [countryFilter, categoryFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = data?.statistics || {
    totalUsers: 0,
    totalCustomers: 0,
    totalBusinessOwners: 0,
    totalProfessionals: 0,
    totalBusinessListings: 0,
    totalProfessionalProfiles: 0,
    totalMasterProducts: 0,
    totalMasterServices: 0,
    totalVerifiedListings: 0,
    pendingApprovals: 0,
    totalReviews: 0,
    totalEnquiries: 0,
    totalBookings: 0,
    totalOrders: 0,
    totalSubscribers: 0,
    totalFavorites: 0,
    activeSubscriptions: 0,
    totalRevenue: 0,
  };

  const activeCategoryLabel = data?.filters?.selectedCategoryName || "All Business Types";

  return (
    <div className="space-y-6">
      {/* Top Header & Dynamic Business-Type / Country Filters */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">System Dashboard &amp; Analytics</h1>
            <Badge variant="outline" className="text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
              Live DB Aggregations
            </Badge>
            {categoryFilter !== "all" && (
              <Badge className="text-xs bg-primary text-primary-foreground">
                {activeCategoryLabel}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Dynamic ecosystem metrics, category performance, bookings, orders, and listings filtered by business type &amp; region.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-background border rounded-md px-2.5 py-1 text-xs">
            <Filter className="size-3.5 text-primary" />
            <span className="font-medium text-muted-foreground">Business Type:</span>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-7 border-0 p-0 text-xs shadow-none min-w-[155px] font-semibold">
                <SelectValue placeholder="All Business Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Business Types</SelectItem>
                {(data?.businessCategories || []).map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                    {cat.name} ({cat.business_count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5 bg-background border rounded-md px-2.5 py-1 text-xs">
            <Globe className="size-3.5 text-muted-foreground" />
            <span className="font-medium text-muted-foreground">Country:</span>
            <Select value={countryFilter} onValueChange={setCountryFilter}>
              <SelectTrigger className="h-7 border-0 p-0 text-xs shadow-none w-28 font-semibold">
                <SelectValue placeholder="All Countries" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Global (All)</SelectItem>
                <SelectItem value="IN">India (INR)</SelectItem>
                <SelectItem value="US">USA (USD)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {categoryFilter !== "all" && (
            <Button variant="ghost" size="sm" onClick={() => setCategoryFilter("all")} className="h-8 text-xs">
              Reset Filter
            </Button>
          )}

          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="h-8 gap-1.5 text-xs">
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Platform Admin Quick Actions */}
      <Card className="bg-muted/30 border shadow-none">
        <CardContent className="p-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Platform Quick Actions:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/content/categories">
                  <Plus className="size-3" /> Categories
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/marketing/products">
                  <Package className="size-3" /> Products
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/marketing/services">
                  <Briefcase className="size-3" /> Services
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/bookings">
                  <CalendarCheck2 className="size-3" /> Bookings ({stats.totalBookings})
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/orders">
                  <ShoppingCart className="size-3" /> Orders ({stats.totalOrders})
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/enquiries">
                  <MessageSquare className="size-3" /> Enquiries ({stats.totalEnquiries})
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/seo-schema">
                  <Code2 className="size-3" /> SEO Schema
                </Link>
              </Button>
              <Button asChild size="sm" variant="secondary" className="h-7 text-xs gap-1">
                <Link href="/platformadmin/profiles">
                  <Clock className="size-3 text-amber-500" /> Verify Pending ({stats.pendingApprovals})
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Core Metric Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <Card className="p-3 border-l-4 border-l-blue-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Total Users</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalUsers.toLocaleString()}</h3>
            <Users className="size-4 text-blue-500 opacity-80" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">{stats.totalCustomers} customers</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-indigo-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Businesses</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalBusinessListings.toLocaleString()}</h3>
            <Building2 className="size-4 text-indigo-500 opacity-80" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">{stats.totalBusinessOwners} owners</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-purple-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Professionals</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalProfessionalProfiles.toLocaleString()}</h3>
            <Briefcase className="size-4 text-purple-500 opacity-80" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">{stats.totalProfessionals} owners</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-emerald-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">
            {categoryFilter !== "all" ? "Category Products" : "Products Catalog"}
          </p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalMasterProducts.toLocaleString()}</h3>
            <Package className="size-4 text-emerald-500 opacity-80" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Active inventory</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-teal-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">
            {categoryFilter !== "all" ? "Category Services" : "Services Catalog"}
          </p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalMasterServices.toLocaleString()}</h3>
            <Layers className="size-4 text-teal-500 opacity-80" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Offered services</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-green-600 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Verified / Pending</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold text-green-700 dark:text-green-400">
              {stats.totalVerifiedListings} <span className="text-xs font-semibold text-amber-600">/ {stats.pendingApprovals}</span>
            </h3>
            <CheckCircle2 className="size-4 text-green-600" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Verified vs awaiting review</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-cyan-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Bookings</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalBookings.toLocaleString()}</h3>
            <CalendarCheck2 className="size-4 text-cyan-500" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Appointments &amp; slots</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-orange-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Orders</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalOrders.toLocaleString()}</h3>
            <ShoppingCart className="size-4 text-orange-500" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Marketplace orders</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-sky-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Enquiries</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalEnquiries.toLocaleString()}</h3>
            <MessageSquare className="size-4 text-sky-500" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Lead submissions</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-yellow-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Reviews &amp; Favs</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">
              {stats.totalReviews.toLocaleString()} <span className="text-xs font-semibold text-rose-500">/ {stats.totalFavorites}</span>
            </h3>
            <Heart className="size-4 text-rose-500" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Reviews &amp; saved favorites</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-rose-500 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Subscribers</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-xl font-bold">{stats.totalSubscribers.toLocaleString()}</h3>
            <Mail className="size-4 text-rose-500" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">{stats.activeSubscriptions} active plans</p>
        </Card>

        <Card className="p-3 border-l-4 border-l-emerald-600 shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Recorded Revenue</p>
          <div className="flex items-baseline justify-between mt-1">
            <h3 className="text-lg font-bold text-emerald-600">
              ₹{stats.totalRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            </h3>
            <TrendingUp className="size-4 text-emerald-600" />
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {categoryFilter !== "all" ? "Filtered booking & order value" : "Settled finance income"}
          </p>
        </Card>
      </div>

      {/* Country Breakdown Cards & Dynamic Growth Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          <Card>
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">India Network (IN)</CardTitle>
                  <CardDescription className="text-xs">INR (₹) Ecosystem • {activeCategoryLabel}</CardDescription>
                </div>
                <Badge variant="outline" className="text-xs">Active</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 text-xs">
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Registered Businesses</span>
                <span className="font-semibold">{data?.countryAnalytics.india.businesses || 0}</span>
              </div>
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Individual Professionals</span>
                <span className="font-semibold">{data?.countryAnalytics.india.professionals || 0}</span>
              </div>
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Active Products</span>
                <span className="font-semibold">{data?.countryAnalytics.india.products || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Active Services</span>
                <span className="font-semibold">{data?.countryAnalytics.india.services || 0}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">United States Network (US)</CardTitle>
                  <CardDescription className="text-xs">USD ($) Ecosystem • {activeCategoryLabel}</CardDescription>
                </div>
                <Badge variant="outline" className="text-xs">Active</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 text-xs">
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Registered Businesses</span>
                <span className="font-semibold">{data?.countryAnalytics.usa.businesses || 0}</span>
              </div>
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Individual Professionals</span>
                <span className="font-semibold">{data?.countryAnalytics.usa.professionals || 0}</span>
              </div>
              <div className="flex justify-between border-b pb-1.5">
                <span className="text-muted-foreground">Active Products</span>
                <span className="font-semibold">{data?.countryAnalytics.usa.products || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Active Services</span>
                <span className="font-semibold">{data?.countryAnalytics.usa.services || 0}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Trailing 6-Month Live Charts */}
        <Card className="lg:col-span-2">
          <CardHeader className="p-4 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Ecosystem Growth Trends (Last 6 Months)</CardTitle>
              <CardDescription className="text-xs">
                Real monthly trajectory for {activeCategoryLabel.toLowerCase()} across listings, bookings, orders, and revenue
              </CardDescription>
            </div>
            <div className="flex gap-1 bg-muted p-0.5 rounded-md text-xs flex-wrap">
              <button
                type="button"
                onClick={() => setChartMetric("growth")}
                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                  chartMetric === "growth" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Growth
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("commerce")}
                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                  chartMetric === "commerce" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Bookings &amp; Orders
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("interactions")}
                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                  chartMetric === "interactions" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Enquiries
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("revenue")}
                className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                  chartMetric === "revenue" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                Revenue
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-2">
            <div className="h-64 w-full">
              {data?.charts && data.charts.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  {chartMetric === "revenue" ? (
                    <BarChart data={data.charts}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="month" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip formatter={(val: any) => [`₹${Number(val).toLocaleString("en-IN")}`, "Revenue"]} />
                      <Bar dataKey="revenue" fill="#10b981" radius={[4, 4, 0, 0]} name="Revenue" />
                    </BarChart>
                  ) : chartMetric === "commerce" ? (
                    <BarChart data={data.charts}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="month" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="bookings" fill="#06b6d4" radius={[4, 4, 0, 0]} name="Bookings" />
                      <Bar dataKey="orders" fill="#f97316" radius={[4, 4, 0, 0]} name="Orders" />
                    </BarChart>
                  ) : chartMetric === "interactions" ? (
                    <AreaChart data={data.charts}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="month" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Area type="monotone" dataKey="enquiries" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.2} name="Customer Enquiries" />
                    </AreaChart>
                  ) : (
                    <AreaChart data={data.charts}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="month" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="registrations" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} name="Users" />
                      <Area type="monotone" dataKey="businesses" stroke="#6366f1" fill="#6366f1" fillOpacity={0.15} name="Businesses" />
                      <Area type="monotone" dataKey="professionals" stroke="#a855f7" fill="#a855f7" fillOpacity={0.15} name="Professionals" />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  No time series data available
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Business-Type Breakdown & Vertical Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base">Performance by Business Type</CardTitle>
            <CardDescription className="text-xs">
              Click any business category to filter platform-wide analytics dynamically.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2">
            <div className="divide-y text-xs">
              {(data?.categoryBreakdown || []).map((cat) => {
                const isSelected = categoryFilter === String(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(isSelected ? "all" : String(cat.id))}
                    className={`w-full py-2.5 px-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <Building2 className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate font-semibold">{cat.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end text-[11px]">
                      <Badge variant="outline">{cat.businesses} Biz</Badge>
                      <Badge variant="secondary">{cat.products} Prod</Badge>
                      <Badge variant="secondary">{cat.services} Svc</Badge>
                      {(cat.bookings > 0 || cat.orders > 0) && (
                        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0">
                          {cat.bookings} Bk • {cat.orders} Ord
                        </Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base">Vertical Listings Breakdown</CardTitle>
            <CardDescription className="text-xs">
              Active listings across every vertical for {activeCategoryLabel}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2.5 text-xs">
            {(data?.verticalBreakdown || []).map((v) => (
              <div key={v.code} className="space-y-1">
                <div className="flex items-center justify-between font-medium">
                  <span className="text-foreground">{v.label}</span>
                  <span className="font-bold">{v.count.toLocaleString()}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        v.count > 0
                          ? Math.max(8, (v.count / Math.max(1, ...(data?.verticalBreakdown || []).map((x) => x.count))) * 100)
                          : 0
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity Live Stream */}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base">Recent Platform Activity Stream</CardTitle>
          <CardDescription className="text-xs">
            Live records across businesses, professionals, bookings, orders, enquiries, and moderation
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 pt-2">
          <Tabs defaultValue="businesses" className="w-full">
            <TabsList className="flex flex-wrap w-full max-w-2xl text-xs h-auto gap-1 p-1">
              <TabsTrigger value="businesses" className="text-xs">Businesses</TabsTrigger>
              <TabsTrigger value="professionals" className="text-xs">Professionals</TabsTrigger>
              <TabsTrigger value="bookings" className="text-xs">Bookings ({data?.recentActivity?.bookings?.length || 0})</TabsTrigger>
              <TabsTrigger value="orders" className="text-xs">Orders ({data?.recentActivity?.orders?.length || 0})</TabsTrigger>
              <TabsTrigger value="enquiries" className="text-xs">Enquiries</TabsTrigger>
              <TabsTrigger value="approvals" className="text-xs">Approvals</TabsTrigger>
              <TabsTrigger value="reports" className="text-xs">Reports</TabsTrigger>
            </TabsList>

            <TabsContent value="businesses" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.businesses?.length ? (
                  data.recentActivity.businesses.map((b) => (
                    <div key={b.id} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="size-4 text-indigo-500" />
                        <div>
                          <p className="font-semibold text-foreground">{b.name}</p>
                          <p className="text-muted-foreground text-[11px]">
                            {b.category_name || "Business"} • {b.city || "Unknown City"} • {b.country_code || "IN"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {b.is_verified ? (
                          <Badge variant="outline" className="text-[10px] bg-green-50 text-green-700 border-green-200">Verified</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">Unverified</Badge>
                        )}
                        <span className="text-[11px] text-muted-foreground">{new Date(b.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No businesses match current filter</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="professionals" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.professionals?.length ? (
                  data.recentActivity.professionals.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Briefcase className="size-4 text-purple-500" />
                        <div>
                          <p className="font-semibold text-foreground">{p.name}</p>
                          <p className="text-muted-foreground text-[11px]">{p.profession_type || "Professional"} • {p.city || "Remote"}</p>
                        </div>
                      </div>
                      <span className="text-[11px] text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</span>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No professionals match current filter</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="bookings" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.bookings?.length ? (
                  data.recentActivity.bookings.map((bk) => (
                    <div key={bk.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CalendarCheck2 className="size-4 text-cyan-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {bk.service_name} ({bk.booking_number})
                          </p>
                          <p className="text-muted-foreground text-[11px] truncate">
                            {bk.customer_name} • {bk.business_name || "Store"} • {bk.booking_date} {bk.booking_time}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">₹{Number(bk.amount || 0).toLocaleString("en-IN")}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">{bk.status}</Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No bookings found for current filter</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="orders" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.orders?.length ? (
                  data.recentActivity.orders.map((ord) => (
                    <div key={ord.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShoppingCart className="size-4 text-orange-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {ord.order_number} — {ord.order_title || "Marketplace Order"}
                          </p>
                          <p className="text-muted-foreground text-[11px] truncate">
                            {ord.customer_name} • {ord.business_name || "Store"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">₹{Number(ord.amount || 0).toLocaleString("en-IN")}</span>
                        <Badge variant="outline" className="text-[10px]">{ord.fulfillment_status || "Received"}</Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No orders found for current filter</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="enquiries" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.enquiries?.length ? (
                  data.recentActivity.enquiries.map((enq) => (
                    <div key={enq.id} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="size-4 text-sky-500" />
                        <div>
                          <p className="font-semibold text-foreground">{enq.customer_name || "Customer"}</p>
                          <p className="text-muted-foreground text-[11px] line-clamp-1">
                            {enq.business_name ? `${enq.business_name}: ` : ""}{enq.message}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[10px]">{enq.status || "new"}</Badge>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No enquiries found</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="approvals" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.verificationRequests?.length ? (
                  data.recentActivity.verificationRequests.map((req, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="size-4 text-amber-500" />
                        <div>
                          <p className="font-semibold text-foreground">{req.name}</p>
                          <p className="text-muted-foreground text-[11px]">{req.type === "business" ? "Business Listing" : "Professional Profile"} pending review</p>
                        </div>
                      </div>
                      <Button asChild size="sm" variant="outline" className="h-6 text-[11px]">
                        <Link href="/platformadmin/profiles">Review</Link>
                      </Button>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No pending verification requests</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="reports" className="pt-3">
              <div className="divide-y text-xs">
                {data?.recentActivity?.reports?.length ? (
                  data.recentActivity.reports.map((rep) => (
                    <div key={rep.id} className="py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="size-4 text-rose-500" />
                        <div>
                          <p className="font-semibold text-foreground">{rep.report_reason || "Misleading Listing"}</p>
                          <p className="text-muted-foreground text-[11px]">Reported by {rep.reporter_name || "Anonymous"}</p>
                        </div>
                      </div>
                      <Badge variant="destructive" className="text-[10px]">{rep.status || "pending"}</Badge>
                    </div>
                  ))
                ) : (
                  <p className="py-4 text-center text-muted-foreground text-xs">No active reports</p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
