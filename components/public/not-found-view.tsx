"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BedDouble,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  Car,
  GraduationCap,
  Home,
  Image as ImageIcon,
  Info,
  Landmark,
  LayoutGrid,
  MapPin,
  PhoneCall,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
  UtensilsCrossed,
} from "lucide-react";
import { useCategoryAvailability, type CategoryKey } from "@/hooks/use-category-availability";

const LISTING_TYPE_CARDS = [
  {
    label: "Businesses",
    href: "/businesses",
    icon: Building2,
    iconColor: "text-sky-400",
  },
  {
    label: "Products",
    href: "/products",
    icon: ShoppingBag,
    iconColor: "text-orange-400",
  },
  {
    label: "Services",
    href: "/services",
    icon: LayoutGrid,
    iconColor: "text-indigo-400",
  },
  {
    label: "Professionals",
    href: "/professionals",
    icon: UserCheck,
    iconColor: "text-violet-400",
  },
  {
    label: "Courses",
    href: "/courses",
    icon: GraduationCap,
    iconColor: "text-amber-400",
  },
  {
    label: "Jobs",
    href: "/jobs",
    icon: Briefcase,
    iconColor: "text-blue-400",
  },
  {
    label: "Property",
    href: "/properties",
    icon: Home,
    iconColor: "text-emerald-400",
  },
  {
    label: "Vehicle",
    href: "/vehicles",
    icon: Car,
    iconColor: "text-cyan-400",
  },
  {
    label: "Events",
    href: "/events",
    icon: CalendarDays,
    iconColor: "text-pink-400",
  },
  {
    label: "Dishes",
    href: "/dishes",
    icon: UtensilsCrossed,
    iconColor: "text-amber-500",
  },
  {
    label: "Rooms",
    href: "/rooms",
    icon: BedDouble,
    iconColor: "text-purple-400",
  },
  {
    label: "Finance",
    href: "/financial",
    icon: Landmark,
    iconColor: "text-teal-400",
  },
  {
    label: "Places",
    href: "/places",
    icon: MapPin,
    iconColor: "text-rose-400",
  },
] as const;

const BUSINESS_MENU_CARDS: ReadonlyArray<{
  key: "about" | CategoryKey;
  label: string;
  href: string;
  icon: typeof Info;
  iconColor: string;
}> = [
  {
    key: "about",
    label: "About Us",
    href: "/about",
    icon: Info,
    iconColor: "text-sky-400",
  },
  {
    key: "courses",
    label: "Courses",
    href: "/courses",
    icon: BookOpen,
    iconColor: "text-amber-400",
  },
  {
    key: "products",
    label: "Product",
    href: "/products",
    icon: ShoppingCart,
    iconColor: "text-orange-400",
  },
  {
    key: "teachers",
    label: "Staff",
    href: "/teachers",
    icon: UserCheck,
    iconColor: "text-violet-400",
  },
  {
    key: "gallery",
    label: "Gallery",
    href: "/gallery",
    icon: ImageIcon,
    iconColor: "text-emerald-400",
  },
  {
    key: "contact",
    label: "Contact Us",
    href: "/contact",
    icon: PhoneCall,
    iconColor: "text-rose-400",
  },
];

type NotFoundViewProps = {
  isBusinessMode?: boolean;
  businessId?: number | null;
  businessName?: string | null;
};

export function NotFoundView({
  isBusinessMode: isBusinessModeProp,
  businessId: businessIdProp,
  businessName: businessNameProp,
}: NotFoundViewProps = {}) {
  const router = useRouter();
  const { categories, isCategoryVisible, activeInstitutionName } = useCategoryAvailability();

  const isBusinessMode =
    isBusinessModeProp ??
    process.env.NEXT_PUBLIC_APP_MODE?.trim().toLowerCase() === "business";
  const resolvedBizName = businessNameProp || activeInstitutionName || null;
  const hasScopedBusiness = isBusinessMode || Boolean(businessIdProp || process.env.NEXT_PUBLIC_BUSINESS_ID);

  const visibleCards = hasScopedBusiness
    ? BUSINESS_MENU_CARDS.filter((item) => {
        if (item.key === "about") return true;
        if (!categories) return true;
        return isCategoryVisible(item.key);
      })
    : LISTING_TYPE_CARDS;

  const handleGoBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#061323] text-white flex flex-col items-center justify-center px-4 py-12 sm:py-16 select-none">
      {/* Radial ambient glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 28%, rgba(23, 62, 102, 0.55) 0%, rgba(7, 21, 38, 0.88) 48%, rgba(4, 13, 25, 1) 100%)",
        }}
      />

      {/* Subtle decorative sweeping arcs matching dark theme */}
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
        viewBox="0 0 1440 800"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M-120 140 Q 180 60, 290 290"
          stroke="#f97316"
          strokeWidth="1"
          strokeOpacity="0.45"
        />
        <path
          d="M1120 790 Q 1240 460, 1520 620"
          stroke="#f97316"
          strokeWidth="1"
          strokeOpacity="0.4"
        />
      </svg>

      <div className="relative z-10 w-full max-w-5xl mx-auto flex flex-col items-center text-center">
        {/* 4 0 4 Illustration with Magnifying Glass & Pin */}
        <div className="relative w-full max-w-[340px] sm:max-w-[390px] mb-4">
          <svg
            viewBox="0 0 400 185"
            className="w-full h-auto drop-shadow-[0_10px_30px_rgba(0,0,0,0.4)]"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="404 Not Found Illustration"
          >
            {/* Skyline silhouette behind 404 */}
            <g opacity="0.22" fill="#5e87b0">
              <rect x="65" y="100" width="12" height="50" rx="2" />
              <rect x="81" y="84" width="16" height="66" rx="2" />
              <rect x="101" y="108" width="11" height="42" rx="2" />
              <rect x="284" y="96" width="14" height="54" rx="2" />
              <rect x="302" y="80" width="16" height="70" rx="2" />
              <rect x="322" y="104" width="12" height="46" rx="2" />
            </g>

            {/* Rolling dark horizon hills */}
            <path
              d="M28 158 C 85 118, 145 126, 200 142 C 255 124, 320 116, 372 158 L 372 172 L 28 172 Z"
              fill="#12314f"
              opacity="0.72"
            />
            <path
              d="M52 162 Q 110 140 165 156 T 278 154 T 350 162"
              stroke="#6894bf"
              strokeWidth="1.5"
              strokeDasharray="5 6"
              opacity="0.35"
            />

            {/* Left "4" */}
            <text
              x="74"
              y="138"
              fill="#6286ab"
              fillOpacity="0.65"
              stroke="#9ec0e0"
              strokeOpacity="0.5"
              strokeWidth="1.5"
              fontFamily="system-ui, -apple-system, sans-serif"
              fontWeight="900"
              fontSize="118"
            >
              4
            </text>

            {/* Right "4" */}
            <text
              x="246"
              y="138"
              fill="#6286ab"
              fillOpacity="0.65"
              stroke="#9ec0e0"
              strokeOpacity="0.5"
              strokeWidth="1.5"
              fontFamily="system-ui, -apple-system, sans-serif"
              fontWeight="900"
              fontSize="118"
            >
              4
            </text>

            {/* Magnifying Glass Handle */}
            <rect
              x="227"
              y="112"
              width="52"
              height="16"
              rx="8"
              transform="rotate(42 227 112)"
              fill="#90b4d8"
              stroke="#dbeafe"
              strokeWidth="1.5"
            />

            {/* Center Magnifying Lens ("0") */}
            <circle
              cx="198"
              cy="86"
              r="46"
              fill="#0c223a"
              stroke="#e2e8f0"
              strokeWidth="7"
            />
            <circle
              cx="198"
              cy="86"
              r="36"
              fill="#112f4f"
              stroke="#60a5fa"
              strokeOpacity="0.35"
              strokeWidth="2"
            />

            {/* Orange Map Pin inside Lens */}
            <path
              d="M198 63 C187.5 63 179 71.5 179 82 C179 96.5 198 113 198 113 C198 113 217 96.5 217 82 C217 71.5 208.5 63 198 63 Z"
              fill="url(#pinGrad)"
            />
            <circle cx="198" cy="82" r="7" fill="#0c223a" />

            {/* Spark rays above top-right of lens */}
            <line x1="238" y1="30" x2="246" y2="18" stroke="#f97316" strokeWidth="3" strokeLinecap="round" />
            <line x1="252" y1="42" x2="265" y2="36" stroke="#f97316" strokeWidth="3" strokeLinecap="round" />
            <line x1="224" y1="22" x2="225" y2="10" stroke="#fb923c" strokeWidth="2.5" strokeLinecap="round" />

            <defs>
              <linearGradient id="pinGrad" x1="179" y1="63" x2="217" y2="113" gradientUnits="userSpaceOnUse">
                <stop stopColor="#fb923c" />
                <stop offset="1" stopColor="#ea580c" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Headline */}
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
          We couldn&apos;t find{" "}
          <span className="text-[#f97316]">that page</span>
        </h1>

        <p className="mt-3 text-xs sm:text-sm text-slate-300/90 max-w-lg leading-relaxed">
          The link may have changed, been removed, or is temporarily unavailable.
          <br className="hidden sm:block" />
          {" "}
          {hasScopedBusiness
            ? `Let's get you back to exploring ${resolvedBizName || "our portal"}.`
            : "Let's get you back to discovering more listings on 143Panda."}
        </p>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff9800] to-[#f97316] hover:from-[#ffa726] hover:to-[#ea580c] text-white font-bold text-xs sm:text-sm px-7 py-3 shadow-lg shadow-orange-500/25 transition-all active:scale-95"
          >
            <Home className="size-4" />
            <span>Back to home</span>
          </Link>

          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/15 text-slate-100 font-semibold text-xs sm:text-sm px-7 py-3 transition-all cursor-pointer active:scale-95"
          >
            <ArrowLeft className="size-4" />
            <span>Go back</span>
          </button>
        </div>

        {/* Divider */}
        <div className="w-full max-w-3xl flex items-center gap-4 my-8">
          <div className="flex-1 h-px bg-white/10" />
          <span className="text-[11px] sm:text-xs font-medium text-slate-400 whitespace-nowrap">
            {hasScopedBusiness ? "Or explore available pages" : "Or explore all listing types"}
          </span>
          <div className="flex-1 h-px bg-white/10" />
        </div>

        {/* Quick Navigation Cards */}
        <div className="w-full flex flex-wrap items-center justify-center gap-3">
          {visibleCards.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className="w-[116px] sm:w-[128px] rounded-2xl bg-[#0d1f36]/85 hover:bg-[#142d4d] border border-white/10 hover:border-[#f97316]/45 px-3 py-4 flex flex-col items-center justify-center gap-2.5 text-center transition-all hover:-translate-y-0.5 shadow-sm group"
              >
                <Icon className={`size-5 ${item.iconColor} group-hover:scale-110 transition-transform`} />
                <span className="text-xs font-semibold text-slate-200 group-hover:text-white truncate max-w-full">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
