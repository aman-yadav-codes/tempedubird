"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ColumnDef, PaginationState } from "@tanstack/react-table";
import { OpenSalesChatButton } from "@/components/sales/open-sales-chat-button";
import { SalesDirectionTabs, type SalesDirectionFilter } from "@/components/sales/sales-direction-tabs";
import {
    ArrowUpDown,
    BookOpen,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    DollarSign,
    Download,
    Globe,
    GraduationCap,
    HelpCircle,
    Loader2,
    Mail,
    MessageSquare,
    MoreHorizontal,
    Package,
    PhoneCall,
    Plus,
    Search,
    Sparkles,
    UserCheck,
    Users,
    ExternalLink,
    Store,
    User,
} from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProgressiveSave } from "@/hooks/use-progressive-save";
import { ProgressiveSaveIndicator } from "@/components/shared/progressive-save-indicator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminGuard } from "@/hooks/use-admin-guard";
import { useAuthStore } from "@/store";
import { useActiveInstitution } from "@/hooks/use-active-institution";
import { readJsonResponse } from "@/lib/api/read-json-response";
import { isCustomerUser, isPlatformAdminUser, isPortalUserWithoutBusiness } from "@/lib/auth/permissions";

export type MarketingPackage = {
    id: number;
    name: string;
    package_for: string;
    package_for_types?: string[];
    price: number;
    price_unit: string;
    price_monthly: number | null;
    price_yearly: number | null;
    price_once: number | null;
    storage_limit_gb: number | null;
    validity_count: number;
    validity_unit: string;
    description: string | null;
    is_active: boolean;
};

export type SalesProgramOption = {
    id: number;
    title: string;
    duration_value?: number | null;
    duration_unit?: string | null;
    seats_available?: number | null;
    teaching_method?: string | null;
    languages?: string | null;
    categories?: string | null;
    board_name?: string | null;
    fee_components?: Array<{
        id?: number;
        title: string;
        amount: number;
        unit?: string | null;
        payment_mode?: string | null;
        discount_type?: string | null;
        discount_value?: number | null;
        final_amount?: number | null;
        installments_count?: number | null;
    }> | null;
};

type EnquiryRecord = {
    id: number;
    student_name: string;
    parent_name?: string | null;
    parent_phone?: string | null;
    parent_email?: string | null;
    child_name?: string | null;
    email?: string | null;
    phone: string;
    preferred_program?: string | null;
    enquiry_type?: "package" | "program" | string;
    package_id?: number | null;
    package_name?: string | null;
    package_price?: string | null;
    package_for?: string | null;
    package_validity?: string | null;
    metadata?: any;
    source: string;
    status: EnquiryStatusValue;
    notes?: string | null;
    created_at: string;
    updated_at?: string;
    institution_id?: number | null;
    business_id?: number | null;
    professional_id?: number | null;
    institution_name?: string | null;
    store_name?: string | null;
    seller_name?: string | null;
    source_url?: string | null;
    direction?: "received" | "sent";
    is_seller?: boolean;
};

type EnquiryStatusValue =
    | "new"
    | "qualified"
    | "garbage"
    | "contacted"
    | "waiting_for_response"
    | "negotiation"
    | "won"
    | "lost";

const ENQUIRY_STATUSES: Array<{
    value: EnquiryStatusValue;
    label: string;
    className: string;
}> = [
    { value: "new", label: "New Enquiry", className: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300" },
    { value: "qualified", label: "Qualified", className: "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" },
    { value: "garbage", label: "Garbage", className: "border-zinc-500/30 bg-zinc-500/10 text-zinc-600 dark:text-zinc-300" },
    { value: "contacted", label: "Contacted", className: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-300" },
    { value: "waiting_for_response", label: "Waiting for Response", className: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300" },
    { value: "negotiation", label: "Negotiation", className: "border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-300" },
    { value: "won", label: "Won", className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" },
    { value: "lost", label: "Lost", className: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300" },
];

function formatDate(value: string) {
    return new Date(value).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function EnquiryStatusBadge({ status }: { status: EnquiryStatusValue }) {
    const s = ENQUIRY_STATUSES.find((item) => item.value === status) ?? ENQUIRY_STATUSES[0];
    return (
        <Badge variant="outline" className={`font-medium ${s.className}`}>
            {s.label}
        </Badge>
    );
}

export default function SalesEnquiriesPage() {
    useAdminGuard();
    const { user, accessToken } = useAuthStore();
    const { activeInstitution, activeInstitutionId, defaultEnvInstitutionId } = useActiveInstitution();

    // Check if on Platform Admin side or platform admin staff
    const pathname = typeof window !== "undefined" ? window.location.pathname : "";
    const isPlatformSide = useMemo(() => {
        if (pathname.includes("/platformadmin")) return true;
        if (pathname.includes("/workspace")) return false;
        return isPlatformAdminUser(user);
    }, [pathname, user]);

    const isCustomerOnly = useMemo(
        () => Boolean(user && !isPlatformSide && (isPortalUserWithoutBusiness(user) || isCustomerUser(user))),
        [user, isPlatformSide]
    );

    const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [scopeFilter, setScopeFilter] = useState<"platform" | "businesses">("platform");
    const [scopeCounts, setScopeCounts] = useState<{ platform: number; businesses: number; all: number }>({
        platform: 0,
        businesses: 0,
        all: 0,
    });
    const [directionFilter, setDirectionFilter] = useState<SalesDirectionFilter>(
        isPlatformSide ? "all" : isCustomerOnly ? "sent" : "received"
    );

    useEffect(() => {
        if (isPlatformSide) {
            setDirectionFilter("all");
        } else if (isCustomerOnly) {
            setDirectionFilter("sent");
        }
    }, [isPlatformSide, isCustomerOnly]);
    const [timeframeFilter, setTimeframeFilter] = useState<string>("all");
    const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
    const [totalRows, setTotalRows] = useState(0);

    // Modal dialog states for New Enquiry (aligned with Contact Us enquiry form)
    const [createOpen, setCreateOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formEnquiryFor, setFormEnquiryFor] = useState("General Business Enquiry");
    const [formName, setFormName] = useState("");
    const [formParent, setFormParent] = useState("");
    const [formPhone, setFormPhone] = useState("");
    const [formEmail, setFormEmail] = useState("");
    const [formEnquiryType, setFormEnquiryType] = useState<"package" | "program">("package");
    const [formPackageId, setFormPackageId] = useState("");
    const [formProgram, setFormProgram] = useState("");
    const [formSource, setFormSource] = useState("Contact Us Form");
    const [formNotes, setFormNotes] = useState("");

    // Packages list fetched from marketing packages API
    const [packagesList, setPackagesList] = useState<MarketingPackage[]>([]);
    const [loadingPackages, setLoadingPackages] = useState(false);

    const fetchPackages = useCallback(async () => {
        if (!accessToken) return;
        setLoadingPackages(true);
        try {
            const res = await fetch(`/api/admin/marketing/packages?limit=100`, {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            const json = await readJsonResponse<{ packages?: MarketingPackage[]; error?: string }>(res);
            if (res.ok && json.packages) {
                setPackagesList(json.packages);
            }
        } catch {
            // fallback
        } finally {
            setLoadingPackages(false);
        }
    }, [accessToken]);

    useEffect(() => {
        fetchPackages();
    }, [fetchPackages]);

    // Initialize enquiry type when modal opens (platform defaults to package)
    useEffect(() => {
        if (createOpen) {
            setFormEnquiryType(isPlatformSide ? "package" : "program");
            if (isPlatformSide && packagesList.length > 0 && !formPackageId) {
                setFormPackageId(String(packagesList[0].id));
            }
        }
    }, [createOpen, isPlatformSide, packagesList, formPackageId]);

    const enquiryFormState = useMemo(() => ({
        formName,
        formParent,
        formPhone,
        formEmail,
        formEnquiryType,
        formPackageId,
        formProgram,
        formSource,
        formNotes,
    }), [formName, formParent, formPhone, formEmail, formEnquiryType, formPackageId, formProgram, formSource, formNotes]);

    const { saveStatus: enquirySaveStatus, clearDraft: clearEnquiryDraft } = useProgressiveSave({
        formKey: "sales_enquiry:new",
        formState: enquiryFormState,
        enabled: createOpen,
        onRestore: (draft) => {
            if (draft.formName) setFormName(draft.formName);
            if (draft.formParent) setFormParent(draft.formParent);
            if (draft.formPhone) setFormPhone(draft.formPhone);
            if (draft.formEmail) setFormEmail(draft.formEmail);
            if (draft.formEnquiryType) setFormEnquiryType(draft.formEnquiryType);
            if (draft.formPackageId) setFormPackageId(draft.formPackageId);
            if (draft.formProgram) setFormProgram(draft.formProgram);
            if (draft.formSource) setFormSource(draft.formSource);
            if (draft.formNotes) setFormNotes(draft.formNotes);
        },
    });

    // Programs list fetched from institution admin
    const [programsOptions, setProgramsOptions] = useState<SalesProgramOption[]>([]);
    const [loadingPrograms, setLoadingPrograms] = useState(false);

    // Details & Status update dialog
    const [selectedEnquiry, setSelectedEnquiry] = useState<EnquiryRecord | null>(null);
    const [statusDialogEnquiry, setStatusDialogEnquiry] = useState<EnquiryRecord | null>(null);
    const [updateStatus, setUpdateStatus] = useState<EnquiryStatusValue>("contacted");
    const [updateNotes, setUpdateNotes] = useState("");
    const [updating, setUpdating] = useState(false);

    const scopedBizId = useMemo(() => {
        if (isPlatformSide || isCustomerOnly) return "";
        return String(activeInstitutionId || defaultEnvInstitutionId || "");
    }, [isPlatformSide, isCustomerOnly, activeInstitutionId, defaultEnvInstitutionId]);

    const fetchEnquiries = useCallback(async () => {
        if (!accessToken) return;
        setLoading(true);
        try {
            const params = new URLSearchParams({
                limit: String(pagination.pageSize),
                offset: String(pagination.pageIndex * pagination.pageSize),
            });
            if (searchTerm.trim()) params.set("search", searchTerm.trim());
            if (statusFilter !== "all") params.set("status", statusFilter);
            if (!isPlatformSide) {
                params.set("direction", directionFilter);
            } else if (directionFilter !== "all") {
                params.set("direction", directionFilter);
            }
            if (directionFilter !== "sent" && !isPlatformSide && scopedBizId) {
                params.set("businessId", scopedBizId);
            } else if (isPlatformSide) {
                params.set("scope", scopeFilter);
            }

            const res = await fetch(`/api/admin/sales/enquiries?${params.toString()}`, {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    ...(directionFilter !== "sent" && scopedBizId ? { "x-business-id": scopedBizId, "x-institution-id": scopedBizId } : {}),
                },
            });
            const json = await readJsonResponse<{
                data?: EnquiryRecord[];
                total?: number;
                scopeCounts?: { platform: number; businesses: number; all: number };
                error?: string;
            }>(res);
            if (!res.ok) throw new Error(json.error || "Failed to load enquiries");
            setEnquiries(json.data || []);
            setTotalRows(json.total || (json.data || []).length);
            if (json.scopeCounts) {
                setScopeCounts(json.scopeCounts);
            }
        } catch (err: unknown) {
            setEnquiries([]);
            setTotalRows(0);
            toast.error(err instanceof Error ? err.message : "Failed to load enquiries");
        } finally {
            setLoading(false);
        }
    }, [accessToken, pagination.pageIndex, pagination.pageSize, searchTerm, statusFilter, isPlatformSide, scopedBizId, scopeFilter, directionFilter]);

    useEffect(() => {
        fetchEnquiries();
    }, [fetchEnquiries]);

    const fetchPrograms = useCallback(async () => {
        if (!accessToken) return;
        setLoadingPrograms(true);
        try {
            const res = await fetch(`/api/admin/institutions/programs?limit=100`, {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            const json = await readJsonResponse<{ data?: SalesProgramOption[]; error?: string }>(res);
            if (res.ok && json.data) {
                setProgramsOptions(json.data);
            }
        } catch {
            // fallback
        } finally {
            setLoadingPrograms(false);
        }
    }, [accessToken]);

    useEffect(() => {
        fetchPrograms();
    }, [fetchPrograms]);

    const selectedPackageObj = useMemo(() => {
        return packagesList.find(
            (p) => String(p.id) === formPackageId || p.name.toLowerCase() === formPackageId.toLowerCase()
        );
    }, [packagesList, formPackageId]);

    const handleCreateEnquiry = async () => {
        if (!formName.trim()) {
            toast.error("Please enter applicant / student name");
            return;
        }
        if (!formPhone.trim()) {
            toast.error("Please enter contact phone number");
            return;
        }
        if (formEnquiryType === "package" && !formPackageId && packagesList.length > 0) {
            toast.error("Please select a package");
            return;
        }

        setSaving(true);
        try {
            const selectedPkg = selectedPackageObj || packagesList.find(
                (p) => String(p.id) === formPackageId || p.name.toLowerCase() === formPackageId.toLowerCase()
            );

            const packagePriceDisplay = selectedPkg
                ? (selectedPkg.price_yearly
                    ? `₹${Number(selectedPkg.price_yearly).toLocaleString()}/yr`
                    : selectedPkg.price_monthly
                    ? `₹${Number(selectedPkg.price_monthly).toLocaleString()}/mo`
                    : selectedPkg.price
                    ? `₹${Number(selectedPkg.price).toLocaleString()}/${selectedPkg.price_unit || "mo"}`
                    : null)
                : null;

            const res = await fetch(`/api/admin/sales/enquiries`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                    ...(scopedBizId ? { "x-business-id": scopedBizId, "x-institution-id": scopedBizId } : {}),
                },
                body: JSON.stringify({
                    business_id: scopedBizId ? Number(scopedBizId) : null,
                    institution_id: scopedBizId ? Number(scopedBizId) : null,
                    student_name: formName,
                    parent_name: formParent,
                    phone: formPhone,
                    email: formEmail,
                    enquiry_for: formEnquiryFor,
                    enquiry_type: formEnquiryType,
                    package_id: selectedPkg?.id || null,
                    package_name: selectedPkg?.name || (formEnquiryType === "package" ? formPackageId : null),
                    package_price: packagePriceDisplay,
                    package_for: selectedPkg?.package_for || null,
                    package_validity: selectedPkg
                        ? `${selectedPkg.validity_count} ${selectedPkg.validity_unit || "month"}`
                        : null,
                    package_price_num: selectedPkg?.price_yearly || selectedPkg?.price_monthly || selectedPkg?.price || null,
                    preferred_program: formEnquiryType === "package" ? (selectedPkg?.name || formPackageId) : (formProgram || formEnquiryFor),
                    source: formSource,
                    notes: formNotes,
                }),
            });
            const json = await readJsonResponse<{ data?: EnquiryRecord; error?: string }>(res);
            if (!res.ok) throw new Error(json.error || "Failed to add enquiry");
            toast.success(formEnquiryType === "package" ? "Package enquiry recorded successfully" : "New enquiry recorded successfully");
            setCreateOpen(false);
            setFormEnquiryFor("General Business Enquiry");
            setFormName("");
            setFormParent("");
            setFormPhone("");
            setFormEmail("");
            setFormProgram("");
            setFormPackageId("");
            setFormNotes("");
            fetchEnquiries();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to record enquiry");
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateStatus = async () => {
        if (!statusDialogEnquiry || !accessToken) return;
        setUpdating(true);
        try {
            const res = await fetch(`/api/admin/sales/enquiries/${statusDialogEnquiry.id}`, {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    status: updateStatus,
                    notes: updateNotes,
                }),
            });
            const json = await readJsonResponse<{ error?: string }>(res);
            if (!res.ok) throw new Error(json.error || "Failed to update enquiry status");
            toast.success("Enquiry status updated");
            setStatusDialogEnquiry(null);
            fetchEnquiries();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to update enquiry");
        } finally {
            setUpdating(false);
        }
    };

    const selectedProgramObj = useMemo(() => {
        return programsOptions.find((p) => p.title === formProgram || String(p.id) === formProgram);
    }, [programsOptions, formProgram]);

    const uniquePrograms = useMemo(() => {
        const seen = new Set<string>();
        const list: SalesProgramOption[] = [];
        for (const p of programsOptions) {
            const cleanTitle = p.title?.trim();
            if (cleanTitle && !seen.has(cleanTitle)) {
                seen.add(cleanTitle);
                list.push(p);
            }
        }
        return list;
    }, [programsOptions]);

    const displayedEnquiries = useMemo(() => {
        if (timeframeFilter === "all") return enquiries;
        return enquiries.filter((e) => {
            if (!e.created_at) return true;
            const date = new Date(e.created_at);
            if (isNaN(date.getTime())) return true;
            const diffDays = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24);
            if (timeframeFilter === "weekly") return diffDays <= 7;
            if (timeframeFilter === "monthly") return diffDays <= 30;
            if (timeframeFilter === "yearly") return diffDays <= 365;
            return true;
        });
    }, [enquiries, timeframeFilter]);

    const stats = useMemo(() => {
        const total = displayedEnquiries.length;
        const newCount = displayedEnquiries.filter((e) => e.status === "new").length;
        const inProgress = displayedEnquiries.filter((e) => ["contacted", "qualified", "waiting_for_response", "negotiation"].includes(e.status)).length;
        const converted = displayedEnquiries.filter((e) => e.status === "won").length;
        return { total, newCount, inProgress, converted };
    }, [displayedEnquiries]);

    const columns: ColumnDef<EnquiryRecord>[] = useMemo(() => [
        {
            id: "select",
            header: ({ table }) => (
                <Checkbox
                    checked={table.getIsAllPageRowsSelected()}
                    onCheckedChange={(val) => table.toggleAllPageRowsSelected(!!val)}
                />
            ),
            cell: ({ row }) => (
                <Checkbox
                    checked={row.getIsSelected()}
                    onCheckedChange={(val) => row.toggleSelected(!!val)}
                />
            ),
        },
        {
            accessorKey: "student_name",
            header: "Applicant / Student",
            cell: ({ row }) => (
                <div className="space-y-0.5">
                    <p className="font-bold text-foreground text-sm">{row.original.student_name}</p>
                    {row.original.parent_name && (
                        <div className="flex items-center gap-1 text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
                            <span>👨‍👩‍👧 Parent: {row.original.parent_name}</span>
                            {row.original.parent_phone && <span>({row.original.parent_phone})</span>}
                        </div>
                    )}
                </div>
            ),
        },
        {
            accessorKey: "store_name",
            header: "Seller & Store",
            cell: ({ row }) => {
                const isPlatformEnquiry =
                    !row.original.business_id &&
                    !row.original.institution_id &&
                    !row.original.professional_id;
                const store =
                    row.original.store_name ||
                    row.original.metadata?.store_name ||
                    row.original.institution_name ||
                    (isPlatformEnquiry ? "143Panda Platform" : "Business Listing");
                const seller =
                    row.original.seller_name ||
                    row.original.metadata?.seller_name ||
                    (isPlatformEnquiry ? "Platform Admin" : "Store Merchant");
                return (
                    <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-foreground font-bold">
                            <Store className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span className="truncate max-w-[150px]">{store}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <User className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[150px]">Seller: {seller}</span>
                        </div>
                    </div>
                );
            },
        },
        {
            accessorKey: "source_url",
            header: "Origin Page",
            cell: ({ row }) => {
                const url = row.original.source_url || row.original.metadata?.source_url;
                if (!url) {
                    return <span className="text-[11px] text-muted-foreground italic">Platform</span>;
                }
                return (
                    <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline bg-primary/5 hover:bg-primary/10 border border-primary/20 rounded-md px-2 py-1 transition-colors"
                    >
                        <Globe className="size-3 shrink-0" />
                        <span className="truncate max-w-[100px]">View Page</span>
                        <ExternalLink className="size-2.5 shrink-0" />
                    </a>
                );
            },
        },
        {
            accessorKey: "phone",
            header: "Contact Details",
            cell: ({ row }) => (
                <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground">{row.original.phone}</p>
                    {row.original.email && <p className="text-[11px] text-muted-foreground">{row.original.email}</p>}
                </div>
            ),
        },
        {
            accessorKey: "preferred_program",
            header: "Program & Course / Package Details",
            cell: ({ row }) => {
                const isPkg =
                    row.original.enquiry_type === "package" ||
                    Boolean(row.original.package_name) ||
                    packagesList.some(
                        (pkg) => pkg.name.toLowerCase() === (row.original.preferred_program || "").toLowerCase()
                    );

                const pkgName = row.original.package_name || row.original.preferred_program;
                const matchedPkg = packagesList.find(
                    (pkg) =>
                        pkg.name.toLowerCase() === (pkgName || "").toLowerCase() ||
                        String(pkg.id) === String(row.original.package_id)
                );

                if (isPkg || matchedPkg) {
                    const displayName = matchedPkg?.name || pkgName || "Platform Package";
                    const priceText =
                        row.original.package_price ||
                        (matchedPkg?.price_yearly
                            ? `₹${Number(matchedPkg.price_yearly).toLocaleString()}/yr`
                            : matchedPkg?.price_monthly
                            ? `₹${Number(matchedPkg.price_monthly).toLocaleString()}/mo`
                            : matchedPkg?.price
                            ? `₹${Number(matchedPkg.price).toLocaleString()}/${matchedPkg.price_unit || "mo"}`
                            : null);
                    const validityText =
                        row.original.package_validity ||
                        (matchedPkg?.validity_count
                            ? `${matchedPkg.validity_count} ${matchedPkg.validity_unit || "Month"}`
                            : null);
                    const audienceText = row.original.package_for || matchedPkg?.package_for;

                    return (
                        <div className="space-y-1 py-0.5 max-w-[280px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge
                                    variant="outline"
                                    className="text-[9.5px] py-0 px-1.5 font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-300 dark:border-amber-700/50"
                                >
                                    📦 Package
                                </Badge>
                                <p className="text-xs font-bold text-foreground truncate">{displayName}</p>
                            </div>
                            <div className="flex items-center gap-1 flex-wrap">
                                {priceText && (
                                    <Badge
                                        variant="outline"
                                        className="text-[10px] py-0 px-1.5 font-bold text-primary bg-primary/5 border-primary/20"
                                    >
                                        💰 {priceText}
                                    </Badge>
                                )}
                                {validityText && (
                                    <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                        ⏱️ {validityText}
                                    </Badge>
                                )}
                                {audienceText && (
                                    <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                        🏢 {audienceText}
                                    </Badge>
                                )}
                            </div>
                        </div>
                    );
                }

                const programName = row.original.preferred_program || "General Enquiry";
                const matched = programsOptions.find(
                    (p) => p.title.toLowerCase() === programName.toLowerCase() || String(p.id) === programName
                );

                if (!matched) {
                    return <span className="text-xs font-semibold text-foreground">{programName}</span>;
                }

                const primaryFee = matched.fee_components?.[0];
                const feeText = primaryFee
                    ? `₹${Number(primaryFee.amount).toLocaleString()}${primaryFee.unit ? `/${primaryFee.unit}` : ""}`
                    : null;
                const durationText = matched.duration_value
                    ? `${matched.duration_value} ${matched.duration_unit || "Yr"}`
                    : null;

                return (
                    <div className="space-y-1 py-0.5 max-w-[280px]">
                        <p className="text-xs font-bold text-foreground truncate">{matched.title}</p>
                        <div className="flex items-center gap-1 flex-wrap">
                            {feeText && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-bold text-primary bg-primary/5 border-primary/20">
                                    💰 {feeText}
                                </Badge>
                            )}
                            {durationText && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                    ⏱️ {durationText}
                                </Badge>
                            )}
                            {matched.teaching_method && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                    🏫 {matched.teaching_method}
                                </Badge>
                            )}
                            {matched.seats_available != null && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                    🪑 {matched.seats_available} Seats
                                </Badge>
                            )}
                            {matched.languages && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-medium bg-muted/60">
                                    🌐 {matched.languages}
                                </Badge>
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            accessorKey: "source",
            header: "Origin / Source",
            cell: ({ row }) => {
                const src = row.original.source || "EduBird";
                const lower = src.toLowerCase();
                const isOwnWebsite = lower.includes("own website") || lower.includes("institution");
                const isEdubird = lower.includes("edubird");
                const isWalkIn = lower.includes("walk-in") || lower.includes("walkin");
                const isPhone = lower.includes("phone");
                const isSocial = lower.includes("social");
                const isReferral = lower.includes("referral");
                const isProduct = lower.includes("product") || lower.includes("store");
                const isDirect = lower.includes("direct");

                let badgeClass = "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-800";
                if (isOwnWebsite) {
                    badgeClass = "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800";
                } else if (isEdubird) {
                    badgeClass = "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800";
                } else if (isWalkIn) {
                    badgeClass = "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800";
                } else if (isPhone) {
                    badgeClass = "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800";
                } else if (isSocial) {
                    badgeClass = "bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-300 dark:border-pink-800";
                } else if (isReferral) {
                    badgeClass = "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-300 dark:border-teal-800";
                } else if (isProduct) {
                    badgeClass = "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800";
                } else if (isDirect) {
                    badgeClass = "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-300 dark:border-cyan-800";
                }

                return (
                    <Badge
                        variant="outline"
                        className={`font-semibold text-[11px] py-0.5 px-2 flex items-center gap-1 w-fit ${badgeClass}`}
                    >
                        {isOwnWebsite ? (
                            <Building2 className="w-3 h-3 text-emerald-600 shrink-0" />
                        ) : isEdubird ? (
                            <Globe className="w-3 h-3 text-purple-600 shrink-0" />
                        ) : isPhone ? (
                            <PhoneCall className="w-3 h-3 text-amber-600 shrink-0" />
                        ) : isWalkIn ? (
                            <Users className="w-3 h-3 text-blue-600 shrink-0" />
                        ) : isSocial ? (
                            <Sparkles className="w-3 h-3 text-pink-600 shrink-0" />
                        ) : null}
                        <span>{src}</span>
                    </Badge>
                );
            },
        },
        {
            accessorKey: "status",
            header: "Status",
            cell: ({ row }) => <EnquiryStatusBadge status={row.original.status} />,
        },
        {
            accessorKey: "created_at",
            header: "Date",
            cell: ({ row }) => (
                <span className="text-xs text-muted-foreground">{formatDate(row.original.created_at)}</span>
            ),
        },
        {
            id: "actions",
            header: "Actions",
            cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                    <OpenSalesChatButton
                        sourceType="enquiry"
                        sourceId={row.original.id}
                        size="sm"
                        variant="outline"
                        label="Chat"
                        className="h-7 px-2 text-xs"
                    />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8">
                                <MoreHorizontal className="size-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => setSelectedEnquiry(row.original)}>
                                View details
                            </DropdownMenuItem>
                            {row.original.is_seller !== false && row.original.direction !== "sent" && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => {
                                            setStatusDialogEnquiry(row.original);
                                            setUpdateStatus(row.original.status);
                                            setUpdateNotes(row.original.notes || "");
                                        }}
                                    >
                                        Update status
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            ),
        },
    ], []);

    return (
        <TooltipProvider>
            <div className="space-y-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">
                            {isCustomerOnly ? "My Enquiries" : "Sales — Enquiries"}
                        </h1>
                        <p className="text-muted-foreground">
                            {isCustomerOnly
                                ? "View all enquiries you have submitted to businesses and service providers."
                                : isPlatformSide
                                ? "Manage enquiries sent directly to Platform Admin separately from enquiries generated for other businesses."
                                : "Track enquiries received for your business and enquiries you have sent to other stores."}
                        </p>
                    </div>
                    {!isCustomerOnly && !isPlatformSide && (
                        <Button onClick={() => setCreateOpen(true)} className="gap-2 bg-rose-600 hover:bg-rose-700 text-white">
                            <Plus className="size-4" />
                            + Record New Enquiry
                        </Button>
                    )}
                </div>

                {isPlatformSide ? (
                    <div
                        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-1"
                        role="tablist"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={scopeFilter === "platform"}
                            onClick={() => {
                                setScopeFilter("platform");
                                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                            }}
                            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                                scopeFilter === "platform"
                                    ? "bg-primary text-primary-foreground shadow-xs"
                                    : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                            }`}
                        >
                            <Building2 className="size-3.5 shrink-0" />
                            <span>Enquiry for Platform Admin</span>
                            <span
                                className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    scopeFilter === "platform"
                                        ? "bg-primary-foreground/20 text-primary-foreground"
                                        : "bg-background text-foreground border border-border/60"
                                }`}
                            >
                                {scopeCounts.platform}
                            </span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={scopeFilter === "businesses"}
                            onClick={() => {
                                setScopeFilter("businesses");
                                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                            }}
                            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                                scopeFilter === "businesses"
                                    ? "bg-primary text-primary-foreground shadow-xs"
                                    : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                            }`}
                        >
                            <Store className="size-3.5 shrink-0" />
                            <span>Enquiry for Other Business</span>
                            <span
                                className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    scopeFilter === "businesses"
                                        ? "bg-primary-foreground/20 text-primary-foreground"
                                        : "bg-background text-foreground border border-border/60"
                                }`}
                            >
                                {scopeCounts.businesses}
                            </span>
                        </button>
                    </div>
                ) : !isCustomerOnly ? (
                    <SalesDirectionTabs
                        value={directionFilter}
                        onChange={(next) => {
                            setDirectionFilter(next);
                            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                        }}
                        receivedLabel="Enquiries Received"
                        sentLabel="Enquiries Sent"
                    />
                ) : null}

                {/* Summary Metric Cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Total Enquiries</CardTitle>
                            <MessageSquare className="size-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold">{stats.total}</div>
                            <p className="text-xs text-muted-foreground">Received admission inquiries</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">New Enquiries</CardTitle>
                            <Mail className="size-4 text-sky-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold text-sky-600">{stats.newCount}</div>
                            <p className="text-xs text-muted-foreground">Awaiting initial response</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">In Progress</CardTitle>
                            <PhoneCall className="size-4 text-amber-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold text-amber-600">{stats.inProgress}</div>
                            <p className="text-xs text-muted-foreground">Active follow-up stage</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium">Admissions Taken</CardTitle>
                            <CheckCircle2 className="size-4 text-emerald-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold text-emerald-600">{stats.converted}</div>
                            <p className="text-xs text-muted-foreground">Enrolled students</p>
                        </CardContent>
                    </Card>
                </div>

                {/* Data Table */}
                <DataTable
                    columns={columns}
                    data={displayedEnquiries}
                    loading={loading}
                    filterPlaceholder="Search student or parent name..."
                    pageCount={Math.ceil(totalRows / pagination.pageSize)}
                    manualPagination
                    pagination={pagination}
                    onPaginationChange={setPagination}
                    toolbarLeft={
                        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative w-full sm:w-[280px]">
                                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    placeholder="Search name or phone..."
                                    className="pl-9"
                                />
                            </div>
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-[170px]">
                                    <SelectValue placeholder="All Statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Statuses</SelectItem>
                                    {ENQUIRY_STATUSES.map((s) => (
                                        <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={timeframeFilter} onValueChange={setTimeframeFilter}>
                                <SelectTrigger className="w-[160px]">
                                    <SelectValue placeholder="All Time" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Time</SelectItem>
                                    <SelectItem value="weekly">Weekly (7 Days)</SelectItem>
                                    <SelectItem value="monthly">Monthly (30 Days)</SelectItem>
                                    <SelectItem value="yearly">Yearly (365 Days)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    }
                />

                {/* Record New Enquiry Dialog */}
                <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                    <DialogContent className="sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Record New Enquiry</DialogTitle>
                            <DialogDescription>Add a new walk-in, phone call, or online admission inquiry.</DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 py-3 sm:grid-cols-2">
                            <div className="space-y-1.5 sm:col-span-2 min-w-0">
                                <label className="text-xs font-semibold">Enquiry For *</label>
                                <Select value={formEnquiryFor} onValueChange={setFormEnquiryFor}>
                                    <SelectTrigger className="w-full text-xs">
                                        <SelectValue placeholder="Choose enquiry category..." />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-64">
                                        <SelectItem value="General Business Enquiry" className="text-xs">General Enquiry &amp; Information</SelectItem>
                                        <SelectItem value="Programs & Training" className="text-xs">Courses &amp; Programs Guidance</SelectItem>
                                        <SelectItem value="Product & Order Enquiry" className="text-xs">Product &amp; Order Inquiry</SelectItem>
                                        <SelectItem value="Service & Consultation" className="text-xs">Service &amp; Consultation Request</SelectItem>
                                        <SelectItem value="Advertisement & Ad Spot" className="text-xs">Advertisement &amp; Ad Spot Enquiry</SelectItem>
                                        <SelectItem value="List Business" className="text-xs">List Your Business</SelectItem>
                                        <SelectItem value="Partnership" className="text-xs">Partnership &amp; Collaboration</SelectItem>
                                        <SelectItem value="Website / App" className="text-xs">Website / App Development</SelectItem>
                                        <SelectItem value="Digital Marketing" className="text-xs">Digital Marketing Services</SelectItem>
                                        <SelectItem value="Franchise" className="text-xs">Franchise Enquiry</SelectItem>
                                        <SelectItem value="Become Agent" className="text-xs">Become an Agent</SelectItem>
                                        <SelectItem value="Pricing & Billing" className="text-xs">Pricing, Quotation &amp; Invoicing</SelectItem>
                                        <SelectItem value="Support & Assistance" className="text-xs">Customer Support &amp; Helpdesk</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5 sm:col-span-1 min-w-0">
                                <label className="text-xs font-semibold">Full Name *</label>
                                <Input
                                    value={formName}
                                    onChange={(e) => setFormName(e.target.value)}
                                    placeholder="e.g. Rahul Sharma"
                                    className="text-xs"
                                />
                            </div>
                            <div className="space-y-1.5 sm:col-span-1 min-w-0">
                                <label className="text-xs font-semibold">Contact Phone Number *</label>
                                <Input
                                    value={formPhone}
                                    onChange={(e) => setFormPhone(e.target.value)}
                                    placeholder="10-digit mobile"
                                    className="text-xs"
                                />
                            </div>
                            <div className="space-y-1.5 sm:col-span-1 min-w-0">
                                <label className="text-xs font-semibold">Email Address</label>
                                <Input
                                    type="email"
                                    value={formEmail}
                                    onChange={(e) => setFormEmail(e.target.value)}
                                    placeholder="applicant@example.com"
                                    className="text-xs"
                                />
                            </div>

                            <div className="space-y-1.5 sm:col-span-1 min-w-0">
                                <label className="text-xs font-semibold">Enquiry Source</label>
                                <Select value={formSource} onValueChange={setFormSource}>
                                    <SelectTrigger className="w-full text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Contact Us Form">Contact Us Form</SelectItem>
                                        <SelectItem value="Walk-in">Walk-in</SelectItem>
                                        <SelectItem value="Phone Call">Phone Call</SelectItem>
                                        <SelectItem value="Own Website">Own Website</SelectItem>
                                        <SelectItem value="EduBird">EduBird</SelectItem>
                                        <SelectItem value="Social Media">Social Media</SelectItem>
                                        <SelectItem value="Referral">Referral</SelectItem>
                                        <SelectItem value="Direct Admission">Direct Admission</SelectItem>
                                        <SelectItem value="Campaign / Ad">Campaign / Ad</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Enquiry Item Selector: Choose Package vs Program */}
                            <div className="space-y-2 sm:col-span-2 min-w-0 pt-1">
                                <div className="flex items-center justify-between pb-0.5">
                                    <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                        <span>Enquiry Interest / Item *</span>
                                        {isPlatformSide && (
                                            <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-300">
                                                Platform Admin
                                            </Badge>
                                        )}
                                    </label>
                                    <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-lg border border-border/60">
                                        <button
                                            type="button"
                                            onClick={() => setFormEnquiryType("package")}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
                                                formEnquiryType === "package"
                                                    ? "bg-background text-foreground shadow-xs font-bold"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            <Package className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                            Choose Package
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormEnquiryType("program")}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${
                                                formEnquiryType === "program"
                                                    ? "bg-background text-foreground shadow-xs font-bold"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            <BookOpen className="w-3.5 h-3.5 text-primary" />
                                            Program / Class
                                        </button>
                                    </div>
                                </div>

                                {formEnquiryType === "package" ? (
                                    <div className="space-y-2">
                                        <Select value={formPackageId} onValueChange={(val) => setFormPackageId(val)}>
                                            <SelectTrigger className="w-full text-xs">
                                                <SelectValue placeholder={loadingPackages ? "Loading packages..." : "Select Package"} />
                                            </SelectTrigger>
                                            <SelectContent className="max-h-64 max-w-md">
                                                {packagesList.length > 0 ? (
                                                    packagesList.map((pkg) => {
                                                        const priceDisplay = pkg.price_yearly
                                                            ? `₹${Number(pkg.price_yearly).toLocaleString()}/yr`
                                                            : pkg.price_monthly
                                                            ? `₹${Number(pkg.price_monthly).toLocaleString()}/mo`
                                                            : pkg.price
                                                            ? `₹${Number(pkg.price).toLocaleString()}/${pkg.price_unit || "mo"}`
                                                            : "Free / Custom";
                                                        return (
                                                            <SelectItem key={pkg.id} value={String(pkg.id)} className="text-xs">
                                                                <div className="flex items-center justify-between w-full gap-4">
                                                                    <span className="font-semibold">{pkg.name}</span>
                                                                    <span className="text-primary font-bold">{priceDisplay}</span>
                                                                </div>
                                                            </SelectItem>
                                                        );
                                                    })
                                                ) : (
                                                    <SelectItem value="Standard Platform Package" className="text-xs">
                                                        Standard Platform Package
                                                    </SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>

                                        {/* Live Selected Package Info Preview Card */}
                                        {selectedPackageObj && (
                                            <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-300/40 dark:border-amber-700/40 space-y-2 text-xs">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-extrabold text-foreground flex items-center gap-1.5">
                                                        <Package className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                                        {selectedPackageObj.name}
                                                    </span>
                                                    <Badge variant="outline" className="text-[10px] font-bold bg-background text-amber-700 dark:text-amber-300 border-amber-300">
                                                        🏢 {selectedPackageObj.package_for || "All Institutions"}
                                                    </Badge>
                                                </div>

                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-border/50 text-[11px]">
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">⏱️ Validity</span>
                                                        <span className="font-bold text-foreground">
                                                            {selectedPackageObj.validity_count} {selectedPackageObj.validity_unit || "month"}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">💾 Storage</span>
                                                        <span className="font-bold text-foreground">
                                                            {selectedPackageObj.storage_limit_gb ? `${selectedPackageObj.storage_limit_gb} GB` : "Unlimited"}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">💰 Pricing</span>
                                                        <span className="font-bold text-primary">
                                                            {selectedPackageObj.price_yearly
                                                                ? `₹${Number(selectedPackageObj.price_yearly).toLocaleString()}/yr`
                                                                : selectedPackageObj.price_monthly
                                                                ? `₹${Number(selectedPackageObj.price_monthly).toLocaleString()}/mo`
                                                                : `₹${Number(selectedPackageObj.price).toLocaleString()}/${selectedPackageObj.price_unit || "mo"}`}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">🛡️ Status</span>
                                                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                                            {selectedPackageObj.is_active ? "Active Plan" : "Draft"}
                                                        </span>
                                                    </div>
                                                </div>

                                                {selectedPackageObj.description && (
                                                    <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/40 whitespace-pre-line line-clamp-2">
                                                        {selectedPackageObj.description}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <Select value={formProgram} onValueChange={(val) => setFormProgram(val)}>
                                            <SelectTrigger className="w-full text-xs truncate">
                                                <SelectValue placeholder={loadingPrograms ? "Loading programs..." : "Select Single Program"} />
                                            </SelectTrigger>
                                            <SelectContent className="max-h-60 max-w-sm">
                                                {uniquePrograms.length > 0 ? (
                                                    uniquePrograms.map((p) => (
                                                        <SelectItem key={p.id} value={p.title} className="text-xs truncate">
                                                            {p.title}
                                                        </SelectItem>
                                                    ))
                                                ) : (
                                                    <SelectItem value="General Enquiry" className="text-xs">General Enquiry</SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>

                                        {/* Live Selected Program Info Preview Card */}
                                        {selectedProgramObj && (
                                            <div className="p-3 rounded-xl bg-muted/40 border border-border/80 space-y-2 text-xs">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-extrabold text-foreground flex items-center gap-1.5">
                                                        <BookOpen className="h-4 w-4 text-primary" />
                                                        {selectedProgramObj.title}
                                                    </span>
                                                    {selectedProgramObj.teaching_method && (
                                                        <Badge variant="outline" className="text-[10px] font-bold bg-background">
                                                            🏫 {selectedProgramObj.teaching_method}
                                                        </Badge>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-border/50 text-[11px]">
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">⏱️ Duration</span>
                                                        <span className="font-bold text-foreground">
                                                            {selectedProgramObj.duration_value ? `${selectedProgramObj.duration_value} ${selectedProgramObj.duration_unit || "Yr"}` : "Standard"}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">🪑 Available Seats</span>
                                                        <span className="font-bold text-foreground">
                                                            {selectedProgramObj.seats_available != null ? `${selectedProgramObj.seats_available} Seats` : "Open Intake"}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">🏫 Mode</span>
                                                        <span className="font-bold text-foreground truncate block">
                                                            {selectedProgramObj.teaching_method || "Classroom / Offline"}
                                                        </span>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">🌐 Languages</span>
                                                        <span className="font-bold text-foreground truncate block">
                                                            {selectedProgramObj.languages || "English, Hindi"}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Fee Structure Preview */}
                                                {selectedProgramObj.fee_components && selectedProgramObj.fee_components.length > 0 && (
                                                    <div className="pt-1.5 border-t border-border/50 space-y-1">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                                                            💰 Available Fee Plans:
                                                        </span>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            {selectedProgramObj.fee_components.map((f, i) => {
                                                                const numAmt = Number(f.amount) || 0;
                                                                const numDisc = Number(f.discount_value) || 0;
                                                                const hasDisc = numDisc > 0;
                                                                const deduction = hasDisc
                                                                    ? f.discount_type === "percentage" ? (numAmt * Math.min(100, numDisc)) / 100 : Math.min(numAmt, numDisc)
                                                                    : 0;
                                                                const net = Math.max(0, numAmt - deduction);
                                                                return (
                                                                    <Badge key={i} variant="secondary" className="text-[10.5px] font-semibold py-0.5 px-2 bg-background border border-border">
                                                                        <strong>{f.title || "Fee"}:</strong>&nbsp;
                                                                        {hasDisc && <span className="line-through text-muted-foreground mr-1">₹{numAmt.toLocaleString()}</span>}
                                                                        <span className="text-primary font-bold">₹{net.toLocaleString()}</span>
                                                                        <span className="text-muted-foreground ml-0.5">/{f.unit || "month"}</span>
                                                                    </Badge>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                                <label className="text-xs font-semibold">Question / Inquiry Details</label>
                                <Textarea
                                    value={formNotes}
                                    onChange={(e) => setFormNotes(e.target.value)}
                                    placeholder="Enter your specific question or requirements..."
                                    rows={3}
                                />
                            </div>
                        </div>
                        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
                            <ProgressiveSaveIndicator status={enquirySaveStatus} />
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setCreateOpen(false);
                                        clearEnquiryDraft();
                                    }}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    onClick={() => {
                                        void handleCreateEnquiry();
                                        clearEnquiryDraft();
                                    }}
                                    disabled={saving}
                                    className="bg-rose-600 hover:bg-rose-700 text-white"
                                >
                                    {saving ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                                    Save Enquiry
                                </Button>
                            </div>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* View Details Sheet */}
                <Sheet open={!!selectedEnquiry} onOpenChange={(open) => !open && setSelectedEnquiry(null)}>
                    <SheetContent className="w-full sm:max-w-md overflow-y-auto">
                        <SheetHeader>
                            <SheetTitle>{selectedEnquiry?.student_name}</SheetTitle>
                            <SheetDescription>Enquiry details & contact history</SheetDescription>
                        </SheetHeader>
                        <div className="mt-6 space-y-4 text-sm">
                            <div className="rounded-lg border p-4 space-y-2 bg-muted/20">
                                <p className="font-semibold text-foreground">Applicant Info</p>
                                <p><span className="text-muted-foreground">Student:</span> {selectedEnquiry?.student_name}</p>
                                {selectedEnquiry?.parent_name && (
                                    <p><span className="text-muted-foreground">Parent:</span> {selectedEnquiry?.parent_name} {selectedEnquiry?.parent_phone ? `(${selectedEnquiry.parent_phone})` : ""}</p>
                                )}
                                <p><span className="text-muted-foreground">Store / Institution:</span> <strong className="text-foreground">{selectedEnquiry?.store_name || selectedEnquiry?.metadata?.store_name || selectedEnquiry?.institution_name || "143Panda Platform"}</strong></p>
                                <p><span className="text-muted-foreground">Seller:</span> <strong className="text-foreground">{selectedEnquiry?.seller_name || selectedEnquiry?.metadata?.seller_name || "Store Merchant"}</strong></p>
                                {(selectedEnquiry?.source_url || selectedEnquiry?.metadata?.source_url) && (
                                    <p className="flex items-center gap-1.5 pt-1">
                                        <span className="text-muted-foreground">Origin Page:</span>
                                        <a
                                            href={selectedEnquiry?.source_url || selectedEnquiry?.metadata?.source_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline bg-primary/5 px-2 py-0.5 rounded border border-primary/20"
                                        >
                                            <Globe className="size-3" />
                                            <span>View Page ↗</span>
                                        </a>
                                    </p>
                                )}
                                <p><span className="text-muted-foreground">Contact Phone:</span> {selectedEnquiry?.phone}</p>
                                <p><span className="text-muted-foreground">Email:</span> {selectedEnquiry?.email || "N/A"}</p>
                                <p><span className="text-muted-foreground">Enquiry Item:</span> <strong className="text-foreground">{selectedEnquiry?.package_name || selectedEnquiry?.preferred_program || "General"}</strong></p>
                                <p><span className="text-muted-foreground">Source:</span> {selectedEnquiry?.source}</p>
                                <p><span className="text-muted-foreground">Status:</span> {selectedEnquiry?.status}</p>
                                <p><span className="text-muted-foreground">Recorded On:</span> {selectedEnquiry?.created_at ? formatDate(selectedEnquiry.created_at) : "N/A"}</p>
                            </div>

                            {/* Package Info Card in Details Drawer if enquiry is for a package */}
                            {(() => {
                                const isPkg =
                                    selectedEnquiry?.enquiry_type === "package" ||
                                    Boolean(selectedEnquiry?.package_name) ||
                                    packagesList.some((p) => p.name.toLowerCase() === (selectedEnquiry?.preferred_program || "").toLowerCase());
                                if (!isPkg) return null;
                                const pkg = packagesList.find(
                                    (p) =>
                                        p.name.toLowerCase() === (selectedEnquiry?.package_name || selectedEnquiry?.preferred_program || "").toLowerCase() ||
                                        String(p.id) === String(selectedEnquiry?.package_id)
                                );
                                return (
                                    <div className="rounded-xl border p-4 space-y-2.5 bg-amber-500/5 border-amber-300/40 dark:border-amber-700/40 shadow-2xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-extrabold text-foreground flex items-center gap-1.5 text-xs">
                                                <Package className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                                {pkg?.name || selectedEnquiry?.package_name || selectedEnquiry?.preferred_program}
                                            </p>
                                            <Badge variant="outline" className="text-[10px] font-bold text-amber-700 dark:text-amber-300 border-amber-300">
                                                🏢 {pkg?.package_for || selectedEnquiry?.package_for || "All Institutions"}
                                            </Badge>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-border/50">
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">💰 Pricing</span>
                                                <span className="font-bold text-primary">
                                                    {selectedEnquiry?.package_price || (pkg ? (pkg.price_yearly ? `₹${Number(pkg.price_yearly).toLocaleString()}/yr` : `₹${Number(pkg.price).toLocaleString()}/${pkg.price_unit || "mo"}`) : "Standard")}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">⏱️ Validity</span>
                                                <span className="font-semibold">
                                                    {selectedEnquiry?.package_validity || (pkg ? `${pkg.validity_count} ${pkg.validity_unit || "month"}` : "1 Year")}
                                                </span>
                                            </div>
                                        </div>
                                        {pkg?.description && (
                                            <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/40 whitespace-pre-line line-clamp-3">
                                                {pkg.description}
                                            </p>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* Program Info Card in Details Drawer */}
                            {(() => {
                                const prog = programsOptions.find(
                                    (p) => p.title.toLowerCase() === (selectedEnquiry?.preferred_program || "").toLowerCase() || String(p.id) === selectedEnquiry?.preferred_program
                                );
                                if (!prog) return null;
                                return (
                                    <div className="rounded-lg border p-4 space-y-2.5 bg-card shadow-2xs">
                                        <div className="flex items-center justify-between">
                                            <p className="font-extrabold text-foreground flex items-center gap-1.5 text-xs">
                                                <BookOpen className="h-4 w-4 text-primary" />
                                                {prog.title}
                                            </p>
                                            {prog.teaching_method && (
                                                <Badge variant="outline" className="text-[10px] font-bold">
                                                    {prog.teaching_method}
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-border/50">
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">⏱️ Duration</span>
                                                <span className="font-semibold">{prog.duration_value ? `${prog.duration_value} ${prog.duration_unit || "Yr"}` : "Standard"}</span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">🪑 Available Seats</span>
                                                <span className="font-semibold">{prog.seats_available != null ? `${prog.seats_available} Seats` : "Open"}</span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">🏫 Mode</span>
                                                <span className="font-semibold">{prog.teaching_method || "Classroom / Offline"}</span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">🌐 Languages</span>
                                                <span className="font-semibold">{prog.languages || "English, Hindi"}</span>
                                            </div>
                                        </div>
                                        {prog.fee_components && prog.fee_components.length > 0 && (
                                            <div className="pt-1.5 border-t border-border/50 space-y-1">
                                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">💰 Fee Options:</span>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {prog.fee_components.map((f, i) => (
                                                        <Badge key={i} variant="secondary" className="text-[10px] py-0.5 px-2 bg-muted/60">
                                                            {f.title}: <strong>₹{Number(f.amount).toLocaleString()}</strong>/{f.unit || "mo"}
                                                        </Badge>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                            {selectedEnquiry?.notes && (
                                <div className="rounded-lg border p-4 space-y-1">
                                    <p className="font-semibold">Notes</p>
                                    <p className="text-muted-foreground text-xs">{selectedEnquiry.notes}</p>
                                </div>
                            )}
                            {selectedEnquiry?.id && (
                                <div className="pt-2 border-t flex justify-end">
                                    <OpenSalesChatButton
                                        sourceType="enquiry"
                                        sourceId={selectedEnquiry.id}
                                        label="Open Work Chat"
                                    />
                                </div>
                            )}
                        </div>
                    </SheetContent>
                </Sheet>

                {/* Update Status Dialog */}
                <Dialog open={!!statusDialogEnquiry} onOpenChange={(open) => !open && setStatusDialogEnquiry(null)}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Update Enquiry Status</DialogTitle>
                            <DialogDescription>Update stage and add follow-up remarks.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold">Status Stage</label>
                                <Select value={updateStatus} onValueChange={(val) => setUpdateStatus(val as EnquiryStatusValue)}>
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {ENQUIRY_STATUSES.map((s) => (
                                            <SelectItem key={s.value} value={s.value}>
                                                {s.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold">Follow-up Remarks</label>
                                <Textarea
                                    value={updateNotes}
                                    onChange={(e) => setUpdateNotes(e.target.value)}
                                    placeholder="Enter follow-up conversation details..."
                                    rows={3}
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setStatusDialogEnquiry(null)}>Cancel</Button>
                            <Button onClick={handleUpdateStatus} disabled={updating}>
                                {updating ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                                Save Status
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </TooltipProvider>
    );
}
