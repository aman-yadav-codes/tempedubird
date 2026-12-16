"use client";

import NextImage from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ArrowLeftRight, Gift, Clock, Pill } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
    LayoutDashboard,
    AlertTriangle,
    LayoutGrid,
    Users,
    UsersRound,
    BarChart3,
    FileText,
    Bell,
    Settings,
    ChevronsUpDown,
    LogOut,
    BadgeCheck,
    CreditCard,
    Sparkles,
    ChevronRight,
    UserCog,
    UserCheck,
    Receipt,
    BadgeDollarSign,
    Bus, IndianRupee,
    Car,
    UtensilsCrossed,
    BedDouble,
    HeartPulse,
    TrendingUp,
    PieChart,
    Image,
    BellRing,
    BellOff,
    Lock,
    Palette,
    Loader2,
    FolderTree,
    FolderKanban,
    GitFork,
    BookOpen,
    BookCheck,
    GraduationCap,
    Briefcase,
    Edit2,
    Globe,
    MapPin,
    Building,
    ChartNoAxesColumnIncreasing,
    Radar,
    ShieldCheck,
    Package,
    ClipboardCheck,
    ClipboardList,
    Trophy,
    FileCheck2,
    IdCard,
    LibraryBig,
    CalendarDays,
    StickyNote,
    LifeBuoy,
    MessageSquare,
    MessageSquareWarning,
    MessageSquareHeart,
    School,
    HelpCircle,
    Landmark,
    Tags,
    Megaphone,
    Trash2,
    Building2,
    Info,
    Mail,
    Copyright,
    RefreshCw,
    Share2,
    Percent,
    FileSignature,
    ShoppingBag,
    ShoppingCart,
    Search,
    Activity,
    MousePointerClick,
    Eye,
    Compass,
    Database,
    Layers,
    History,
    Boxes,
    Store,
    Plus,
    SlidersHorizontal,
    Target,
    User,
    CalendarCheck2,
    Heart,
    Link2,
    Code2,
} from "lucide-react";
import { CreateBusinessProfileDialog } from "@/components/business/create-business-profile-dialog";
import { AdminStorefrontHeaderButton } from "@/components/business/admin-storefront-header-button";
import { AdminActiveTaskWidget } from "@/components/admin-active-task-widget";
import { toast } from "sonner";
import { readJsonResponse } from "@/lib/api/read-json-response";
import { AccountSwitcherDialog } from "@/components/auth/account-switcher-dialog";

import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
    getStoredActiveInstitutionId,
    getUserInstitutionOptions,
    setStoredActiveInstitutionId,
    type ActiveInstitutionSummary,
} from "@/lib/auth/active-institution";
import {
    getStoredActiveChildStudentId,
    getStoredParentChildren,
    setStoredActiveChildStudentId,
    setStoredParentChildren,
    type ActiveChildSummary,
} from "@/lib/auth/active-child";
import {
    getStoredActiveStudentEnrollmentId,
    getStoredStudentDefaultAcademicYearId,
    setStoredActiveStudentEnrollmentId,
    setStoredStudentDefaultAcademicYearId,
    type ActiveStudentEnrollment,
} from "@/lib/auth/active-student-enrollment";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuthStore } from "@/store";
import { clearBrowserSessionData } from "@/lib/auth/clear-browser-session";
import {
    adminPathMatchesRoute,
    hasAdminPagePermission,
    hasPermission,
    isAdminPathVisibleForRole,
    isInstitutionAdminUser,
    isPortalUserWithoutBusiness,
    isStaffUser,
    NON_STAFF_PORTAL_ROLE_CODES,
    normalizeAdminPath,
} from "@/lib/auth/permissions";
import { hasExplicitRoleAccessGrant, matchesDisabledBusinessRoute } from "@/lib/auth/route-access";
import { toCanonicalAdminPath, toRoleRoutePath } from "@/lib/auth/role-routes";

const navItems: SidebarItem[] = [
    { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
    {
        title: "Operations",
        url: "/admin/operations/work",
        icon: Briefcase,
        children: [
            { title: "Task Management", url: "/admin/operations/work", moduleKey: "operations_tasks", icon: ClipboardList },
            { title: "Daily Work Logs", url: "/admin/operations/work-logs", moduleKey: "operations_work_logs", icon: Activity },
            { title: "Work Types", url: "/admin/operations/project-types", moduleKey: "operations_project_types", icon: FolderKanban },
            { title: "Penalty Rules", url: "/admin/operations/penalty-rules", moduleKey: "operations_penalty_rules", icon: AlertTriangle },
        ],
    },
    {
        title: "My Profile",
        url: "/admin/my-profile",
        icon: UserCheck,
        children: [
            { title: "My Account", url: "/admin/account", permissionPath: "/admin/account", icon: UserCog },
            { title: "Saved Favorites", url: "/admin/my-profile?tab=favorites", permissionPath: "/admin/my-profile", icon: Heart },
            { title: "Attendance", url: "/admin/my-profile?tab=attendance", permissionPath: "/admin/my-profile", icon: CalendarDays },
            { title: "My Tasks", url: "/admin/my-profile?tab=tasks", permissionPath: "/admin/my-profile", icon: ClipboardList },
            { title: "Performance", url: "/admin/my-profile?tab=performance", permissionPath: "/admin/my-profile", icon: TrendingUp },
            { title: "Leaderboard", url: "/admin/my-profile?tab=leaderboard", permissionPath: "/admin/my-profile", icon: Trophy },
            { title: "Queries & Complaints", url: "/admin/my-profile?tab=queries", permissionPath: "/admin/my-profile", icon: MessageSquareWarning },
            { title: "My Documents", url: "/admin/my-profile?tab=documents", permissionPath: "/admin/my-profile", icon: FileCheck2 },
        ],
    },
    {
        title: "Users & Accounts",
        url: "/admin/users",
        icon: Users,
        children: [
            { title: "All Users", url: "/admin/users", icon: UsersRound },
            { title: "Customers", url: "/admin/users/customers", permissionPath: "/admin/users", icon: UserCheck },
            { title: "Business Owners", url: "/admin/users/business-owners", permissionPath: "/admin/users", icon: Building2 },
            { title: "Professional Providers", url: "/admin/users/professionals", permissionPath: "/admin/users", icon: Briefcase },
            { title: "Affiliate Records", url: "/admin/users/affiliates", permissionPath: "/admin/users", icon: Share2 },
        ],
    },
    {
        title: "Listings",
        url: "/admin/profiles",
        moduleKey: "listings",
        icon: Layers,
        children: [
            { title: "Businesses", url: "/admin/profiles?tab=business", moduleKey: "listings_business", icon: Building2 },
            { title: "Professionals", url: "/admin/profiles?tab=professional", moduleKey: "listings_professional", icon: UserCheck },
            { title: "Courses", url: "/admin/profiles?tab=course", moduleKey: "listings_course", icon: GraduationCap },
            { title: "Jobs", url: "/admin/profiles?tab=job", moduleKey: "listings_job", icon: Briefcase },
            { title: "Products", url: "/admin/profiles?tab=products", moduleKey: "listings_products", icon: Package },
            { title: "Services", url: "/admin/profiles?tab=services", moduleKey: "listings_services", icon: Layers },
            { title: "Room & Stay", url: "/admin/profiles?tab=room", moduleKey: "listings_room", icon: BedDouble },
            { title: "Vehicles", url: "/admin/profiles?tab=vehicle", moduleKey: "listings_vehicle", icon: Car },
            { title: "Dishes", url: "/admin/profiles?tab=dish", moduleKey: "listings_dish", icon: UtensilsCrossed },
            { title: "Events", url: "/admin/profiles?tab=event", moduleKey: "listings_event", icon: CalendarDays },
            { title: "Properties", url: "/admin/profiles?tab=property", moduleKey: "listings_property", icon: Building2 },
            { title: "Places to Visit", url: "/admin/profiles?tab=places", moduleKey: "listings_places", icon: MapPin },
            { title: "Finance", url: "/admin/profiles?tab=finance", moduleKey: "listings_finance", icon: Landmark },
        ],
    },
    {
        title: "SEO & Marketing",
        url: "/platformadmin/seo-locations",
        moduleKey: "seo_marketing",
        icon: Globe,
        children: [
            { title: "SEO Locations", url: "/platformadmin/seo-locations", moduleKey: "seo_locations", icon: MapPin },
            { title: "Links", url: "/platformadmin/seo-links", moduleKey: "seo_links", icon: Link2 },
            { title: "Structured Data & Schema", url: "/platformadmin/seo-schema", moduleKey: "seo_schema", icon: Code2 },
            { title: "Page Creation with SEO Tags", url: "/platformadmin/marketing/seo", moduleKey: "seo_tag_pages", icon: Tags },
            { title: "Advertisements", url: "/platformadmin/marketing/ads", moduleKey: "seo_ads", icon: Megaphone },
            { title: "Search History", url: "/admin/analytics?tab=searches", permissionPath: "/admin/analytics", icon: Search },
            { title: "User Journey", url: "/admin/analytics?tab=journeys", permissionPath: "/admin/analytics", icon: Compass },
            { title: "Social Media", url: "/admin/marketing/social-media", icon: Share2 },
            { title: "Form Builder", url: "/admin/marketing/form-builder", icon: FileText },
            { title: "Email Template Builder", url: "/admin/marketing/email-templates", icon: Mail },
            { title: "New Offers", url: "/admin/marketing/offers", icon: Sparkles },
            { title: "Articles & Blog", url: "/admin/content/blog", icon: FileText },
        ],
    },
    {
        title: "Marketing",
        url: "/admin/marketing/packages",
        moduleKey: "marketing",
        icon: Megaphone,
        children: [
            { title: "Pricing Packages", url: "/admin/marketing/packages", moduleKey: "marketing_packages", icon: Package },
            { title: "Social Media", url: "/admin/marketing/social-media", moduleKey: "marketing_social", icon: Share2 },
            { title: "Form Builder", url: "/admin/marketing/form-builder", moduleKey: "marketing_form_builder", icon: FileText },
            { title: "Email Template Builder", url: "/admin/marketing/email-templates", moduleKey: "marketing_email_templates", icon: Mail },
            { title: "Ads Builder", url: "/admin/marketing/ads-builder", moduleKey: "marketing_ads_builder", icon: Megaphone },
            { title: "New Offers", url: "/admin/marketing/offers", moduleKey: "marketing_offers", icon: Sparkles },
            { title: "SEO & Meta Tags", url: "/admin/marketing/seo", moduleKey: "marketing_seo", icon: Tags },
            { title: "Listing Page SEO", url: "/admin/marketing/listing-seo", moduleKey: "marketing_listing_seo", icon: Globe },
        ],
    },
    {
        title: "Articles & Blog",
        url: "/platformadmin/content/blog",
        icon: FileText,
    },
    {
        title: "Verification Services",
        url: "/platformadmin/verification",
        icon: ShieldCheck,
    },
    {
        title: "Roles & Permissions",
        url: "/admin/access-control?section=roles",
        icon: ShieldCheck,
        children: [
            { title: "Roles", url: "/admin/access-control?section=roles", permissionPath: "/admin/access-control/roles", icon: UserCog },
            { title: "Role Access", url: "/admin/access-control?section=role-access", permissionPath: "/admin/access-control/role-access", icon: SlidersHorizontal },
            { title: "Business Type Access", url: "/admin/business-type-access", icon: SlidersHorizontal },
        ],
    },
    {
        title: "Manage Students",
        url: "/admin/students",
        moduleKey: "students",
        icon: GraduationCap,
        children: [
            { title: "All Students", url: "/admin/students", moduleKey: "students_all", icon: GraduationCap },
            { title: "Fee Management", url: "/admin/students/fee-management", moduleKey: "students_fee_management", icon: CreditCard },
            { title: "Attendance", url: "/admin/students/attendance", moduleKey: "students_attendance", icon: ClipboardCheck },
            { title: "Students Performance", url: "/admin/students/performance", moduleKey: "students_performance", icon: TrendingUp },
        ],
    },
    {
        title: "Manage Staff",
        url: "/admin/staff",
        icon: Users,
        children: [
            { title: "All Staff", url: "/admin/staff", moduleKey: "staff_all", icon: UsersRound },
            { title: "Generate Documents", url: "/admin/staff/generate-documents", moduleKey: "staff_generate_documents", icon: Sparkles },
            { title: "Noticeboard", url: "/admin/noticeboard", moduleKey: "staff_noticeboard", icon: Bell },
            { title: "Staff Performance", url: "/admin/staff/performance", moduleKey: "staff_performance", icon: TrendingUp },
            { title: "Leaderboard", url: "/admin/performance/leaderboard", moduleKey: "staff_leaderboard", icon: Trophy },
            { title: "Queries & Complaints", url: "/admin/complaints", moduleKey: "staff_complaints", icon: MessageSquareWarning },
            { title: "Our Jobs", url: "/admin/staff/jobs", moduleKey: "staff_jobs", icon: Briefcase },
        ],
    },
    {
        title: "Academics",
        url: "/admin/content/notes",
        moduleKey: "academics",
        icon: BookOpen,
        children: [
            { title: "Academic & Business Sessions", url: "/admin/institutions/academic-years", moduleKey: "academics_sessions", icon: CalendarDays },
            { title: "Notes", url: "/admin/content/notes", moduleKey: "academics_notes", icon: StickyNote },
            { title: "Assignments", url: "/admin/content/assignments", moduleKey: "academics_assignments", icon: ClipboardList },
            { title: "Exams", url: "/admin/content/exams", moduleKey: "academics_exams", icon: Landmark },
            { title: "Practice Exams", url: "/admin/content/practice-exams", moduleKey: "academics_practice_exams", icon: ClipboardCheck },
            { title: "Government & Selection Exams", url: "/admin/content/public-exams", moduleKey: "academics_public_exams", icon: Landmark },
        ],
    },
    {
        title: "My Classroom",
        url: "/admin/classroom/attendance",
        moduleKey: "classroom",
        icon: School,
        children: [
            { title: "Attendance", url: "/admin/classroom/attendance", moduleKey: "classroom_attendance", icon: ClipboardCheck },
            { title: "Achievements", url: "/admin/classroom/achievements", moduleKey: "classroom_achievements", icon: Trophy },
            { title: "Assignments", url: "/admin/classroom/assignments", moduleKey: "classroom_assignments", icon: ClipboardList },
            { title: "Practice Exams", url: "/admin/classroom/practice-exams", moduleKey: "classroom_practice_exams", icon: ClipboardCheck },
            { title: "Exams", url: "/admin/classroom/exams", moduleKey: "classroom_exams", icon: FileText },
            { title: "Results", url: "/admin/classroom/results", moduleKey: "classroom_results", icon: FileCheck2 },
            { title: "My Timetable", url: "/admin/classroom/my-timetable", moduleKey: "classroom_timetable", icon: CalendarDays },
            { title: "ID Card", url: "/admin/classroom/id-card", moduleKey: "classroom_id_card", icon: IdCard },
            { title: "My Fee", url: "/admin/classroom/fees", moduleKey: "classroom_fees", icon: CreditCard },
            { title: "Notes", url: "/admin/students/notes", moduleKey: "classroom_notes", icon: StickyNote },
        ],
    },
    {
        title: "My Program",
        url: "/admin/my-program",
        moduleKey: "my_program",
        icon: LibraryBig,
    },
    {
        title: "My Institution",
        url: "/admin/institution/calendar",
        moduleKey: "my_institution",
        icon: Building,
        children: [
            { title: "Institution Calendar", url: "/admin/institution/calendar", icon: CalendarDays },
            { title: "My Attendance", url: "/admin/institution/my-attendance", icon: ClipboardCheck },
            { title: "My Tasks", url: "/admin/operations/work?scope=me", icon: ClipboardList },
            { title: "My Salary", url: "/admin/institution/my-salary", icon: IndianRupee },
            { title: "My Letters", url: "/admin/institution/my-letters", icon: FileText },
            { title: "Noticeboard", url: "/admin/noticeboard", icon: Bell },
            { title: "Inventory", url: "/admin/inventory", icon: Boxes },
            { title: "Reviews & Feedback", url: "/admin/institution/reviews", icon: MessageSquareHeart },
            { title: "Complaints", url: "/admin/complaints", icon: MessageSquareWarning },
        ],
    },
    {
        title: "Finance",
        url: "/admin/finance/transactions",
        icon: IndianRupee,
        children: [
            { title: "Transactions", url: "/admin/finance/transactions", moduleKey: "finance_transactions", icon: ArrowLeftRight },
            { title: "Purchase & Sell Requests", url: "/admin/finance/requests", moduleKey: "finance_requests", icon: ArrowLeftRight },
            { title: "Invoice", url: "/admin/finance/invoice", moduleKey: "finance_invoice_builder", icon: FileText },
            { title: "Allowance", url: "/admin/finance/allowance", moduleKey: "finance_allowance", icon: BadgeDollarSign },
            { title: "Recurring Expenses", url: "/admin/finance/recurring-expenses", moduleKey: "finance_recurring_expenses", icon: CalendarDays },
            { title: "Financial Performance", url: "/admin/finance/performance", moduleKey: "finance_performance", icon: BarChart3 },
            { title: "Payment Methods", url: "/admin/finance/payment-methods", moduleKey: "finance_payment_methods", icon: Landmark },
            { title: "Finance Categories", url: "/admin/finance/categories", moduleKey: "finance_categories", icon: Tags },
            { title: "Transportation Fee", url: "/admin/finance/transportation-fee", moduleKey: "finance_transport", icon: Bus },
        ],
    },
    {
        title: "Sales",
        url: "/admin/sales/pipeline",
        icon: BadgeDollarSign,
        children: [
            { title: "Enquiry", url: "/admin/sales/enquiries", moduleKey: "sales_enquiries", icon: Mail },
            { title: "Bookings", url: "/admin/sales/bookings", moduleKey: "sales_bookings", icon: CalendarCheck2 },
            { title: "Orders", url: "/admin/sales/orders", moduleKey: "sales_orders", icon: ShoppingCart },
            { title: "Subscribers", url: "/admin/sales/subscribers", moduleKey: "sales_subscribers", icon: Mail },
            { title: "Favorites", url: "/admin/favorites", moduleKey: "sales_favorites", icon: Heart },
            { title: "Sales Pipeline", url: "/admin/sales/pipeline", moduleKey: "sales_pipeline", icon: TrendingUp },
            { title: "Leads", url: "/admin/sales/leads", moduleKey: "sales_leads", icon: UserCheck },
            { title: "Proposals", url: "/admin/sales/proposals", moduleKey: "sales_proposals", icon: FileSignature },
            { title: "Commissions", url: "/admin/sales/commissions", moduleKey: "sales_commissions", icon: Percent },
            { title: "Generate Documents", url: "/admin/sales/generate-documents", moduleKey: "sales_generate_documents", icon: Sparkles },
        ],
    },

    {
        title: "Master Database",
        url: "/platformadmin/master-data",
        permissionPath: "/admin/master-data",
        icon: Database,
        children: [
            {
                title: "Common Data",
                url: "/platformadmin/master-data",
                icon: Layers,
                children: [
                    { title: "Overview", url: "/platformadmin/master-data", icon: LayoutDashboard },
                    { title: "Synonyms & Keywords", url: "/platformadmin/master-data/synonyms", icon: Sparkles },
                    { title: "Skills", url: "/platformadmin/master-data/skills", icon: BookOpen },
                    { title: "Designations", url: "/platformadmin/master-data/designations", icon: UserCog },
                    { title: "Locations", url: "/platformadmin/master-data/locations", icon: MapPin },
                    { title: "Card Categories", url: "/platformadmin/master-data/card-categories", icon: LibraryBig },
                    { title: "Card Templates", url: "/platformadmin/master-data/card-templates", icon: IdCard },
                    { title: "Default Calendar", url: "/platformadmin/master-data/default-calendar", icon: CalendarDays },
                    { title: "Facility Types", url: "/admin/institutions/facility-types", icon: Building },
                    { title: "Languages", url: "/admin/institutions/languages", icon: BookOpen },
                    { title: "Academic & Business Sessions", url: "/admin/institutions/academic-years", icon: CalendarDays },
                ],
            },
            {
                title: "Education & Coaching",
                url: "/platformadmin/education-master",
                icon: GraduationCap,
                children: [
                    { title: "Overview", url: "/platformadmin/education-master", icon: LayoutDashboard },
                    { title: "Education Systems", url: "/platformadmin/education-master?section=education-systems", icon: Layers },
                    { title: "Education Boards", url: "/platformadmin/education-master?section=education-boards", icon: BookOpen },
                    { title: "Universities", url: "/platformadmin/education-master?section=universities", icon: Building2 },
                    { title: "Schools & Colleges", url: "/platformadmin/education-master?section=schools-colleges", icon: School },
                    { title: "Academic Levels", url: "/platformadmin/education-master?section=academic-levels", icon: GraduationCap },
                    { title: "Classes / Grades", url: "/platformadmin/education-master?section=classes-grades", icon: BookOpen },
                    { title: "Courses / Programmes", url: "/platformadmin/education-master?section=courses-programmes", icon: BookCheck },
                    { title: "Curriculums", url: "/platformadmin/education-master?section=curriculums", icon: FolderTree },
                    { title: "Subjects", url: "/platformadmin/education-master?section=subjects", icon: FileText },
                    { title: "Academic Years", url: "/platformadmin/education-master?section=academic-years", icon: CalendarDays },
                    { title: "Years / Academic Stages", url: "/platformadmin/education-master?section=academic-stages", icon: Clock },
                    { title: "Semesters", url: "/platformadmin/education-master?section=semesters", icon: CalendarDays },
                    { title: "Coaching Categories", url: "/platformadmin/education-master?section=coaching-categories", icon: Tags },
                    { title: "Competitive Examinations", url: "/platformadmin/education-master?section=competitive-examinations", icon: Trophy },
                    { title: "Specialisations", url: "/platformadmin/education-master?section=specialisations", icon: Sparkles },
                    { title: "Other Academic Master Data", url: "/platformadmin/education-master?section=other-master-data", icon: Boxes },
                    { title: "Hierarchy Relationships", url: "/platformadmin/education-master?section=hierarchy-links", icon: GitFork },
                    { title: "Category Tree", url: "/platformadmin/content/tree", icon: FolderTree },
                    { title: "Manage Categories", url: "/platformadmin/content/categories", icon: Edit2 },
                    { title: "Affiliated By / Certifications", url: "/platformadmin/content/certifications", icon: BadgeCheck },
                    { title: "Assignments", url: "/admin/content/assignments", icon: ClipboardList },
                    { title: "Practice Exams", url: "/admin/content/practice-exams", icon: ClipboardCheck },
                    { title: "Notes", url: "/admin/content/notes", icon: StickyNote },
                    { title: "Program & Service Types", url: "/admin/institutions/program-types", icon: BookOpen },
                ],
            },
            {
                title: "Library & Books",
                url: "/admin/institutions/libraries",
                icon: LibraryBig,
                children: [
                    { title: "Digital & Central Libraries", url: "/admin/institutions/libraries", icon: LibraryBig },
                    { title: "Master Books", url: "/platformadmin/education-master?section=books-catalog", icon: BookOpen },
                    { title: "Book Academic Mappings", url: "/platformadmin/education-master?section=book-mappings", icon: BookCheck },
                ],
            },
            {
                title: "Business",
                url: "/platformadmin/categories?type=business",
                icon: Building2,
                children: [
                    { title: "Business Categories", url: "/platformadmin/categories?type=business", icon: FolderTree },
                    { title: "Business Profiles", url: "/platformadmin/institutions/list", icon: Building2 },
                    { title: "Business Type Access", url: "/platformadmin/business-type-access", icon: SlidersHorizontal },
                    { title: "Healthcare Master Data", url: "/platformadmin/master-data/healthcare", icon: HeartPulse },
                ],
            },
            {
                title: "Shopping",
                url: "/platformadmin/catalog/products",
                icon: ShoppingBag,
                children: [
                    { title: "Master Products", url: "/platformadmin/catalog/products", icon: Package },
                    { title: "Master Services", url: "/platformadmin/catalog/services", icon: Briefcase },
                    { title: "Product Categories", url: "/platformadmin/categories?type=product", icon: FolderTree },
                    { title: "Service Categories", url: "/platformadmin/categories?type=service", icon: FolderTree },
                ],
            },
            {
                title: "Professionals",
                url: "/platformadmin/categories?type=professional",
                icon: UserCheck,
                children: [
                    { title: "Professional Categories", url: "/platformadmin/categories?type=professional", icon: FolderTree },
                    { title: "All Professionals", url: "/platformadmin/professionals", icon: UserCheck },
                ],
            },
            {
                title: "Jobs",
                url: "/platformadmin/catalog/jobs",
                icon: Briefcase,
                children: [
                    { title: "Master Jobs", url: "/platformadmin/catalog/jobs", icon: Briefcase },
                    { title: "Job Categories", url: "/platformadmin/categories?type=job", icon: FolderTree },
                ],
            },
            {
                title: "Courses",
                url: "/platformadmin/catalog/courses",
                icon: BookOpen,
                children: [
                    { title: "Master Courses", url: "/platformadmin/catalog/courses", icon: BookOpen },
                    { title: "Course Categories", url: "/platformadmin/categories?type=course", icon: FolderTree },
                    { title: "Education Vertical Master", url: "/platformadmin/master-data/education", icon: GraduationCap },
                ],
            },
            {
                title: "Property",
                url: "/platformadmin/catalog/properties",
                icon: Building,
                children: [
                    { title: "Master Properties", url: "/platformadmin/catalog/properties", icon: Building2 },
                    { title: "Property Master Data", url: "/platformadmin/master-data/properties", icon: Layers },
                    { title: "Property Categories", url: "/platformadmin/categories?type=property", icon: FolderTree },
                ],
            },
            {
                title: "Vehicle",
                url: "/platformadmin/catalog/vehicles",
                icon: Car,
                children: [
                    { title: "Master Vehicles", url: "/platformadmin/catalog/vehicles", icon: Car },
                    { title: "Vehicle Master Data", url: "/platformadmin/master-data/vehicles", icon: Layers },
                    { title: "Vehicle Categories", url: "/platformadmin/categories?type=vehicle", icon: FolderTree },
                ],
            },
            {
                title: "Events",
                url: "/platformadmin/catalog/events",
                icon: CalendarDays,
                children: [
                    { title: "Master Events", url: "/platformadmin/catalog/events", icon: CalendarDays },
                    { title: "Event Master Data", url: "/platformadmin/master-data/events", icon: Layers },
                    { title: "Event Categories", url: "/platformadmin/categories?type=event", icon: FolderTree },
                ],
            },
            {
                title: "Financial",
                url: "/platformadmin/categories?type=finance",
                icon: Landmark,
                children: [
                    { title: "Finance Categories", url: "/platformadmin/categories?type=finance", icon: FolderTree },
                    { title: "Finance Services Catalog", url: "/platformadmin/marketing/services?type=finance", icon: Landmark },
                ],
            },
            {
                title: "Dishes",
                url: "/platformadmin/catalog/dishes",
                icon: UtensilsCrossed,
                children: [
                    { title: "Master Dishes", url: "/platformadmin/catalog/dishes", icon: UtensilsCrossed },
                    { title: "Restaurant & Dish Master", url: "/platformadmin/master-data/restaurants", icon: Layers },
                    { title: "Dish Categories", url: "/platformadmin/categories?type=dish", icon: FolderTree },
                    { title: "Menu Categories", url: "/platformadmin/master-data/restaurants?type=menu_categories", icon: FolderTree },
                    { title: "Menu Subcategories", url: "/platformadmin/master-data/restaurants?type=menu_subcategories", icon: Layers },
                    { title: "Dishes", url: "/platformadmin/master-data/restaurants?type=dishes", icon: UtensilsCrossed },
                    { title: "Cuisines", url: "/platformadmin/master-data/restaurants?type=cuisines", icon: Sparkles },
                    { title: "Dietary Types", url: "/platformadmin/master-data/restaurants?type=dietary_types", icon: Heart },
                    { title: "Food Types", url: "/platformadmin/master-data/restaurants?type=food_types", icon: UtensilsCrossed },
                    { title: "Serving Units", url: "/platformadmin/master-data/restaurants?type=serving_units", icon: SlidersHorizontal },
                    { title: "Meal Types", url: "/platformadmin/master-data/restaurants?type=meal_types", icon: Clock },
                    { title: "Ingredients", url: "/platformadmin/master-data/restaurants?type=ingredients", icon: Package },
                    { title: "Allergen Types", url: "/platformadmin/master-data/restaurants?type=allergen_types", icon: AlertTriangle },
                ],
            },
            {
                title: "Rooms",
                url: "/platformadmin/catalog/rooms",
                icon: BedDouble,
                children: [
                    { title: "Master Rooms", url: "/platformadmin/catalog/rooms", icon: BedDouble },
                    { title: "Hotel & Room Master", url: "/platformadmin/master-data/hotels", icon: Layers },
                    { title: "Room Categories", url: "/platformadmin/categories?type=room", icon: FolderTree },
                ],
            },
            {
                title: "Places to Visit",
                url: "/platformadmin/catalog/places",
                icon: MapPin,
                children: [
                    { title: "Master Places", url: "/platformadmin/catalog/places", icon: MapPin },
                    { title: "Place Categories", url: "/platformadmin/categories?type=business", icon: FolderTree },
                ],
            },
        ],
    },

    {
        title: "Institutions",
        url: "/admin/institutions",
        icon: Building,
        children: [
            {
                title: "All Institutions",
                url: "/admin/institutions/list",
                icon: Building,
            },
            {
                title: "Programs",
                url: "/admin/institutions/programs",
                icon: GraduationCap,
            },
            {
                title: "Placements",
                url: "/admin/institutions/placements",
                icon: TrendingUp,
            },
            {
                title: "Facilities",
                url: "/admin/institutions/facilities",
                icon: Building,
            },
            {
                title: "Institution Cutoffs",
                url: "/admin/institutions/cutoffs",
                icon: ChartNoAxesColumnIncreasing,
            },
            {
                title: "Scholarships",
                url: "/admin/institutions/scholarships",
                icon: Trophy,
            },
            {
                title: "Libraries",
                url: "/admin/institutions/libraries",
                icon: LibraryBig,
            },
        ],
    },
    {
        title: "Library & Books",
        url: "/admin/institutions/libraries",
        icon: LibraryBig,
        children: [
            { title: "Digital & Central Libraries", url: "/admin/institutions/libraries", icon: LibraryBig },
            { title: "Master Books", url: "/platformadmin/education-master?section=books-catalog", icon: BookOpen },
            { title: "Book Academic Mappings", url: "/platformadmin/education-master?section=book-mappings", icon: BookCheck },
        ],
    },
    {
        title: "Admin",
        url: "/admin/vendors",
        icon: ShieldCheck,
        children: [
            { title: "Products", url: "/admin/marketing/products", moduleKey: "admin_products", icon: ShoppingBag },
            { title: "Services", url: "/admin/marketing/services", moduleKey: "admin_services", icon: Briefcase },
            { title: "Courses", url: "/admin/marketing/courses", moduleKey: "admin_courses", icon: BookOpen },
            { title: "Vehicles", url: "/admin/marketing/vehicles", moduleKey: "admin_vehicles", icon: Car },
            { title: "Properties", url: "/admin/marketing/properties", moduleKey: "admin_properties", icon: Building2 },
            { title: "Events", url: "/admin/marketing/events", moduleKey: "admin_events", icon: CalendarDays },
            { title: "Dishes & Menu", url: "/admin/marketing/dishes", moduleKey: "admin_dishes", icon: UtensilsCrossed },
            { title: "Rooms & Stays", url: "/admin/marketing/rooms", moduleKey: "admin_rooms", icon: BedDouble },
            { title: "Places to Visit", url: "/admin/marketing/places", moduleKey: "admin_places", icon: MapPin },
            { title: "Jobs", url: "/admin/staff/jobs", moduleKey: "admin_jobs", icon: Briefcase },
            { title: "Professionals", url: "/admin/profiles?tab=professional", moduleKey: "admin_professionals", icon: UserCheck },
            { title: "Finance", url: "/admin/marketing/services?type=finance", moduleKey: "admin_finance_services", icon: Landmark },
            { title: "Patients", url: "/admin/sales/patients", moduleKey: "admin_patients", icon: HeartPulse },
            { title: "Students", url: "/admin/sales/students", moduleKey: "admin_students", icon: GraduationCap },
            { title: "Clients", url: "/admin/sales/clients", moduleKey: "admin_clients", icon: Building2 },
            { title: "Vendors", url: "/admin/vendors", moduleKey: "admin_vendors", icon: Store },
            { title: "Inventory", url: "/admin/inventory", moduleKey: "admin_inventory", icon: Boxes },
            { title: "Team", url: "/admin/team", moduleKey: "admin_team", icon: Users },
            { title: "Business Calendar", url: "/admin/calendar", moduleKey: "admin_calendar", icon: CalendarDays },
            { title: "Attendance Setup", url: "/admin/master-data/attendance-setup", moduleKey: "admin_attendance_setup", icon: ClipboardCheck },
            { title: "Noticeboard", url: "/admin/noticeboard", moduleKey: "admin_noticeboard", icon: Bell },
            { title: "Generate Documents", url: "/admin/administration/generate-documents", moduleKey: "admin_generate_documents", icon: Sparkles },
        ],
    },
    {
        title: "Details Information",
        url: "/admin/company?tab=contact-branches",
        permissionPath: "/admin/company",
        icon: Building2,
        children: [
            { title: "Identity", url: "/admin/company?tab=contact-branches", icon: Building2 },
            { title: "Address", url: "/admin/company?tab=address", icon: MapPin },
            { title: "Working Hours", url: "/admin/company?tab=working-hours", icon: Clock },
            { title: "About Us", url: "/admin/company?tab=about-institute", icon: Info },
            { title: "Mission, Vision & Goals", url: "/admin/company?tab=mission-vision-goal", icon: Target },
            { title: "About Founder", url: "/admin/company?tab=about-founder", icon: User },
            { title: "Payment Methods", url: "/admin/company?tab=payment-methods", icon: CreditCard },
            { title: "FAQs", url: "/admin/company?tab=faqs", icon: HelpCircle },
            { title: "Privacy Policy", url: "/admin/company?tab=privacy-policy", icon: ShieldCheck },
            { title: "Terms & Conditions", url: "/admin/company?tab=terms-and-conditions", icon: FileText },
            { title: "Copyright Policy", url: "/admin/company?tab=copyright-policy", icon: Copyright },
            { title: "Refund Policy", url: "/admin/company?tab=refund-policy", icon: RefreshCw },
            { title: "Social Media Links", url: "/admin/company?tab=social-links", icon: Share2 },
        ],
    },
    {
        title: "Medical Staff",
        url: "/admin/medical-staff",
        icon: Pill,
    },
    {
        title: "Settings",
        url: "/admin/settings",
        icon: Settings,
        children: [
            { title: "General", url: "/admin/settings", icon: Palette },
            { title: "Email / SMTP", url: "/admin/settings?tab=email", icon: Mail },
            { title: "Packages", url: "/admin/settings/packages", icon: Boxes },
            { title: "Performance Settings", url: "/admin/settings/performance", icon: Trophy },
            { title: "Controls", url: "/admin/notifications/settings", permissionPath: "/admin/notifications/settings", icon: Settings },
            { title: "Support", url: "/admin/support", icon: LifeBuoy },
            { title: "Logs", url: "/admin/settings/logs", icon: History },
            { title: "Recycle Bin", url: "/admin/settings/recycle-bin", icon: Trash2 },
            { title: "Tracker", url: "/admin/settings/tracker", icon: Radar },
            { title: "Notifications", url: "/admin/settings/notifications", icon: Bell },
            { title: "Reviews Moderation", url: "/admin/reviews", icon: MessageSquareHeart },
            { title: "Payments", url: "/admin/settings/payments", icon: CreditCard },
            { title: "Subscription", url: "/admin/settings/subscription", icon: BadgeDollarSign },
            { title: "AI Settings", url: "/admin/ai-settings", icon: Sparkles },
            { title: "Security", url: "/admin/settings/security", icon: Lock },
            {
                title: "Help Center",
                url: "/admin/settings/help-center",
                icon: HelpCircle,
                children: [
                    { title: "Categories", url: "/admin/settings/help-center/categories", icon: FolderTree },
                    { title: "Articles", url: "/admin/settings/help-center/articles", icon: BookOpen },
                    { title: "Recent Updates", url: "/admin/settings/help-center/updates", icon: Megaphone },
                    { title: "Analytics", url: "/admin/settings/help-center/analytics", icon: BarChart3 },
                ],
            },
        ],
    },
];

interface SidebarItem {
    title: string;
    url: string;
    permissionPath?: string;
    moduleKey?: string;
    icon?: ComponentType<{ className?: string }>;
    children?: SidebarItem[];
    badge?: string;
}

function getActiveSidebarLeaf(
    items: SidebarItem[],
    pathname: string,
    searchParam?: string | null,
    searchTab?: string | null,
    searchType?: string | null
): string | null {
    const matches: Array<{ key: string; pathLength: number }> = [];

    const visit = (item: SidebarItem) => {
        if (item.children?.length) {
            item.children.forEach(visit);
            return;
        }

        const key = item.permissionPath ?? item.url;
        if (item.permissionPath?.startsWith("/admin/access-control/")) {
            if (
                normalizeAdminPath(pathname) === "/admin/access-control" &&
                item.url.includes(`section=${searchParam ?? ""}`)
            ) {
                matches.push({ key: item.url, pathLength: item.permissionPath.length + 10 });
            }
            return;
        }



        if (item.url.startsWith("/admin/company")) {
            const itemTab = item.url.includes("tab=")
                ? item.url.split("tab=")[1]?.split("&")[0]
                : "contact-branches";
            const currentTab = searchTab || searchParam || "contact-branches";
            const normPath = normalizeAdminPath(pathname);
            if (
                (normPath === "/admin/company" || normPath === "/workspace/company") &&
                itemTab === currentTab
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 20 });
            }
            return;
        }

        if (item.url.startsWith("/admin/my-profile")) {
            const itemTab = item.url.includes("tab=")
                ? item.url.split("tab=")[1]?.split("&")[0]
                : "my-data";
            const currentTab = searchTab || searchParam || "my-data";
            if (
                normalizeAdminPath(pathname) === "/admin/my-profile" &&
                itemTab === currentTab
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 10 });
            }
            return;
        }

        if (item.url.startsWith("/admin/analytics")) {
            const itemTab = item.url.includes("tab=")
                ? item.url.split("tab=")[1]?.split("&")[0]
                : "overview";
            const currentTab = searchTab || searchParam || "overview";
            if (
                normalizeAdminPath(pathname) === "/admin/analytics" &&
                itemTab === currentTab
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 10 });
            }
            return;
        }

        if (item.url.startsWith("/admin/profiles")) {
            const itemTab = item.url.includes("tab=")
                ? item.url.split("tab=")[1]?.split("&")[0]
                : "business";
            const currentTab = searchTab || searchParam || "business";
            const normPath = normalizeAdminPath(pathname);
            if (
                (normPath === "/admin/profiles" || normPath === "/platformadmin/profiles" || normPath === "/workspace/profiles") &&
                itemTab === currentTab
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 15 });
            }
            return;
        }

        if (item.url === "/workspace/subscription") {
            const normPath = normalizeAdminPath(pathname);
            if (normPath === "/workspace/subscription" || normPath === "/admin/subscription" || normPath === "/admin/settings/subscription" || normPath === "/admin/settings/packages") {
                matches.push({ key: item.url, pathLength: 999 });
            }
            return;
        }

        if (item.url === "/admin/settings" || item.url.startsWith("/admin/settings?")) {
            const itemTab = item.url.includes("tab=")
                ? item.url.split("tab=")[1]?.split("&")[0]
                : "general";
            const currentTab = searchTab || searchParam || "general";
            if (
                normalizeAdminPath(pathname) === "/admin/settings" &&
                itemTab === currentTab
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 20 });
            }
            return;
        }

        if (item.url.startsWith("/admin/categories") || item.url.startsWith("/platformadmin/categories")) {
            const itemType = item.url.includes("type=")
                ? item.url.split("type=")[1]?.split("&")[0]
                : null;
            const currentType = searchType || searchParam || searchTab || "business";
            if (
                normalizeAdminPath(pathname) === "/admin/categories" &&
                itemType === currentType
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 15 });
            }
            return;
        }

        if (item.url.startsWith("/platformadmin/master-data/restaurants")) {
            const itemType = item.url.includes("type=")
                ? item.url.split("type=")[1]?.split("&")[0]
                : null;
            const currentType = searchType || searchTab || null;
            const normPath = normalizeAdminPath(pathname);
            if (normPath === "/admin/master-data/restaurants") {
                if (itemType && currentType && itemType === currentType) {
                    matches.push({ key: item.url, pathLength: item.url.length + 25 });
                } else if (!itemType && !currentType) {
                    matches.push({ key: item.url, pathLength: item.url.length + 10 });
                }
            }
            return;
        }

        if (item.url.startsWith("/platformadmin/education-master")) {
            const itemSec = item.url.includes("section=")
                ? item.url.split("section=")[1]?.split("&")[0]
                : "overview";
            const currentSec = searchParam || searchTab || "overview";
            const normPath = normalizeAdminPath(pathname);
            if (
                (normPath === "/platformadmin/education-master" || normPath === "/admin/education-master") &&
                itemSec === currentSec
            ) {
                matches.push({ key: item.url, pathLength: item.url.length + 25 });
            }
            return;
        }

        const itemPath = item.url.split("?")[0];
        if (adminPathMatchesRoute(pathname, itemPath)) {
            matches.push({ key: item.url, pathLength: normalizeAdminPath(itemPath).length });
        }
    };

    items.forEach(visit);
    matches.sort((a, b) => b.pathLength - a.pathLength);
    return matches[0]?.key ?? null;
}

function isPathActive(item: SidebarItem, activeLeaf: string | null): boolean {
    if (item.children?.length) {
        return item.children.some((child) => isPathActive(child, activeLeaf));
    }

    return (item.url === activeLeaf) || ((item.permissionPath ?? item.url) === activeLeaf);
}

function filterNavItems(
    items: SidebarItem[],
    canPage: (pathname: string) => boolean
): SidebarItem[] {
    return items
        .map((item) => {
            const children = item.children
                ? filterNavItems(
                    item.children,
                    canPage
                )
                : undefined;
            const itemAllowed = canPage(item.permissionPath ?? item.url);

            if (!itemAllowed && (!children || children.length === 0)) {
                return null;
            }

            return children ? { ...item, children } : item;
        })
        .filter((item): item is SidebarItem => item !== null);
}

let cachedInstitutionOptionsKey: string | null = null;
let cachedInstitutionOptions: ActiveInstitutionSummary[] | null = null;
let cachedInstitutionOptionsPromise: Promise<ActiveInstitutionSummary[]> | null = null;

async function getCachedInstitutionOptions(
    accessToken: string,
    isPlatformAdmin: boolean,
    userId?: number | null
): Promise<ActiveInstitutionSummary[]> {
    const key = `${userId ?? "anon"}_${isPlatformAdmin ? "platform" : "inst"}`;
    if (cachedInstitutionOptionsKey === key && cachedInstitutionOptions) {
        return cachedInstitutionOptions;
    }
    if (cachedInstitutionOptionsPromise) return cachedInstitutionOptionsPromise;

    const url = isPlatformAdmin
        ? "/api/admin/institutions/options"
        : "/api/admin/institutions/options?scope=mine";

    cachedInstitutionOptionsPromise = fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
    })
        .then(async (res) => {
            const json = await readJsonResponse<{ institutions?: Array<{ id: number; name: string; type_name?: string; logo_url?: string | null }> }>(res);
            if (!res.ok) return [];
            const rows = (json.institutions ?? []).map((inst) => ({
                id: inst.id,
                name: inst.name,
                roleName: isPlatformAdmin ? "Platform Admin" : "Business Workspace",
                logoUrl: inst.logo_url ?? null,
                boardId: null,
                boardName: null,
            }));
            if (rows.length > 0) {
                cachedInstitutionOptionsKey = key;
                cachedInstitutionOptions = rows;
            }
            return rows;
        })
        .catch(() => [])
        .finally(() => {
            cachedInstitutionOptionsPromise = null;
        });

    return cachedInstitutionOptionsPromise;
}

export function AppSidebar() {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const router = useRouter();
    const { user, accessToken, clearAuth } = useAuthStore();
    const moduleAccessLevels = useAuthStore((s) => s.moduleAccessLevels) || {};
    const routeAccessLevels = useAuthStore((s) => s.routeAccessLevels) || {};
    const hasRoleModuleAccess = useCallback(
        (keys: string[]) =>
            keys.some((k) => {
                const lvl = moduleAccessLevels[k];
                return lvl === "view" || lvl === "edit";
            }),
        [moduleAccessLevels]
    );
    const hasRoleModulePrefixAccess = useCallback(
        (prefixes: string[]) =>
            Object.entries(moduleAccessLevels).some(
                ([k, lvl]) =>
                    (lvl === "view" || lvl === "edit") &&
                    prefixes.some((p) => k === p || k.startsWith(`${p}_`))
            ),
        [moduleAccessLevels]
    );
    const canonicalPathname = toCanonicalAdminPath(pathname);
    const roleHref = (url: string) => {
        return toRoleRoutePath(url, user);
    };
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [switchAccountOpen, setSwitchAccountOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [createBusinessOpen, setCreateBusinessOpen] = useState(false);
    const isPlatformAccount = Boolean(user?.role_codes?.includes("platform_admin") || user?.is_super_admin || pathname?.startsWith("/platformadmin"));
    const isWorkspaceMode = Boolean(pathname?.startsWith("/workspace"));
    const isPlatformAdmin = isPlatformAccount && !isWorkspaceMode;
    const hasBusinessOrProfessional = Boolean(
        user?.has_business_profile ||
        user?.has_professional_profile ||
        user?.role_codes?.includes("institution_admin") ||
        user?.role_codes?.includes("business_owner") ||
        user?.role_codes?.includes("professional_provider")
    );
    const isInstitutionAdmin = Boolean((user?.role_codes?.includes("institution_admin") || isInstitutionAdminUser(user) || hasBusinessOrProfessional || (isPlatformAccount && isWorkspaceMode)) && !isPlatformAdmin);
    const isParent = Boolean(user?.role_codes?.includes("parent") && !isPlatformAdmin && !isInstitutionAdmin);
    const isStudent = Boolean((user?.role_codes?.includes("student") || (user as { roles?: string[] })?.roles?.includes("student") || user?.primary_role === "student") && !isPlatformAdmin && !isInstitutionAdmin && !isParent);
    const isTeacher = Boolean((user?.role_codes?.includes("teacher") || (user as { roles?: string[] })?.roles?.includes("teacher") || user?.primary_role === "teacher" || user?.primary_role?.toLowerCase() === "teacher") && !isPlatformAdmin && !isInstitutionAdmin);
    const isClient = Boolean(
        (
            user?.role_codes?.some((r) => String(r).toLowerCase() === "client") ||
            (user as { roles?: string[] })?.roles?.some((r) => String(r).toLowerCase() === "client") ||
            String(user?.primary_role ?? "").toLowerCase() === "client" ||
            user?.memberships?.some((m) => String(m.role_code ?? "").toLowerCase() === "client")
        ) &&
        !isPlatformAdmin &&
        !isInstitutionAdmin
    );
    const isStaff = isStaffUser(user as any);
    const isPortalNoBusiness = isPortalUserWithoutBusiness(user as any);
    const isCustomer = Boolean(
        !isStaff &&
        !isClient &&
        !isPlatformAdmin &&
        !isInstitutionAdmin &&
        !hasBusinessOrProfessional && (
            user?.is_customer === true ||
            user?.role_codes?.includes("customer") ||
            user?.role_codes?.includes("consumer") ||
            (user as { roles?: string[] })?.roles?.includes("customer") ||
            (user as { roles?: string[] })?.roles?.includes("consumer") ||
            user?.primary_role === "customer" ||
            user?.primary_role === "consumer" ||
            (!user?.has_business_profile && !user?.has_professional_profile && !isTeacher && !isStudent && !isParent && !isClient)
        )
    );
    const isRoleInstitutionUser = Boolean(!isPlatformAdmin && !isInstitutionAdmin && user?.role_codes?.some((role) => ["student", "teacher", "parent", "driver"].includes(role)));
    const isHeadOfOperations = Boolean(
        user?.role_codes?.some((r: string) => ["head_of_operations", "hod", "operation_head", "operations_head"].includes(r)) ||
        ["head_of_operations", "hod", "operation_head", "operations_head"].includes((user as any)?.role) ||
        ["head_of_operations", "hod", "operation_head", "operations_head"].includes(user?.primary_role || "") ||
        (user as any)?.roles?.some((r: string) => ["head_of_operations", "hod", "operation_head", "operations_head"].includes(r))
    );
    const [activeInstitutionId, setActiveInstitutionId] = useState<number | null>(() => {
        return getStoredActiveInstitutionId();
    });
    const [parentChildren, setParentChildren] = useState<ActiveChildSummary[]>(() => {
        return getStoredParentChildren();
    });
    const [activeChildStudentId, setActiveChildStudentId] = useState<number | null>(() => {
        return getStoredActiveChildStudentId();
    });
    const [studentEnrollments, setStudentEnrollments] = useState<ActiveStudentEnrollment[]>([]);
    const [activeStudentEnrollmentId, setActiveStudentEnrollmentId] = useState<number | null>(() =>
        getStoredActiveStudentEnrollmentId()
    );
    const userInstitutionOptions = useMemo(() => getUserInstitutionOptions(user), [user]);
    const [fetchedInstitutions, setFetchedInstitutions] = useState<ActiveInstitutionSummary[]>([]);
    const [disabledBusinessTypeRoutes, setDisabledBusinessTypeRoutes] = useState<string[]>(() => {
        return useAuthStore.getState().disabledBusinessTypeRoutes || [];
    });
    const [disabledBusinessTypeKeys, setDisabledBusinessTypeKeys] = useState<string[]>([]);
    const [addedListingTypes, setAddedListingTypes] = useState<string[]>([]);
    const [accessResolved, setAccessResolved] = useState<boolean>(false);
    const [accessRefreshTick, setAccessRefreshTick] = useState(0);

    useEffect(() => {
        let lastFocusAt = 0;
        const handleExplicitRefresh = () => setAccessRefreshTick((t) => t + 1);
        const handleFocusRefresh = () => {
            if (Date.now() - lastFocusAt < 60_000) return;
            lastFocusAt = Date.now();
            setAccessRefreshTick((t) => t + 1);
        };
        window.addEventListener("role-module-access-updated", handleExplicitRefresh);
        window.addEventListener("focus", handleFocusRefresh);
        return () => {
            window.removeEventListener("role-module-access-updated", handleExplicitRefresh);
            window.removeEventListener("focus", handleFocusRefresh);
        };
    }, []);
    const [activityCountsByRoute, setActivityCountsByRoute] = useState<Record<string, number>>({});
    const [totalCountsByRoute, setTotalCountsByRoute] = useState<Record<string, number>>({});
    const [baselineTotalsByRoute, setBaselineTotalsByRoute] = useState<Record<string, number>>({});

    const countBaselineStorageKey = useMemo(() => {
        if (!user?.id) return null;
        const scopeKey = isPlatformAdmin && !activeInstitutionId ? "platform" : `biz_${activeInstitutionId ?? "none"}`;
        return `sidebar_count_baseline_${user.id}_${scopeKey}`;
    }, [user?.id, isPlatformAdmin, activeInstitutionId]);

    const applyTotalCountsSnapshot = useCallback(
        (incoming: Record<string, number> | undefined) => {
            if (!incoming) return;
            setTotalCountsByRoute(incoming);
            if (!countBaselineStorageKey || typeof window === "undefined") return;
            try {
                const raw = window.localStorage.getItem(countBaselineStorageKey);
                const parsed: Record<string, number> = raw ? JSON.parse(raw) : {};
                let mutated = false;
                for (const [k, v] of Object.entries(incoming)) {
                    if (typeof parsed[k] !== "number") {
                        parsed[k] = Number(v || 0);
                        mutated = true;
                    }
                }
                if (mutated) {
                    window.localStorage.setItem(countBaselineStorageKey, JSON.stringify(parsed));
                }
                setBaselineTotalsByRoute(parsed);
            } catch {
                // ignore storage errors
            }
        },
        [countBaselineStorageKey]
    );

    const resolveLookupKeysForUrl = useCallback((rawUrl?: string | null): string[] => {
        if (!rawUrl) return [];
        const cleanFull = rawUrl.split("#")[0];
        const [pathPart, queryPart] = cleanFull.split("?");
        const canonicalPath = toCanonicalAdminPath(pathPart);
        const canonicalFull = queryPart ? `${canonicalPath}?${queryPart}` : canonicalPath;
        if (queryPart) {
            return Array.from(new Set([cleanFull, canonicalFull]));
        }
        return Array.from(new Set([cleanFull, canonicalFull, pathPart, canonicalPath]));
    }, []);

    const lastVisitedKeyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!countBaselineStorageKey || typeof window === "undefined") return;
        const qs = searchParams.toString();
        const currentFullKey = qs ? `${canonicalPathname}?${qs}` : canonicalPathname;
        if (lastVisitedKeyRef.current === currentFullKey) return;
        const hadPreviousRoute = lastVisitedKeyRef.current !== null;
        lastVisitedKeyRef.current = currentFullKey;
        if (!hadPreviousRoute || Object.keys(totalCountsByRoute).length === 0) return;

        const keys = resolveLookupKeysForUrl(currentFullKey);
        const matchedKey = keys.find((k) => typeof totalCountsByRoute[k] === "number");
        if (!matchedKey) return;

        try {
            const raw = window.localStorage.getItem(countBaselineStorageKey);
            const parsed: Record<string, number> = raw ? JSON.parse(raw) : {};
            if (parsed[matchedKey] !== totalCountsByRoute[matchedKey]) {
                parsed[matchedKey] = totalCountsByRoute[matchedKey];
                window.localStorage.setItem(countBaselineStorageKey, JSON.stringify(parsed));
                setBaselineTotalsByRoute(parsed);
            }
        } catch {
            // ignore storage errors
        }
    }, [canonicalPathname, searchParams, countBaselineStorageKey, totalCountsByRoute, resolveLookupKeysForUrl]);

    useEffect(() => {
        if (!accessToken || isStudent || isParent || isCustomer) return;
        let cancelled = false;

        let lastFetchAt = 0;
        const fetchCounts = async (force = false, bypassServerCache = false) => {
            if (!force && Date.now() - lastFetchAt < 15_000) return;
            lastFetchAt = Date.now();
            try {
                const params = new URLSearchParams();
                if (bypassServerCache) params.set("refresh", "1");
                if (activeInstitutionId) params.set("institutionId", String(activeInstitutionId));
                const url = params.toString() ? `/api/admin/activity-counts?${params.toString()}` : "/api/admin/activity-counts";
                const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
                if (activeInstitutionId) headers["x-institution-id"] = String(activeInstitutionId);
                const res = await fetch(url, {
                    headers,
                    credentials: "include",
                    cache: "no-store",
                });
                if (!res.ok) return;
                const data = await res.json();
                if (!cancelled && data?.success) {
                    if (data.countsByRoute) setActivityCountsByRoute(data.countsByRoute);
                    if (data.totalCountsByRoute) applyTotalCountsSnapshot(data.totalCountsByRoute);
                }
            } catch {
                // ignore background badge fetch failures
            }
        };

        const initialRoute = (canonicalPathname || "").split("?")[0].split("#")[0];
        const willPostMarkSeen = Boolean(initialRoute.startsWith("/admin/") || initialRoute === "/workspace/subscription");
        if (!willPostMarkSeen) {
            void fetchCounts(true);
        }
        const intervalId = window.setInterval(() => {
            if (document.visibilityState === "visible") void fetchCounts(true);
        }, 60_000);
        const handleRefresh = (e: Event) => {
            const detail = (e as CustomEvent<{ countsByRoute?: Record<string, number>; totalCountsByRoute?: Record<string, number>; refresh?: boolean }>).detail;
            if (detail?.countsByRoute || detail?.totalCountsByRoute) {
                if (detail.countsByRoute) setActivityCountsByRoute(detail.countsByRoute);
                if (detail.totalCountsByRoute) applyTotalCountsSnapshot(detail.totalCountsByRoute);
                lastFetchAt = Date.now();
                return;
            }
            void fetchCounts(true, Boolean(detail?.refresh));
        };
        const handleVisibility = () => {
            if (document.visibilityState === "visible") void fetchCounts();
        };

        window.addEventListener("admin-activity-counts-updated", handleRefresh);
        window.addEventListener("focus", handleVisibility);
        document.addEventListener("visibilitychange", handleVisibility);

        return () => {
            cancelled = true;
            window.clearInterval(intervalId);
            window.removeEventListener("admin-activity-counts-updated", handleRefresh);
            window.removeEventListener("focus", handleVisibility);
            document.removeEventListener("visibilitychange", handleVisibility);
        };
    }, [accessToken, isStudent, isParent, isCustomer, activeInstitutionId, applyTotalCountsSnapshot]);

    useEffect(() => {
        if (!accessToken || !canonicalPathname || isStudent || isParent || isCustomer) return;
        const cleanRoute = canonicalPathname.split("?")[0].split("#")[0];
        if (!cleanRoute.startsWith("/admin/") && cleanRoute !== "/workspace/subscription") return;

        let cancelled = false;
        const postParams = new URLSearchParams();
        if (activeInstitutionId) postParams.set("institutionId", String(activeInstitutionId));
        const postUrl = postParams.toString() ? `/api/admin/activity-counts?${postParams.toString()}` : "/api/admin/activity-counts";
        const postHeaders: Record<string, string> = {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
        };
        if (activeInstitutionId) postHeaders["x-institution-id"] = String(activeInstitutionId);
        fetch(postUrl, {
            method: "POST",
            headers: postHeaders,
            credentials: "include",
            body: JSON.stringify({ route: cleanRoute }),
        })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (!cancelled && data?.success) {
                    if (data.countsByRoute) setActivityCountsByRoute(data.countsByRoute);
                    if (data.totalCountsByRoute) applyTotalCountsSnapshot(data.totalCountsByRoute);
                    window.dispatchEvent(new CustomEvent("admin-activity-counts-updated", { detail: data }));
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [accessToken, canonicalPathname, isStudent, isParent, isCustomer, activeInstitutionId, applyTotalCountsSnapshot]);

    useEffect(() => {
        if (
            (!isInstitutionAdmin &&
                !isPlatformAccount &&
                !isStaff &&
                !isTeacher &&
                !isHeadOfOperations &&
                userInstitutionOptions.length === 0) ||
            !accessToken
        ) {
            return;
        }
        const key = `${user?.id ?? "anon"}_${isPlatformAccount ? "platform" : "inst"}`;
        if (cachedInstitutionOptionsKey === key && cachedInstitutionOptions && cachedInstitutionOptions.length > 0) {
            setFetchedInstitutions(cachedInstitutionOptions);
            return;
        }
        let cancelled = false;
        getCachedInstitutionOptions(accessToken, isPlatformAccount, user?.id).then((rows) => {
            if (cancelled || rows.length === 0) return;
            setFetchedInstitutions(rows);
        });
        return () => { cancelled = true; };
    }, [accessToken, isInstitutionAdmin, isPlatformAccount, isStaff, isTeacher, isHeadOfOperations, user?.id, user?.has_business_profile, userInstitutionOptions.length, accessRefreshTick]);

    const institutionTeams = useMemo(() => {
        if (!isInstitutionAdmin && !isPlatformAccount) return [];
        const portalRoles = new Set(NON_STAFF_PORTAL_ROLE_CODES.map((c) => c.toLowerCase()));
        const unique = new Map<number, ActiveInstitutionSummary>();
        for (const inst of userInstitutionOptions) {
            if (!isPlatformAccount) {
                const membership = (user?.memberships ?? []).find(
                    (m) => Number(m.institution_id) === Number(inst.id)
                );
                const roleCode = String(membership?.role_code ?? "").toLowerCase();
                const roleName = String(inst.roleName ?? "").toLowerCase();
                if ((roleCode && portalRoles.has(roleCode)) || portalRoles.has(roleName)) {
                    continue;
                }
            }
            unique.set(inst.id, inst);
        }
        for (const inst of fetchedInstitutions) {
            if (!unique.has(inst.id)) {
                unique.set(inst.id, inst);
            }
        }
        return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
    }, [isInstitutionAdmin, isPlatformAccount, userInstitutionOptions, fetchedInstitutions, user?.memberships]);

    const activeInstitution =
        institutionTeams.find((membership) => membership.id === activeInstitutionId) ??
        institutionTeams[0] ??
        null;
    const activeInstitutionStorageId = activeInstitution?.id ?? null;
    const effectiveInstitutionId = activeInstitutionStorageId ?? activeInstitutionId ?? userInstitutionOptions[0]?.id ?? null;

    // Automatically sync activeInstitutionId to effective institution when user belongs to an institution
    useEffect(() => {
        if (activeInstitutionStorageId && activeInstitutionStorageId !== activeInstitutionId) {
            setActiveInstitutionId(activeInstitutionStorageId);
            setStoredActiveInstitutionId(activeInstitutionStorageId);
        }
    }, [activeInstitutionStorageId, activeInstitutionId]);

    const isPlatformAdminPanel = isPlatformAdmin && Boolean(pathname?.startsWith("/platformadmin"));

    useEffect(() => {
        if (!accessToken) return;
        // If Platform Admin is viewing the platform management panel itself (/platformadmin), never filter by an institution's business type
        if (isPlatformAdminPanel) {
            setDisabledBusinessTypeRoutes([]);
            setDisabledBusinessTypeKeys([]);
            useAuthStore.getState().setDisabledBusinessTypeRoutes([]);
            useAuthStore.getState().setSectionAccessLevels({}, {});
            setAccessResolved(true);
            return;
        }

        const cacheKey = `my_access_cache_v1_${user?.id ?? "anon"}_${effectiveInstitutionId ?? "default"}`;
        let hasCacheHit = false;
        try {
            const cachedRaw = typeof window !== "undefined" ? window.sessionStorage.getItem(cacheKey) : null;
            if (cachedRaw) {
                const cached = JSON.parse(cachedRaw);
                if (cached && Array.isArray(cached.disabledRoutes)) {
                    setDisabledBusinessTypeRoutes(cached.disabledRoutes);
                    useAuthStore.getState().setDisabledBusinessTypeRoutes(cached.disabledRoutes);
                    useAuthStore.getState().setSectionAccessLevels(
                        cached.routeAccessLevels || {},
                        cached.moduleAccessLevels || {},
                    );
                    setDisabledBusinessTypeKeys(Array.isArray(cached.disabledKeys) ? cached.disabledKeys : []);
                    setAddedListingTypes(Array.isArray(cached.addedListingTypes) ? cached.addedListingTypes : []);
                    hasCacheHit = true;
                    setAccessResolved(true);
                }
            }
        } catch {
            // ignore cache parse errors
        }

        if (!hasCacheHit) {
            setAccessResolved(false);
        }

        let cancelled = false;
        const instParam = effectiveInstitutionId ? `?institutionId=${effectiveInstitutionId}` : "";
        fetch(`/api/admin/business-type-access/my-access${instParam}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
        })
            .then((r) => r.json())
            .then((res) => {
                if (cancelled) return;
                const nextDisabledRoutes = Array.isArray(res.disabledRoutes) ? res.disabledRoutes : [];
                const nextDisabledKeys = Array.isArray(res.disabledKeys) ? res.disabledKeys : [];
                const nextAddedTypes = Array.isArray(res.addedListingTypes) ? res.addedListingTypes : [];
                const nextRouteLevels = res.routeAccessLevels || {};
                const nextModuleLevels = res.moduleAccessLevels || {};

                setDisabledBusinessTypeRoutes(nextDisabledRoutes);
                useAuthStore.getState().setDisabledBusinessTypeRoutes(nextDisabledRoutes);
                useAuthStore.getState().setSectionAccessLevels(nextRouteLevels, nextModuleLevels);
                setDisabledBusinessTypeKeys(nextDisabledKeys);
                setAddedListingTypes(nextAddedTypes);
                setAccessResolved(true);

                try {
                    if (typeof window !== "undefined") {
                        window.sessionStorage.setItem(
                            cacheKey,
                            JSON.stringify({
                                savedAt: Date.now(),
                                disabledRoutes: nextDisabledRoutes,
                                disabledKeys: nextDisabledKeys,
                                addedListingTypes: nextAddedTypes,
                                routeAccessLevels: nextRouteLevels,
                                moduleAccessLevels: nextModuleLevels,
                            }),
                        );
                    }
                } catch {
                    // ignore storage quota errors
                }
            })
            .catch(() => {
                if (cancelled) return;
                setDisabledBusinessTypeRoutes([]);
                setDisabledBusinessTypeKeys([]);
                useAuthStore.getState().setDisabledBusinessTypeRoutes([]);
                useAuthStore.getState().setSectionAccessLevels({}, {});
                setAddedListingTypes([]);
                setAccessResolved(true);
            });
        return () => {
            cancelled = true;
        };
    }, [isPlatformAdminPanel, accessToken, effectiveInstitutionId, accessRefreshTick, user?.id]);

    const canAddBusinessProfile = Boolean(
        !isStaff &&
        !isHeadOfOperations &&
        !isPlatformAdmin &&
        !isInstitutionAdmin &&
        !hasBusinessOrProfessional
    );
    const staffInstitution = useMemo(() => {
        if (isPlatformAdmin || isInstitutionAdmin || isParent || isStudent) return null;
        return (
            userInstitutionOptions.find((institution) =>
                institution.roleName?.toLowerCase() === "teacher"
            ) ??
            userInstitutionOptions[0] ??
            null
        );
    }, [isInstitutionAdmin, isParent, isPlatformAdmin, isStudent, userInstitutionOptions]);
    const activeChild =
        parentChildren.find((child) => child.studentId === activeChildStudentId) ??
        parentChildren[0] ??
        null;
    const activeChildStorageId = activeChild?.studentId ?? null;
    const studentInstitution = user?.memberships?.find((membership) =>
        membership.role_code === "student" &&
        membership.institution_id &&
        membership.institution_name
    ) ?? null;
    const activeStudentEnrollment =
        studentEnrollments.find((enrollment) => enrollment.id === activeStudentEnrollmentId) ??
        studentEnrollments[0] ??
        null;
    const canPage = useCallback((pathname: string) => {
        if (isPlatformAdmin) {
            return true;
        }
        if (
            !isPlatformAdmin &&
            hasExplicitRoleAccessGrant(pathname, searchParams, routeAccessLevels, moduleAccessLevels)
        ) {
            return true;
        }
        if (isInstitutionAdmin) {
            if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) return false;
            if (pathname === "/admin/categories" || pathname.startsWith("/admin/categories/")) return false;
            if (pathname === "/admin/catalog" || pathname.startsWith("/admin/catalog/")) return false;
            if (pathname === "/admin/locations" || pathname.startsWith("/admin/locations/")) return false;
            if (
                (pathname === "/admin/institutions" || pathname.startsWith("/admin/institutions/")) &&
                !pathname.startsWith("/admin/institutions/libraries") &&
                !pathname.startsWith("/admin/institutions/academic-years")
            ) {
                return false;
            }
            if (pathname === "/admin/classroom" || pathname.startsWith("/admin/classroom/")) return false;
            if (pathname === "/admin/students" || pathname.startsWith("/admin/students/")) return false;
            return true;
        }
        if (isPortalNoBusiness || isCustomer) {
            const norm = normalizeAdminPath(pathname);
            return norm === "/admin" ||
                norm.startsWith("/admin/enquiries") ||
                norm.startsWith("/admin/sales/enquiries") ||
                norm.startsWith("/admin/bookings") ||
                norm.startsWith("/admin/sales/bookings") ||
                norm.startsWith("/admin/orders") ||
                norm.startsWith("/admin/sales/orders") ||
                norm.startsWith("/admin/sales/subscribers") ||
                norm.startsWith("/admin/favorites") ||
                norm === "/admin/finance" ||
                norm.startsWith("/admin/finance/transactions") ||
                norm.startsWith("/admin/finance/invoice") ||
                norm.startsWith("/admin/finance/recurring-expenses") ||
                norm.startsWith("/admin/finance/performance") ||
                norm.startsWith("/admin/account") ||
                (isClient && (norm.startsWith("/admin/operations/tasks") || norm.startsWith("/admin/operations/work"))) ||
                norm.startsWith("/admin/work-chat") ||
                norm.startsWith("/admin/operations/work-chat");
        }
        if (pathname === "/admin/account" || pathname.startsWith("/admin/account")) {
            return !isStudent && !isParent;
        }
        if (pathname === "/admin/my-profile" || pathname.startsWith("/admin/my-profile")) {
            return !isStudent && !isParent;
        }
        if (isInstitutionAdmin && pathname === "/admin/classroom/my-timetable") {
            return true;
        }
        return (
            isAdminPathVisibleForRole(user, pathname) &&
            hasAdminPagePermission(user, pathname)
        );
    }, [user, isStudent, isParent, isInstitutionAdmin, isCustomer, isClient, isPortalNoBusiness, isPlatformAdmin, routeAccessLevels, moduleAccessLevels, searchParams]);
    const roleAwareNavItems = useMemo(
        () => {
            const portalFinanceItem: SidebarItem = {
                title: "Finance",
                url: "/admin/finance/transactions",
                icon: IndianRupee,
                children: [
                    { title: "Transactions", url: "/admin/finance/transactions", icon: ArrowLeftRight },
                    { title: "Invoice", url: "/admin/finance/invoice", icon: FileText },
                    { title: "Recurring Expenses", url: "/admin/finance/recurring-expenses", icon: CalendarDays },
                    { title: "Financial Performance", url: "/admin/finance/performance", icon: BarChart3 },
                ],
            };
            const portalSalesItem: SidebarItem = {
                title: "Sales",
                url: "/admin/sales/enquiries",
                icon: BadgeDollarSign,
                children: [
                    { title: "Enquiry", url: "/admin/sales/enquiries", icon: Mail },
                    { title: "Bookings", url: "/admin/sales/bookings", icon: CalendarCheck2 },
                    { title: "Orders", url: "/admin/sales/orders", icon: ShoppingCart },
                    { title: "Subscribers", url: "/admin/sales/subscribers", icon: Mail },
                ],
            };
            if (isPortalNoBusiness || isCustomer) {
                const clientCanViewWork = Boolean(
                    isClient &&
                    !disabledBusinessTypeRoutes.some((dr) => matchesDisabledBusinessRoute("/admin/operations/work", dr)) &&
                    (hasRoleModuleAccess(["operations_tasks", "operations"]) || moduleAccessLevels["operations_tasks"] !== "none")
                );
                return [
                    {
                        title: "Dashboard",
                        url: "/admin",
                        icon: LayoutDashboard,
                    },
                    ...(clientCanViewWork
                        ? [{
                            title: "Operations",
                            url: "/admin/operations/work",
                            icon: Briefcase,
                            children: [
                                { title: "Task Management", url: "/admin/operations/work", moduleKey: "operations_tasks", icon: ClipboardList },
                            ],
                        }]
                        : []),
                    {
                        title: "Favorites",
                        url: "/admin/favorites",
                        icon: Heart,
                    },
                    portalFinanceItem,
                    portalSalesItem,
                    {
                        title: "Work Chat",
                        url: "/admin/operations/work-chat",
                        icon: MessageSquare,
                    },
                ];
            }
            return navItems.flatMap((item) => {
                // Platform admin specific filters
                if (isPlatformAdmin) {
                    if (item.title === "Operations" || item.url.startsWith("/admin/operations")) return [];
                    if (item.title === "My Profile" || item.url.startsWith("/admin/my-profile")) return [];
                    if (item.title === "Manage Staff" || item.url.startsWith("/admin/staff")) return [];
                    if (item.title === "Finance" || item.url.startsWith("/admin/finance")) {
                        return [{
                            ...item,
                            url: "/platformadmin/finance/categories",
                            children: [
                                { title: "Transactions", url: "/platformadmin/finance/transactions", icon: ArrowLeftRight },
                                { title: "Finance Categories", url: "/platformadmin/finance/categories", icon: Tags },
                                { title: "Financial Performance", url: "/platformadmin/finance/performance", icon: BarChart3 },
                                { title: "Payment Methods", url: "/platformadmin/finance/payment-methods", icon: Landmark },
                            ],
                        }];
                    }
                    if (item.title === "Marketing" || item.url.startsWith("/admin/marketing")) return [];
                    if (item.title === "Analytics" || item.url === "/admin/analytics") return [];
                    if (item.title === "Sales" || item.url.startsWith("/admin/sales")) {
                        return [{
                            ...item,
                            children: (item.children || []).filter(c =>
                                ["Enquiry", "Bookings", "Orders", "Orders & Bookings", "Subscribers", "Subscriber", "Favorites", "Pipeline", "Leads"].includes(c.title)
                            )
                        }];
                    }

                    if (item.url === "/admin/classroom/attendance") return [];
                    if (item.url === "/admin/institution/calendar") return [];
                    if (item.url === "/admin/my-program") return [];
                    if (item.url === "/admin/students") return [];
                    if (item.url === "/admin/institutions") return [];
                    if (item.url === "/admin/vendors") return [];
                    if (item.url === "/admin/medical-staff") return [];
                    if (item.url === "/admin/profiles" || item.url.startsWith("/admin/profiles")) return [item];
                    if (item.url === "/admin/business-type-access") return [item];
                    if (item.title === "SEO, Marketing & Analytics" || item.title === "SEO & Marketing" || item.url === "/platformadmin/seo-locations" || item.url === "/admin/seo-locations") {
                        return [{
                            ...item,
                            children: (item.children || []).filter((child) =>
                                ![
                                    "/admin/marketing/social-media",
                                    "/admin/marketing/form-builder",
                                    "/admin/marketing/email-templates",
                                    "/admin/marketing/offers",
                                    "/admin/content/blog",
                                ].includes(child.url)
                            ),
                        }];
                    }
                    if (item.url === "/platformadmin/content/blog" || item.url === "/admin/content/blog") return [item];
                    if (item.url === "/platformadmin/verification") return [item];
                    if (item.url.startsWith("/admin/categories") || item.url === "/admin/content/categories") return [item];
                    if (item.url === "/admin/catalog/products") return [item];
                } else {
                    if (item.url === "/admin/profiles" || item.url.startsWith("/admin/profiles")) {
                        if (!isInstitutionAdmin) return [];
                        return [item];
                    }
                    if (item.url === "/admin/business-type-access") return [];
                    if (item.url === "/admin/access-control?section=roles" && item.children) {
                        return [{
                            ...item,
                            children: item.children.filter((c) => c.url !== "/admin/business-type-access"),
                        }];
                    }
                    if (item.title === "SEO, Marketing & Analytics" || item.title === "SEO & Marketing" || item.url === "/platformadmin/seo-locations" || item.url === "/admin/seo-locations") {
                        if (isStudent || isParent) return [];
                        return [item];
                    }
                    if (item.url === "/platformadmin/content/blog") {
                        return hasRoleModuleAccess(["articles_blog"]) ? [item] : [];
                    }
                    if (item.url === "/platformadmin/verification") return [];
                    if (item.url.startsWith("/admin/categories") || item.url === "/admin/content/categories") return [];
                    if (item.url === "/admin/catalog/products") return [];
                }
                if (item.url === "/admin/medical-staff") {
                    if (isStudent || isParent) return [];
                    return [item];
                }
                if (item.url === "/admin/my-profile") {
                    if (isStudent || isParent) return [];
                    return [item];
                }
                if (item.url === "/admin/users") {
                    if (isInstitutionAdmin) return [];
                    return [item];
                }
                if (!isStudent && item.url === "/admin/my-program") {
                    return hasRoleModuleAccess(["my_program"]) ? [item] : [];
                }
                if (item.url === "/admin/students") {
                    if ((isTeacher || isInstitutionAdmin) && !hasRoleModulePrefixAccess(["students"])) {
                        return [];
                    }
                    return [item];
                }
                if (item.title === "Master Database" || item.url === "/admin/master-data") {
                    if (!isPlatformAdmin) {
                        return [];
                    }
                    return [item];
                }
                if (item.title === "Library & Books") {
                    // For Platform Admin, Library & Books lives inside Master Database
                    if (isPlatformAdmin) {
                        return [];
                    }
                    return [item];
                }
                if (item.url === "/platformadmin/education-master") {
                    if (!isPlatformAdmin) {
                        return [];
                    }
                    return [item];
                }
                if (item.url === "/admin/staff") {
                    if (isStudent || isParent) {
                        return [];
                    }
                    if (!isPlatformAdmin && !isInstitutionAdmin) {
                        const hasStaffManagementAccess =
                            hasPermission(user, "managestaff.allstaff.view") ||
                            hasPermission(user, "managestaff.view") ||
                            hasPermission(user, "staff.view") ||
                            hasPermission(user, "managestaff.manage") ||
                            Boolean(user?.permissions?.some((p: string) => p.startsWith("managestaff."))) ||
                            hasRoleModuleAccess(["manage_staff", "managestaff_allstaff", "managestaff_onboarding", "managestaff_leave_approvals", "managestaff_payroll", "managestaff_jobs"]);
                        if (!hasStaffManagementAccess) {
                            return [{
                                ...item,
                                title: "Manage Staff",
                                children: [
                                    { title: "My Data", url: "/admin/staff/my-data", icon: Sparkles },
                                    { title: "My Attendance", url: "/admin/institution/my-attendance", icon: ClipboardCheck },
                                    { title: "My Tasks", url: "/admin/operations/work?scope=me", icon: ClipboardList },
                                    { title: "Staff Performance", url: "/admin/staff/performance", icon: TrendingUp },
                                    { title: "Leaderboard", url: "/admin/performance/leaderboard", icon: Trophy },
                                    { title: "My Salary", url: "/admin/institution/my-salary", icon: IndianRupee },
                                    { title: "Noticeboard", url: "/admin/noticeboard", icon: Bell },
                                    { title: "Queries & Complaints", url: "/admin/complaints", icon: MessageSquareWarning },
                                    { title: "Support", url: "/admin/support", icon: LifeBuoy },
                                ],
                            }];
                        }
                    }
                    return [item];
                }
                if (item.url === "/admin/marketing/packages") {
                    const hasMarketingAccess = isPlatformAdmin ||
                        hasRoleModulePrefixAccess(["marketing"]) ||
                        (Object.keys(moduleAccessLevels).length === 0 && (
                            isInstitutionAdmin ||
                            hasPermission(user, "marketing.packages.view") ||
                            hasPermission(user, "marketing.ads.view") ||
                            hasPermission(user, "marketing.view") ||
                            Boolean(user?.permissions?.some((p: string) => p.startsWith("marketing.")))
                        ));
                    if (!hasMarketingAccess) return [];
                    if (!isPlatformAdmin && item.children) {
                        return [{
                            ...item,
                            children: item.children.filter((child) => {
                                if (child.moduleKey && moduleAccessLevels[child.moduleKey]) {
                                    return moduleAccessLevels[child.moduleKey] !== "none";
                                }
                                return canPage(child.permissionPath ?? child.url);
                            }),
                        }];
                    }
                    return [item];
                }
                if ((item.url === "/admin/sales/pipeline" || item.url === "/admin/sales/leads" || item.title === "Sales") && item.children) {
                    const hasSalesAccess = isPlatformAdmin || isInstitutionAdmin ||
                        hasPermission(user, "sales.leads.view") ||
                        hasPermission(user, "sales.pipeline.view") ||
                        hasPermission(user, "sales.orders.view") ||
                        hasPermission(user, "sales.view") ||
                        hasPermission(user, "leads.view") ||
                        Boolean(user?.permissions?.some((p: string) => p.startsWith("sales.") || p.startsWith("leads."))) ||
                        hasRoleModuleAccess(["sales", "sales_pipeline", "sales_leads", "sales_clients", "sales_enquiries", "sales_bookings", "sales_orders"]);
                    if (!hasSalesAccess) return [];
                    return [{
                        ...item,
                        children: item.children.filter((child) => canPage(child.permissionPath ?? child.url)),
                    }];
                }
                if ((item.url === "/admin/content" || item.url === "/admin/content/notes" || item.title === "Academics") && item.children) {
                    if (!isPlatformAdmin && hasRoleModulePrefixAccess(["academics"])) {
                        return [item];
                    }
                    if (isPlatformAdmin || isStudent || isParent || isTeacher || isInstitutionAdmin) return [];
                    return [item];
                }
                if (item.url === "/admin/vendors" && item.children) {
                    const hasVendorAccess = isPlatformAdmin || isInstitutionAdmin || isHeadOfOperations ||
                        hasPermission(user, "admin.vendors.view") ||
                        hasPermission(user, "inventory.view") ||
                        Boolean(user?.permissions?.some((p: string) => p.startsWith("vendors.") || p.startsWith("inventory."))) ||
                        hasRoleModuleAccess(["admin_general"]);
                    if (!hasVendorAccess) {
                        return [];
                    }
                    if (isPlatformAdmin || isHeadOfOperations) {
                        return [{
                            ...item,
                            title: "Administration",
                            children: item.children.map((child) => {
                                if (child.url === "/admin/master-data/institute-calendar") {
                                    return { ...child, title: "Company Calendar" };
                                }
                                return child;
                            }),
                        }];
                    }
                    return [{
                        ...item,
                        children: item.children.filter((child) => canPage(child.permissionPath ?? child.url)),
                    }];
                }
                if (item.url === "/admin/sales/leads") {
                    const hasSalesAccess = isPlatformAdmin || isInstitutionAdmin ||
                        hasPermission(user, "sales.leads.view") ||
                        hasPermission(user, "sales.view") ||
                        hasPermission(user, "leads.view") ||
                        Boolean(user?.permissions?.some((p: string) => p.startsWith("sales.") || p.startsWith("leads."))) ||
                        hasRoleModuleAccess(["sales", "sales_pipeline", "sales_leads", "sales_clients", "sales_enquiries", "sales_bookings", "sales_orders"]);
                    return hasSalesAccess ? [item] : [];
                }
                if ((item.url === "/admin/finance/income" || item.url === "/admin/finance/transactions") && item.children) {
                    if (isTeacher) {
                        return [{
                            ...item,
                            children: [
                                { title: "Transactions", url: "/admin/finance/transactions", icon: ArrowLeftRight },
                                { title: "Purchase & Sell Requests", url: "/admin/finance/requests", icon: ArrowLeftRight },
                                { title: "Allowance", url: "/admin/finance/allowance", icon: BadgeDollarSign },
                            ],
                        }];
                    }
                    if (isInstitutionAdmin) {
                        const children = item.children.filter((child) => child.title !== "Fee Management" && child.title !== "Income" && child.title !== "Expense");
                        children.push({
                            title: "Fee Management",
                            url: "/admin/finance/fee-management",
                            permissionPath: "/admin/students/fee-management",
                            icon: CreditCard,
                        });
                        return [{
                            ...item,
                            children,
                        }];
                    }
                    return [item];
                }
                if ((isRoleInstitutionUser || isInstitutionAdmin || isPlatformAdmin) && item.url === "/admin/institutions") {
                    if (!isPlatformAdmin && hasRoleModulePrefixAccess(["institutions"])) {
                        return [item];
                    }
                    return [];
                }
                if ((isPlatformAdmin || isInstitutionAdmin) && item.url === "/admin/institution/calendar") {
                    if (!isPlatformAdmin && hasRoleModulePrefixAccess(["my_institution"])) {
                        return [item];
                    }
                    return [];
                }
                if ((isPlatformAdmin || isInstitutionAdmin) && item.url === "/admin/classroom/attendance") {
                    if (!isPlatformAdmin && hasRoleModulePrefixAccess(["classroom"])) {
                        return [item];
                    }
                    return [];
                }
                if (item.url === "/admin/classroom/attendance") {
                    if (isTeacher) {
                        return [{
                            title: "My Classroom",
                            url: "/admin/students",
                            icon: School,
                            children: [
                                { title: "All Students", url: "/admin/students", icon: UsersRound },
                                { title: "Attendance", url: "/admin/students/attendance", icon: ClipboardCheck },
                                { title: "Assignments", url: "/admin/content/assignments", icon: ClipboardList },
                                { title: "Practice Exams", url: "/admin/content/practice-exams", icon: BookCheck },
                                { title: "Exams", url: "/admin/content/exams", icon: FileText },
                                { title: "Lecture Notes", url: "/admin/content/notes", icon: StickyNote },
                                { title: "My Timetable", url: "/admin/classroom/my-timetable", icon: CalendarDays },
                                { title: "Growth Chart", url: "/admin/content/growth-chart", icon: TrendingUp },
                            ],
                        }];
                    }

                    const baseChildren = (item.children || [])
                        .map((child) => ({
                            ...child,
                            title: isParent
                                ? child.title === "My Timetable"
                                    ? "Timetable"
                                    : child.title === "My Fee"
                                        ? "Child Fee"
                                        : child.title
                                : child.title,
                        }));

                    return [{
                        ...item,
                        title: isParent ? "Child Classroom" : "My Classroom",
                        children: baseChildren,
                    }];
                }
                if (isStudent && item.url === "/admin/students" && item.children) {
                    return [{
                        ...item,
                        children: item.children.filter((child) => child.url !== "/admin/students/notes"),
                    }];
                }
                if (item.url === "/admin/institution/calendar") {
                    if (isPlatformAdmin || isInstitutionAdmin || isTeacher || !isParent) {
                        return [];
                    }
                    const baseChildren = (item.children || [])
                        .map((child) => ({ ...child }));

                    return [{
                        ...item,
                        title: isParent ? "Institution" : "My Institution",
                        children: baseChildren,
                    }];
                }
                if (item.url === "/admin/institutions" && item.children) {
                    if (isInstitutionAdmin) return [];
                    return [{
                        ...item,
                        children: item.children.filter((child) => {
                            if (!isInstitutionAdmin && child.url === "/admin/complaints") return false;
                            if ((isStudent || isParent) && child.url === "/admin/noticeboard") return false;
                            return true;
                        }),
                    }];
                }
                if (item.url === "/admin/settings" && item.children) {
                    const hasSettingsAccess = isPlatformAdmin || isInstitutionAdmin ||
                        hasPermission(user, "settings.general.view") ||
                        hasPermission(user, "institution.general_settings.view") ||
                        Boolean(user?.permissions?.some((p: string) => p.startsWith("settings."))) ||
                        hasRoleModuleAccess(["settings", "settings_general", "settings_notifications", "settings_ai", "settings_help_center", "settings_subscription"]);
                    if (!hasSettingsAccess) {
                        return [];
                    }
                    const isPlatformAdminPanel = isPlatformAdmin && Boolean(pathname?.startsWith("/platformadmin"));
                    return [{
                        ...item,
                        children: item.children.filter((child) => {
                            if (child.url === "/workspace/subscription" || child.url === "/admin/settings/packages") {
                                // "we need packages option in setting tab which only business owner can see and those pckages will be created by platform admin only"
                                const isBusinessOwner = isPlatformAdmin || isInstitutionAdmin ||
                                    Boolean(user?.role_codes?.includes("business_owner")) ||
                                    Boolean(user?.role_codes?.includes("institution_admin"));
                                return isBusinessOwner;
                            }
                            if (child.url === "/admin/settings/payments") {
                                return isPlatformAdminPanel;
                            }
                            if (child.url === "/admin/settings/subscription") {
                                return isPlatformAdminPanel;
                            }
                            return canPage(child.permissionPath ?? child.url);
                        }),
                    }];
                }
                return [item];
            });
        },
        [canPage, hasRoleModuleAccess, isClient, isCustomer, isPortalNoBusiness, isInstitutionAdmin, isParent, isPlatformAdmin, isRoleInstitutionUser, isStudent, isTeacher, pathname, disabledBusinessTypeRoutes, moduleAccessLevels]
    );
    const businessTypeFilteredNavItems = useMemo(() => {
        const isPlatformAdminPanel = isPlatformAdmin && Boolean(pathname?.startsWith("/platformadmin"));
        if (isPlatformAdminPanel || (disabledBusinessTypeRoutes.length === 0 && disabledBusinessTypeKeys.length === 0)) {
            return roleAwareNavItems;
        }

        if (isCustomer || isPortalNoBusiness) {
            return roleAwareNavItems;
        }
        const disabledKeySet = new Set(disabledBusinessTypeKeys);
        const parentKeyByTitle: Record<string, string> = {
            Dashboard: "dashboard",
            Operations: "operations",
            "My Profile": "my_profile",
            "Users & Accounts": "users_accounts",
            Listings: "listings",
            "SEO & Marketing": "seo_marketing",
            "Articles & Blog": "articles_blog",
            Categories: "categories",
            "Master Catalogs": "master_catalogs",
            "Master Database": "master_catalogs",
            "Master Data": "master_catalogs",
            "Roles & Permissions": "roles_permissions",
            "Manage Students": "students",
            "Manage Staff": "manage_staff",
            Academics: "academics",
            "My Classroom": "classroom",
            "Child Classroom": "classroom",
            "My Program": "my_program",
            "My Institution": "my_institution",
            Institution: "my_institution",
            Finance: "finance",
            Sales: "sales",
            Institutions: "institutions",
            "Library & Books": "library_books",
            Admin: "admin_general",
            "Details Information": "company_legal",
            "Company & Legal": "company_legal",
            "Medical Staff": "medical_staff",
            Settings: "settings",
            "Orders & Bookings": "orders_bookings",
            Transactions: "transactions",
            Affiliate: "affiliate",
            Notifications: "notifications",
            Approvals: "approvals",
        };

        const isRouteDisabled = (targetUrl: string | undefined): boolean => {
            if (!targetUrl || targetUrl === "#") return false;
            return disabledBusinessTypeRoutes.some((dr) =>
                matchesDisabledBusinessRoute(targetUrl, dr)
            );
        };

        return roleAwareNavItems
            .map((item) => {
                const directKey = item.moduleKey;
                if (directKey && (disabledKeySet.has(directKey) || moduleAccessLevels[directKey] === "none")) {
                    return null;
                }
                const mappedParentKey = parentKeyByTitle[item.title];
                if (mappedParentKey && (disabledKeySet.has(mappedParentKey) || moduleAccessLevels[mappedParentKey] === "none")) {
                    return null;
                }

                // Explicit legacy route checks for top-level modules
                if (item.title === "Operations" && (isRouteDisabled("/admin/operations") || disabledBusinessTypeRoutes.includes("/admin/operations"))) {
                    return null;
                }
                if (item.title === "Academics" && (isRouteDisabled("/admin/institutions/academic-years") || isRouteDisabled("/admin/content"))) {
                    return null;
                }
                if (item.title === "My Classroom" && (isRouteDisabled("/admin/classroom") || disabledBusinessTypeRoutes.includes("/admin/classroom"))) {
                    return null;
                }
                if (item.title === "Manage Students" && (isRouteDisabled("/admin/students") || disabledBusinessTypeRoutes.includes("/admin/students"))) {
                    return null;
                }

                // If this is a parent item with children
                if (item.children && item.children.length > 0) {
                    const slugTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                    const underTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "_");
                    const isParentExplicitlyDisabled = disabledBusinessTypeRoutes.some((dr) => {
                        if (dr.includes("?")) return false;
                        const cleanDr = dr.split("#")[0];
                        return (
                            cleanDr !== "/admin/settings" &&
                            cleanDr !== "/admin/my-profile" &&
                            (cleanDr === `/admin/${slugTitle}` ||
                             cleanDr === `/admin/${underTitle}`)
                        );
                    });

                    if (isParentExplicitlyDisabled) {
                        return null;
                    }

                    // Filter child items recursively (supporting nested children like Settings -> Help Center -> Categories)
                    const filterChildItem = (child: SidebarItem): SidebarItem | null => {
                        if (child.moduleKey) {
                            const keyLevel = moduleAccessLevels[child.moduleKey];
                            if (disabledKeySet.has(child.moduleKey) || keyLevel === "none") {
                                return null;
                            }
                            if (keyLevel === "view" || keyLevel === "edit") {
                                return child;
                            }
                        }
                        if (child.children && child.children.length > 0) {
                            const nested = child.children.map(filterChildItem).filter((c): c is SidebarItem => c !== null);
                            if (nested.length === 0) return null;
                            return {
                                ...child,
                                url: isRouteDisabled(child.url) ? nested[0].url : child.url,
                                children: nested,
                            };
                        }
                        if (item.url === "/admin/profiles" && child.url.includes("tab=")) {
                            const tabName = child.url.split("tab=")[1]?.split("&")[0];
                            if (
                                disabledKeySet.has("listings") ||
                                moduleAccessLevels["listings"] === "none" ||
                                (child.moduleKey && (disabledKeySet.has(child.moduleKey) || moduleAccessLevels[child.moduleKey] === "none"))
                            ) {
                                return null;
                            }
                            if (tabName && addedListingTypes.includes(tabName)) return child;
                            const tabRouteMap: Record<string, string> = {
                                vehicle: "/admin/marketing/vehicles",
                                dish: "/admin/marketing/dishes",
                                room: "/admin/marketing/rooms",
                                event: "/admin/marketing/events",
                                property: "/admin/marketing/properties",
                                places: "/admin/marketing/places",
                                course: "/admin/marketing/courses",
                                products: "/admin/marketing/products",
                                services: "/admin/marketing/services",
                                job: "/admin/staff/jobs",
                            };
                            const mappedRoute = tabName ? tabRouteMap[tabName] : undefined;
                            if (mappedRoute && isRouteDisabled(mappedRoute)) return null;
                        }
                        if (isRouteDisabled(child.url)) return null;
                        return child;
                    };

                    const remainingChildren = item.children
                        .map(filterChildItem)
                        .filter((c): c is SidebarItem => c !== null);

                    // If all children are disabled, hide the parent item completely
                    if (remainingChildren.length === 0) {
                        return null;
                    }

                    // If the parent landing URL was pointing to a disabled child, update to first enabled child
                    let nextLandingUrl = item.url;
                    if (isRouteDisabled(nextLandingUrl)) {
                        nextLandingUrl = remainingChildren[0].url;
                    }

                    return {
                        ...item,
                        url: nextLandingUrl,
                        children: remainingChildren,
                    };
                }

                // Leaf item with no children
                if (isRouteDisabled(item.url)) {
                    return null;
                }

                return item;
            })
            .filter((item): item is SidebarItem => item !== null);
    }, [isPlatformAdmin, isCustomer, isClient, pathname, activeInstitutionId, disabledBusinessTypeRoutes, disabledBusinessTypeKeys, moduleAccessLevels, addedListingTypes, roleAwareNavItems]);

    const visibleNavItems = filterNavItems(
        businessTypeFilteredNavItems,
        canPage
    );
    const activeSidebarLeaf = getActiveSidebarLeaf(
        visibleNavItems,
        canonicalPathname,
        searchParams.get("section"),
        searchParams.get("tab"),
        searchParams.get("type")
    );

    const getRouteUpdateCount = useCallback(
        (rawUrl?: string | null): number => {
            if (!rawUrl) return 0;
            const clean = rawUrl.split("?")[0].split("#")[0];
            const canonical = toCanonicalAdminPath(clean);
            return activityCountsByRoute[clean] || activityCountsByRoute[canonical] || 0;
        },
        [activityCountsByRoute]
    );

    const getRouteTotalCount = useCallback(
        (rawUrl?: string | null): number | null => {
            const keys = resolveLookupKeysForUrl(rawUrl);
            for (const key of keys) {
                if (typeof totalCountsByRoute[key] === "number") {
                    return totalCountsByRoute[key];
                }
            }
            return null;
        },
        [resolveLookupKeysForUrl, totalCountsByRoute]
    );

    const getRouteChangeDelta = useCallback(
        (rawUrl?: string | null): number => {
            const keys = resolveLookupKeysForUrl(rawUrl);
            for (const key of keys) {
                if (typeof totalCountsByRoute[key] === "number" && typeof baselineTotalsByRoute[key] === "number") {
                    const diff = totalCountsByRoute[key] - baselineTotalsByRoute[key];
                    if (diff !== 0) return diff;
                }
            }
            return 0;
        },
        [resolveLookupKeysForUrl, totalCountsByRoute, baselineTotalsByRoute]
    );

    const getParentUpdateCount = useCallback(
        (item: SidebarItem): number => {
            if (item.children?.length) {
                return item.children.reduce(
                    (sum, child) => sum + getParentUpdateCount(child),
                    0
                );
            }
            return getRouteUpdateCount(item.permissionPath ?? item.url);
        },
        [getRouteUpdateCount]
    );

    const getParentTotalAndDelta = useCallback(
        (item: SidebarItem): { total: number | null; delta: number } => {
            if (item.children?.length) {
                let hasAny = false;
                let totalSum = 0;
                let deltaSum = 0;
                for (const child of item.children) {
                    // Avoid double counting aggregate overview link inside Dishes
                    if (child.url === "/platformadmin/master-data/restaurants" && item.children.length > 3) {
                        continue;
                    }
                    const res = getParentTotalAndDelta(child);
                    if (res.total !== null) {
                        hasAny = true;
                        totalSum += res.total;
                    }
                    deltaSum += res.delta;
                }
                return { total: hasAny ? totalSum : null, delta: deltaSum };
            }
            const urlKey = item.url || item.permissionPath;
            return {
                total: getRouteTotalCount(urlKey),
                delta: getRouteChangeDelta(urlKey),
            };
        },
        [getRouteTotalCount, getRouteChangeDelta]
    );

    const formatCompactNumber = (n: number): string => {
        if (n >= 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
        return String(n);
    };

    const renderCountBadges = (opts: {
        total?: number | null;
        changeDelta?: number;
        updateCount?: number;
        staticBadge?: string;
        isParent?: boolean;
    }) => {
        const total = opts.total ?? null;
        const changeDelta = opts.changeDelta ?? 0;
        const updateCount = opts.updateCount ?? 0;
        const effectiveDelta = changeDelta !== 0 ? changeDelta : updateCount > 0 ? updateCount : 0;

        if (!opts.staticBadge && total === null && effectiveDelta === 0) {
            return null;
        }

        const deltaColor =
            effectiveDelta < 0
                ? "bg-amber-600 text-white"
                : updateCount > 0 && changeDelta === 0
                  ? "bg-rose-600 text-white"
                  : "bg-emerald-600 text-white";

        return (
            <span className={`inline-flex items-center gap-1 shrink-0 ${opts.isParent ? "mr-1" : "ml-auto"}`}>
                {opts.staticBadge && (
                    <span className="rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 border border-rose-800/40">
                        {opts.staticBadge}
                    </span>
                )}
                {total !== null && (
                    <span
                        className="inline-flex min-w-5 h-4.5 items-center justify-center rounded-full bg-muted px-1.5 text-[10px] font-bold leading-none text-foreground/80 tabular-nums"
                        title={`Total: ${total}`}
                    >
                        {formatCompactNumber(total)}
                    </span>
                )}
                {effectiveDelta !== 0 && (
                    <span
                        className={`inline-flex min-w-5 h-4.5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none tabular-nums ${deltaColor}`}
                        title={
                            effectiveDelta > 0
                                ? `+${effectiveDelta} new / added`
                                : `${effectiveDelta} removed`
                        }
                    >
                        {effectiveDelta > 0
                            ? `+${effectiveDelta > 99 ? "99+" : effectiveDelta}`
                            : String(effectiveDelta)}
                    </span>
                )}
            </span>
        );
    };

    const displayName = user?.full_name ?? "Admin";
    const displayEmail = user?.primary_role ?? "";
    const initials = displayName
        .split(" ")
        .map((part) => part[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    const formatStaffRole = (code: string | null | undefined): string => {
        if (!code) return "Staff";
        return code
            .split("_")
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(" ");
    };

    const isCustomerPortal = Boolean(
        pathname?.startsWith("/customer") ||
        (Array.isArray(user?.role_codes)
            ? user.role_codes.some((r) => ["customer", "consumer"].includes(String(r).toLowerCase())) && !user.role_codes.some(r => ["platform_admin", "super_admin", "admin", "institution_admin", "staff"].includes(r))
            : ["customer", "consumer"].includes(String((user as any)?.role ?? (user as any)?.primary_role ?? "").toLowerCase()))
    );

    const resolvedInstLogo =
        (staffInstitution?.logoUrl && staffInstitution.logoUrl.trim()) ||
        fetchedInstitutions.find((f) => f.id === (staffInstitution?.id ?? activeInstitution?.id) && f.logoUrl?.trim())?.logoUrl ||
        fetchedInstitutions.find((f) => Boolean(f.logoUrl && f.logoUrl.trim()))?.logoUrl ||
        (activeInstitution?.logoUrl && activeInstitution.logoUrl.trim()) ||
        ((user?.memberships?.[0] as any)?.institution_logo_url && String((user?.memberships?.[0] as any).institution_logo_url).trim()) ||
        null;

    const hasOwnedBusinessOrProf = Boolean(hasBusinessOrProfessional || isInstitutionAdmin);
    const isStaffAssociated = Boolean(isStaff || isTeacher || isHeadOfOperations);
    const showPlatformPandaLogoForUser = Boolean(
        !isPlatformAdmin &&
        !hasOwnedBusinessOrProf &&
        !isStaffAssociated &&
        !isParent &&
        !isStudent &&
        (isCustomerPortal || isCustomer || isPortalNoBusiness)
    );

    const activeWorkspaceLogo = isPlatformAdmin
        ? "/images/143panda-logo.png"
        : isParent
            ? null
            : isStudent
                ? (activeStudentEnrollment as any)?.institutionLogo ?? (activeStudentEnrollment as any)?.institution_logo_url ?? (studentInstitution as any)?.institution_logo ?? (studentInstitution as any)?.institution_logo_url ?? resolvedInstLogo ?? null
                : showPlatformPandaLogoForUser
                    ? "/images/143panda-logo.png"
                    : resolvedInstLogo ?? null;

    const activeWorkspaceName = isPlatformAdmin
        ? "143Panda Platform"
        : showPlatformPandaLogoForUser
            ? "143Panda"
            : isClient
                ? staffInstitution?.name ?? activeInstitution?.name ?? fetchedInstitutions[0]?.name ?? user?.memberships?.[0]?.institution_name ?? "Client Portal"
                : isParent
                    ? activeChild?.name ?? "143Panda"
                    : isStudent
                        ? activeStudentEnrollment?.institutionName ?? studentInstitution?.institution_name ?? "143Panda"
                        : staffInstitution?.name ?? activeInstitution?.name ?? fetchedInstitutions[0]?.name ?? (isInstitutionAdmin ? (user?.full_name ? `${user.full_name} (Personal)` : "Personal Profile") : "143Panda");

    const activeWorkspaceRole = isPlatformAdmin
        ? "Platform Admin"
        : isClient
            ? "Client"
            : isParent
                ? activeChild?.institutionName ?? "Parent"
                : isStudent
                    ? activeStudentEnrollment
                        ? `${activeStudentEnrollment.programName}${activeStudentEnrollment.sectionName ? ` • ${activeStudentEnrollment.sectionName}` : ""}`
                        : "Student"
                    : showPlatformPandaLogoForUser
                        ? "Customer"
                        : isInstitutionAdmin
                            ? (user?.has_business_profile ? "Business Owner" : user?.has_professional_profile ? "Professional Provider" : "Business & Professional Admin")
                            : staffInstitution?.roleName ?? activeInstitution?.roleName ?? user?.primary_role ?? (user?.role_codes?.[0] ? formatStaffRole(user.role_codes[0]) : "Staff");

    const activeWorkspaceInitial = isPlatformAdmin || showPlatformPandaLogoForUser ? "1" : (activeWorkspaceName[0] ?? "1").toUpperCase();
    const canSwitchInstitution = isInstitutionAdmin && !isPlatformAdmin;
    const canSwitchChild = isParent && parentChildren.length > 1;
    const canSwitchStudentEnrollment = isStudent && studentEnrollments.length > 1;

    useEffect(() => {
        if (!activeInstitutionStorageId) return;
        setStoredActiveInstitutionId(activeInstitutionStorageId);
    }, [activeInstitutionStorageId]);

    useEffect(() => {
        if (!isParent || !accessToken) return;

        let cancelled = false;
        type ChildLoadError = Error & { status?: number };
        async function loadChildren() {
            try {
                const res = await fetch("/api/admin/parent/children", {
                    headers: { Authorization: `Bearer ${accessToken}` },
                    cache: "no-store",
                });
                const json = await readJsonResponse<{ data?: ActiveChildSummary[]; error?: string }>(res);
                if (!res.ok) {
                    const error = new Error(json.error ?? "Failed to load children") as ChildLoadError;
                    error.status = res.status;
                    throw error;
                }
                if (!cancelled) {
                    const children = json.data ?? [];
                    setParentChildren(children);
                    setStoredParentChildren(children);
                }
            } catch (err) {
                if (!cancelled) {
                    const cachedChildren = getStoredParentChildren();
                    if (cachedChildren.length > 0) {
                        setParentChildren(cachedChildren);
                        return;
                    }
                    setParentChildren([]);
                    const status = err instanceof Error ? (err as ChildLoadError).status : undefined;
                    if (status !== 404) {
                        toast.error(err instanceof Error ? err.message : "Failed to load children");
                    }
                }
            }
        }

        void loadChildren();
        return () => {
            cancelled = true;
        };
    }, [accessToken, isParent]);

    useEffect(() => {
        if (!activeChildStorageId) return;
        setStoredActiveChildStudentId(activeChildStorageId);
    }, [activeChildStorageId]);

    useEffect(() => {
        if (!isStudent || !accessToken) return;
        let cancelled = false;
        void fetch("/api/admin/student/enrollments", {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
        })
            .then(async (response) => {
                const json = await readJsonResponse<{ data?: ActiveStudentEnrollment[]; error?: string }>(response);
                if (!response.ok) throw new Error(json.error ?? "Failed to load enrollments");
                if (cancelled) return;
                const enrollments = (json.data ?? []) as ActiveStudentEnrollment[];
                setStudentEnrollments(enrollments);
                const storedId = getStoredActiveStudentEnrollmentId();
                const defaultSource = enrollments.find((item) => item.institutionDefaultAcademicYearId) ?? null;
                const institutionDefaultAcademicYearId = defaultSource?.institutionDefaultAcademicYearId ?? null;
                const institutionDefault = institutionDefaultAcademicYearId
                    ? enrollments.find((item) => item.academicYearId === institutionDefaultAcademicYearId) ?? null
                    : null;
                const storedDefaultAcademicYearId = defaultSource
                    ? getStoredStudentDefaultAcademicYearId(defaultSource.institutionId)
                    : null;
                const stored = enrollments.find((item) => item.id === storedId) ?? null;
                const shouldUseInstitutionDefault =
                    !stored && Boolean(institutionDefault) && storedDefaultAcademicYearId !== institutionDefaultAcademicYearId;
                const selected = shouldUseInstitutionDefault
                    ? institutionDefault
                    : stored ?? institutionDefault ?? enrollments[0];
                if (selected) {
                    setActiveStudentEnrollmentId(selected.id);
                    if (selected.id !== storedId) {
                        setStoredActiveStudentEnrollmentId(selected.id);
                    }
                }
                if (defaultSource && institutionDefaultAcademicYearId) {
                    setStoredStudentDefaultAcademicYearId(defaultSource.institutionId, institutionDefaultAcademicYearId);
                }
            })
            .catch((error) => {
                if (!cancelled) toast.error(error instanceof Error ? error.message : "Failed to load enrollments");
            });
        return () => { cancelled = true; };
    }, [accessToken, isStudent]);

    function selectActiveInstitution(institutionId: number) {
        if (institutionId === activeInstitutionStorageId) return;
        const selected = institutionTeams.find((item) => item.id === institutionId);
        setActiveInstitutionId(institutionId);
        setStoredActiveInstitutionId(institutionId, selected ? { id: selected.id, name: selected.name, roleName: selected.roleName } : undefined);
        window.setTimeout(() => {
            window.location.reload();
        }, 50);
    }

    function selectActiveChild(studentId: number) {
        if (studentId === activeChildStorageId) return;
        setActiveChildStudentId(studentId);
        setStoredActiveChildStudentId(studentId);
        window.setTimeout(() => {
            window.location.reload();
        }, 50);
    }

    function selectStudentEnrollment(enrollmentId: number) {
        if (enrollmentId === activeStudentEnrollment?.id) return;
        const target = studentEnrollments.find((item) => item.id === enrollmentId);
        setActiveStudentEnrollmentId(enrollmentId);
        setStoredActiveStudentEnrollmentId(enrollmentId);
        if (target?.institutionId) {
            setActiveInstitutionId(target.institutionId);
            setStoredActiveInstitutionId(target.institutionId);
        }
        window.setTimeout(() => {
            window.location.reload();
        }, 50);
    }

    async function confirmLogout() {
        setIsLoggingOut(true);
        setLogoutOpen(false);
        try {
            await fetch("/api/auth/logout", { method: "POST" });
        } finally {
            clearAuth();
            clearBrowserSessionData();
            toast.success("You have been signed out.");
            window.location.href = "/";
        }
    }

    return (
        <>
            <Sidebar collapsible="icon">
                <SidebarHeader className="border-b border-sidebar-border/60 pb-2">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            {(canSwitchChild || canSwitchStudentEnrollment || (canSwitchInstitution && institutionTeams.length > 1)) ? (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <SidebarMenuButton
                                            size="lg"
                                            className="data-[state=open]:bg-destructive/15 data-[state=open]:text-destructive"
                                        >
                                            <Link
                                                href="/"
                                                title="Open Website Home"
                                                onClick={(e) => e.stopPropagation()}
                                                className="flex aspect-square size-8 items-center justify-center rounded-lg bg-destructive/10 text-xs font-bold text-destructive-foreground overflow-hidden border border-border/40 shrink-0"
                                            >
                                                {activeWorkspaceLogo ? (
                                                    <img
                                                        src={activeWorkspaceLogo}
                                                        alt={activeWorkspaceName}
                                                        className={`h-full w-full rounded-lg ${String(activeWorkspaceLogo).includes("143panda") ? "object-contain p-0.5 bg-white" : "object-cover"}`}
                                                    />
                                                ) : (
                                                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-destructive text-xs font-bold text-destructive-foreground">
                                                        {activeWorkspaceInitial}
                                                    </div>
                                                )}
                                            </Link>
                                            <div className="grid flex-1 text-left text-sm leading-tight">
                                                <span className="truncate font-semibold">{activeWorkspaceName}</span>
                                                <span className="truncate text-xs text-muted-foreground">{activeWorkspaceRole}</span>
                                            </div>
                                            <ChevronsUpDown className="ml-auto size-4" />
                                        </SidebarMenuButton>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[calc(var(--sidebar-width)-1rem)] rounded-lg"
                                        align="start"
                                        side="bottom"
                                        sideOffset={4}
                                    >
                                        <DropdownMenuItem asChild className="gap-2 p-2 font-semibold text-primary cursor-pointer">
                                            <Link href="/">
                                                <Globe className="size-4" />
                                                <span>Open Website Home</span>
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuLabel className="text-xs text-muted-foreground">
                                            {canSwitchChild ? "Children" : canSwitchStudentEnrollment ? "Enrolled Institutions & Programs" : "Businesses & Workspaces"}
                                        </DropdownMenuLabel>
                                        {canSwitchChild
                                            ? parentChildren.map((child) => (
                                                <DropdownMenuCheckboxItem
                                                    key={child.studentId}
                                                    checked={child.studentId === activeChildStorageId}
                                                    onCheckedChange={() => selectActiveChild(child.studentId)}
                                                    onSelect={(event) => event.preventDefault()}
                                                    className="min-w-0 gap-2 p-2"
                                                >
                                                    <div className="flex w-full min-w-0 flex-col pl-1">
                                                        <span className="truncate text-sm font-medium">
                                                            {child.name}
                                                        </span>
                                                        <span className="truncate text-xs text-muted-foreground">
                                                            {child.institutionName ?? child.relationship ?? "Student"}
                                                        </span>
                                                    </div>
                                                </DropdownMenuCheckboxItem>
                                            ))
                                            : canSwitchStudentEnrollment
                                                ? studentEnrollments.map((enrollment) => (
                                                    <DropdownMenuCheckboxItem
                                                        key={enrollment.id}
                                                        checked={enrollment.id === activeStudentEnrollment?.id}
                                                        onCheckedChange={() => selectStudentEnrollment(enrollment.id)}
                                                        onSelect={(event) => event.preventDefault()}
                                                        className="min-w-0 gap-2 p-2 cursor-pointer"
                                                    >
                                                        <div className="flex w-full min-w-0 flex-col pl-1">
                                                            <span className="truncate text-sm font-semibold">
                                                                {enrollment.institutionName}
                                                            </span>
                                                            <span className="truncate text-xs text-muted-foreground">
                                                                {enrollment.programName}{enrollment.sectionName ? ` · ${enrollment.sectionName}` : ""} ({enrollment.academicYearName})
                                                            </span>
                                                        </div>
                                                    </DropdownMenuCheckboxItem>
                                                ))
                                                : (
                                                    <>
                                                        {institutionTeams.length === 0 ? (
                                                            <div className="px-2 py-2 text-xs text-muted-foreground">
                                                                No business profile linked yet.
                                                            </div>
                                                        ) : (
                                                            institutionTeams.map((institution) => (
                                                                <DropdownMenuCheckboxItem
                                                                    key={institution.id}
                                                                    checked={institution.id === activeInstitutionStorageId}
                                                                    onCheckedChange={() => selectActiveInstitution(institution.id)}
                                                                    onSelect={(event) => event.preventDefault()}
                                                                    className="min-w-0 gap-2 p-2"
                                                                >
                                                                    <div className="flex w-full min-w-0 flex-col pl-1">
                                                                        <span className="truncate text-sm font-medium">
                                                                            {institution.name}
                                                                        </span>
                                                                        <span className="truncate text-xs text-muted-foreground">
                                                                            {institution.roleName ?? "Business Workspace"}
                                                                        </span>
                                                                    </div>
                                                                </DropdownMenuCheckboxItem>
                                                            ))
                                                        )}
                                                        {canAddBusinessProfile && (
                                                            <>
                                                                <DropdownMenuSeparator />
                                                                <DropdownMenuItem
                                                                    onClick={() => router.push("/workspace/company?tab=contact-branches&mode=create")}
                                                                    className="gap-2 p-2 text-primary font-medium cursor-pointer"
                                                                >
                                                                    <Plus className="size-4" />
                                                                    <span>List Business</span>
                                                                </DropdownMenuItem>
                                                            </>
                                                        )}
                                                    </>
                                                )}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            ) : (
                                <SidebarMenuButton
                                    size="lg"
                                    asChild
                                    className="cursor-pointer hover:bg-muted/60 transition-colors"
                                >
                                    <Link href="/" title="Open Home Page">
                                        <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-destructive/10 text-xs font-bold text-destructive-foreground overflow-hidden border border-border/40 shrink-0">
                                            {activeWorkspaceLogo ? (
                                                <img
                                                    src={activeWorkspaceLogo}
                                                    alt={activeWorkspaceName}
                                                    className={`h-full w-full rounded-lg ${String(activeWorkspaceLogo).includes("143panda") ? "object-contain p-0.5 bg-white" : "object-cover"}`}
                                                />
                                            ) : (
                                                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-destructive text-xs font-bold text-destructive-foreground">
                                                    {activeWorkspaceInitial}
                                                </div>
                                            )}
                                        </div>
                                        <div className="grid flex-1 text-left text-sm leading-tight">
                                            <span className="truncate font-semibold">{activeWorkspaceName}</span>
                                            <span className="truncate text-xs text-muted-foreground">{activeWorkspaceRole}</span>
                                        </div>
                                    </Link>
                                </SidebarMenuButton>
                            )}
                        </SidebarMenuItem>
                    </SidebarMenu>

                    {/* Store Front Button in Toggle Bar */}
                    <div className="pt-2">
                        <AdminStorefrontHeaderButton variant="sidebar" />
                    </div>

                    {/* Active Task on Mobile in Toggle Bar */}
                    <div className="block md:hidden pt-2">
                        <AdminActiveTaskWidget />
                    </div>
                </SidebarHeader>

                <SidebarContent>
                    {(isStudent ? [
                        {
                            label: "Platform",
                            items: [
                                { title: "Dashboard", url: "/student/dashboard", icon: LayoutDashboard },
                                ...(studentEnrollments.length > 0 ? [
                                    {
                                        title: "My Classroom",
                                        url: "/admin/classroom/attendance",
                                        icon: School,
                                        children: [
                                            { title: "Attendance", url: "/admin/classroom/attendance", icon: ClipboardCheck },
                                            { title: "Assignments", url: "/admin/classroom/assignments", icon: ClipboardList },
                                            { title: "Practice Exams", url: "/admin/classroom/practice-exams", icon: ClipboardCheck },
                                            { title: "Exams & Results", url: "/admin/classroom/exams", icon: FileText },
                                            { title: "My Timetable", url: "/admin/classroom/my-timetable", icon: CalendarDays },
                                            { title: "ID Card", url: "/admin/classroom/id-card", icon: IdCard },
                                            { title: "My Fee", url: "/admin/classroom/fees", icon: CreditCard },
                                            { title: "Calendar", url: "/admin/institution/calendar", icon: CalendarDays },
                                            { title: "Noticeboard", url: "/admin/noticeboard", icon: Megaphone },
                                            { title: "Queries & Complaints", url: "/admin/complaints", icon: MessageSquareWarning },
                                        ],
                                    },
                                ] : []),
                                { title: "My Enrollments", url: "/student/enrollments", icon: GraduationCap, badge: studentEnrollments.length > 0 ? "Enrolled" : undefined },
                                { title: "My Enquiries", url: "/student/enquiries", icon: HelpCircle },
                                { title: "My Guardians", url: "/student/guardians", icon: Users },
                            ],
                        },
                        {
                            label: "Academic & Learning",
                            items: [
                                { title: "Practice Tests", url: "/practice", icon: ClipboardCheck, badge: "Quizzes" },
                                { title: "Lecture Notes", url: "/notes", icon: StickyNote },
                                { title: "Explore Courses", url: "/courses", icon: BookOpen },
                            ],
                        },
                        {
                            label: "Campus & Services",
                            items: [
                                { title: "Hostels & Residence", url: "/hostels", icon: Building2 },
                                { title: "Digital Libraries", url: "/libraries", icon: LibraryBig },
                                { title: "Top Institutes", url: "/institutes", icon: Building2 },
                                { title: "Expert Faculty", url: "/teachers", icon: UserCheck },
                            ],
                        },
                    ] : [{ label: (isInstitutionAdmin || isStaff) ? "Workspace" : "Platform", items: visibleNavItems }]).map((group) => (
                        <SidebarGroup key={group.label}>
                            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                            <SidebarMenu>
                                {Boolean(accessToken && !isPlatformAdmin && !accessResolved && !isCustomer) ? (
                                    Array.from({ length: 6 }).map((_, idx) => (
                                        <SidebarMenuItem key={`loading-nav-${idx}`}>
                                            <div className="mx-2 my-1 h-8 animate-pulse rounded-md bg-muted/60" />
                                        </SidebarMenuItem>
                                    ))
                                ) : group.items.map((item) => {
                                    const parentUpdateCount = getParentUpdateCount(item);
                                    const { total: parentTotalCount, delta: parentChangeDelta } = getParentTotalAndDelta(item);
                                    return item.children ? (
                                        <Collapsible
                                            key={item.title}
                                            asChild
                                            defaultOpen={isPathActive(item, activeSidebarLeaf)}
                                            className="group/collapsible"
                                        >
                                            <SidebarMenuItem>
                                                <CollapsibleTrigger asChild>
                                                    <SidebarMenuButton
                                                        tooltip={item.title}
                                                        isActive={isPathActive(item, activeSidebarLeaf)}
                                                        className="data-[active=true]:bg-destructive/15 data-[active=true]:text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                    >
                                                        {item.icon && <item.icon className="size-4 text-current" />}
                                                        <span className="flex-1 truncate">{item.title}</span>
                                                        {renderCountBadges({
                                                            total: parentTotalCount,
                                                            changeDelta: parentChangeDelta,
                                                            updateCount: parentUpdateCount,
                                                            staticBadge: item.badge,
                                                            isParent: true,
                                                        })}
                                                        <ChevronRight className="ml-auto size-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                                                    </SidebarMenuButton>
                                                </CollapsibleTrigger>
                                                <CollapsibleContent>
                                                    <SidebarMenuSub>
                                                        {item.children.map((child) => {
                                                            const childUpdateCount = getRouteUpdateCount(child.permissionPath ?? child.url);
                                                            const { total: childTotalCount, delta: childChangeDelta } = getParentTotalAndDelta(child);
                                                            if (child.children && child.children.length > 0) {
                                                                return (
                                                                    <Collapsible
                                                                        key={child.title}
                                                                        asChild
                                                                        defaultOpen={isPathActive(child, activeSidebarLeaf)}
                                                                        className="group/subcollapsible"
                                                                    >
                                                                        <SidebarMenuSubItem>
                                                                            <CollapsibleTrigger asChild>
                                                                                <SidebarMenuSubButton
                                                                                    asChild
                                                                                    isActive={isPathActive(child, activeSidebarLeaf)}
                                                                                    className="cursor-pointer w-full data-[active=true]:bg-destructive/15 data-[active=true]:text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                                >
                                                                                    <button type="button" className="flex items-center w-full gap-2 text-left">
                                                                                        {child.icon && <child.icon className="size-3.5 text-current shrink-0" />}
                                                                                        <span className="flex-1 truncate">{child.title}</span>
                                                                                        {renderCountBadges({
                                                                                            total: childTotalCount,
                                                                                            changeDelta: childChangeDelta,
                                                                                            updateCount: childUpdateCount,
                                                                                            staticBadge: child.badge,
                                                                                            isParent: true,
                                                                                        })}
                                                                                        <ChevronRight className="ml-auto size-3.5 transition-transform duration-200 group-data-[state=open]/subcollapsible:rotate-90 shrink-0" />
                                                                                    </button>
                                                                                </SidebarMenuSubButton>
                                                                            </CollapsibleTrigger>
                                                                            <CollapsibleContent>
                                                                                <SidebarMenuSub className="ml-2 mr-0 pl-2 pr-0">
                                                                                    {child.children.map((grandChild) => {
                                                                                        const gcUpdateCount = getRouteUpdateCount(grandChild.permissionPath ?? grandChild.url);
                                                                                        const gcTotalCount = getRouteTotalCount(grandChild.url || grandChild.permissionPath);
                                                                                        const gcChangeDelta = getRouteChangeDelta(grandChild.url || grandChild.permissionPath);
                                                                                        return (
                                                                                            <SidebarMenuSubItem key={grandChild.title}>
                                                                                                <SidebarMenuSubButton
                                                                                                    asChild
                                                                                                    isActive={isPathActive(grandChild, activeSidebarLeaf)}
                                                                                                    className="data-[active=true]:bg-destructive/15 data-[active=true]:text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                                                >
                                                                                                    <Link href={roleHref(grandChild.url)} className="flex items-center w-full gap-2">
                                                                                                        {grandChild.icon && <grandChild.icon className="size-3.5 text-current shrink-0" />}
                                                                                                        <span className="flex-1 truncate">{grandChild.title}</span>
                                                                                                        {renderCountBadges({
                                                                                                            total: gcTotalCount,
                                                                                                            changeDelta: gcChangeDelta,
                                                                                                            updateCount: gcUpdateCount,
                                                                                                            staticBadge: grandChild.badge,
                                                                                                        })}
                                                                                                    </Link>
                                                                                                </SidebarMenuSubButton>
                                                                                            </SidebarMenuSubItem>
                                                                                        );
                                                                                    })}
                                                                                </SidebarMenuSub>
                                                                            </CollapsibleContent>
                                                                        </SidebarMenuSubItem>
                                                                    </Collapsible>
                                                                );
                                                            }
                                                            return (
                                                                <SidebarMenuSubItem key={child.title}>
                                                                    <SidebarMenuSubButton
                                                                        asChild
                                                                        isActive={isPathActive(child, activeSidebarLeaf)}
                                                                        className="data-[active=true]:bg-destructive/15 data-[active=true]:text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                    >
                                                                        <Link href={roleHref(child.url)} className="flex items-center w-full gap-2">
                                                                            {child.icon && <child.icon className="size-3.5 text-current shrink-0" />}
                                                                            <span className="flex-1 truncate">{child.title}</span>
                                                                            {renderCountBadges({
                                                                                total: childTotalCount,
                                                                                changeDelta: childChangeDelta,
                                                                                updateCount: childUpdateCount,
                                                                                staticBadge: child.badge,
                                                                            })}
                                                                        </Link>
                                                                    </SidebarMenuSubButton>
                                                                </SidebarMenuSubItem>
                                                            );
                                                        })}
                                                    </SidebarMenuSub>
                                                </CollapsibleContent>
                                            </SidebarMenuItem>
                                        </Collapsible>
                                    ) : (
                                        <SidebarMenuItem key={item.title}>
                                            <SidebarMenuButton
                                                asChild
                                                isActive={isPathActive(item, activeSidebarLeaf)}
                                                tooltip={item.title}
                                                className="data-[active=true]:bg-destructive/15 data-[active=true]:text-destructive hover:bg-destructive/10 hover:text-destructive"
                                            >
                                                <Link href={roleHref(item.url)} className="flex items-center w-full">
                                                    {item.icon && <item.icon className="size-4 text-current" />}
                                                    <span className="flex-1 ml-2 truncate">{item.title}</span>
                                                    {renderCountBadges({
                                                        total: parentTotalCount,
                                                        changeDelta: parentChangeDelta,
                                                        updateCount: parentUpdateCount,
                                                        staticBadge: item.badge,
                                                    })}
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroup>
                    ))}
                </SidebarContent>
            </Sidebar>

            {/* Multi-Role Account Switcher Dialog */}
            <CreateBusinessProfileDialog open={createBusinessOpen} onOpenChange={setCreateBusinessOpen} />

            <AccountSwitcherDialog
                open={switchAccountOpen}
                onOpenChange={setSwitchAccountOpen}
            />

            <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Sign out of Admin Panel?</AlertDialogTitle>
                        <AlertDialogDescription>
                            You will be redirected to the login page. Any unsaved changes will be lost.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmLogout}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            Sign Out
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {isLoggingOut && (
                <div className="fixed inset-0 z-100 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                    <div className="flex flex-col items-center gap-4">
                        <Loader2 className="h-10 w-10 animate-spin text-primary" />
                        <p className="text-lg font-medium text-foreground">Signing out...</p>
                    </div>
                </div>
            )}
        </>
    );
}
