"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Briefcase,
  Building2,
  Car,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  Home,
  Loader2,
  Lock,
  Minus,
  Plus,
  Receipt,
  ShieldCheck,
  Store,
  Ticket,
  Truck,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store";
import { AuthModalDialog } from "@/components/auth/auth-modal-dialog";
import { isPlatformAdminRestrictedUser, isUserStoreOwner } from "@/lib/auth/store-ownership";
import { toRoleRoutePath } from "@/lib/auth/role-routes";
import {
  STANDARD_WEIGHT_OPTIONS,
  calculateWeightPrice,
  formatGramsDisplay,
  formatWeightPrice,
  isWeightBasedProduct,
} from "@/lib/utils/weight-unit";

export type UnifiedVerticalType =
  | "product"
  | "dish"
  | "service"
  | "consultation"
  | "meeting"
  | "vehicle"
  | "property"
  | "event"
  | "room"
  | "course"
  | "job";

export interface UnifiedCartLineItem {
  id: number | string;
  name: string;
  quantity: number;
  price: number;
  business_id?: number | null;
  institution_id?: number | null;
}

export interface UnifiedActionItem {
  id: number | string;
  name: string;
  verticalType: UnifiedVerticalType;
  price?: number | null;
  regularPrice?: number | null;
  unit?: string | null;
  durationLabel?: string | null;
  providerName?: string | null;
  providerAddress?: string | null;
  providerPhone?: string | null;
  businessId?: number | null;
  professionalId?: number | null;
  institutionId?: number | null;
  sellerUserId?: number | null;
  sourceUrl?: string | null;
  cartItems?: UnifiedCartLineItem[];
  defaultNotes?: string;
  defaultDate?: string;
  defaultTime?: string;
  availableTimeSlots?: string[];
}

interface ModeOption {
  value: string;
  label: string;
  sublabel: string;
  requiresAddress?: boolean;
  iconKey: "store" | "truck" | "building" | "home" | "car" | "video" | "ticket" | "bed" | "grad" | "briefcase";
}

interface VerticalUiConfig {
  actionKind: "order" | "booking" | "job";
  badge: string;
  priceLabel: string;
  modeSectionLabel: string;
  dateLabel: string;
  slotLabel: string;
  notesLabel: string;
  notesPlaceholder: string;
  confirmButtonLabel: string;
  successTitle: string;
  successLinkHref: string;
  successLinkLabel: string;
  modes: [ModeOption, ModeOption];
  showQuantity?: boolean;
  showAttendees?: boolean;
  showRoomDates?: boolean;
  showJobFields?: boolean;
}

const VERTICAL_CONFIG: Record<UnifiedVerticalType, VerticalUiConfig> = {
  product: {
    actionKind: "order",
    badge: "Product Order Checkout",
    priceLabel: "Total",
    modeSectionLabel: "Fulfillment Method",
    dateLabel: "Preferred Date *",
    slotLabel: "Preferred Slot *",
    notesLabel: "Order / Delivery Instructions",
    notesPlaceholder: "Any special packaging or delivery landmark notes...",
    confirmButtonLabel: "Place Order",
    successTitle: "Order Placed Successfully!",
    successLinkHref: "/customer/orders",
    successLinkLabel: "View My Orders",
    showQuantity: true,
    modes: [
      { value: "pickup", label: "Store Pickup", sublabel: "Pick up at merchant shop", iconKey: "store" },
      { value: "delivery", label: "Doorstep Delivery", sublabel: "Delivered to your address", requiresAddress: true, iconKey: "truck" },
    ],
  },
  dish: {
    actionKind: "order",
    badge: "Dish & Food Order",
    priceLabel: "Total",
    modeSectionLabel: "Order Fulfillment",
    dateLabel: "Preferred Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Cooking / Spice Instructions",
    notesPlaceholder: "Less spicy, extra chutney, no onion/garlic, landmark...",
    confirmButtonLabel: "Place Food Order",
    successTitle: "Food Order Placed!",
    successLinkHref: "/customer/orders",
    successLinkLabel: "View My Orders",
    showQuantity: true,
    modes: [
      { value: "pickup", label: "Takeaway / Pickup", sublabel: "Collect fresh from kitchen", iconKey: "store" },
      { value: "delivery", label: "Doorstep Delivery", sublabel: "Delivered to your address", requiresAddress: true, iconKey: "truck" },
    ],
  },
  service: {
    actionKind: "booking",
    badge: "Service Appointment Booking",
    priceLabel: "Fee",
    modeSectionLabel: "Service Mode / Location",
    dateLabel: "Appointment Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Special Requests / Requirements",
    notesPlaceholder: "Any preferences, symptoms, or details the provider should know...",
    confirmButtonLabel: "Confirm Booking",
    successTitle: "Appointment Booked!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "At Venue / Center", label: "At Venue / Center", sublabel: "Visit provider premises", iconKey: "building" },
      { value: "Home Visit", label: "Home Visit", sublabel: "Provider visits your address", requiresAddress: true, iconKey: "home" },
    ],
  },
  consultation: {
    actionKind: "booking",
    badge: "Consultation Booking",
    priceLabel: "Consultation Fee",
    modeSectionLabel: "Consultation Mode",
    dateLabel: "Consultation Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Consultation Topic / Notes",
    notesPlaceholder: "Describe what you would like to discuss during the consultation...",
    confirmButtonLabel: "Confirm Consultation",
    successTitle: "Consultation Booked!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "Online / Video Consultation", label: "Online / Video Call", sublabel: "Connect remotely with the team", iconKey: "video" },
      { value: "In-Person Consultation", label: "In-Person Consultation", sublabel: "Meet at business location", iconKey: "building" },
    ],
  },
  meeting: {
    actionKind: "booking",
    badge: "Meeting Request",
    priceLabel: "Meeting Fee",
    modeSectionLabel: "Meeting Format",
    dateLabel: "Meeting Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Meeting Agenda / Details",
    notesPlaceholder: "Share meeting agenda, attendees, or discussion points...",
    confirmButtonLabel: "Send Meeting Request",
    successTitle: "Meeting Request Sent!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "Online / Video Meeting", label: "Video / Online Meeting", sublabel: "Virtual meeting session", iconKey: "video" },
      { value: "In-Person Office Meeting", label: "In-Person Meeting", sublabel: "Meet at office / store", iconKey: "building" },
    ],
  },
  vehicle: {
    actionKind: "booking",
    badge: "Test Drive & Vehicle Booking",
    priceLabel: "Price",
    modeSectionLabel: "Test Drive / Inspection Mode",
    dateLabel: "Preferred Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Vehicle / Test Drive Notes",
    notesPlaceholder: "Preferred variant, exchange info, or questions for dealer...",
    confirmButtonLabel: "Confirm Test Drive Booking",
    successTitle: "Test Drive Scheduled!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "At Dealership", label: "At Dealership", sublabel: "Test drive at showroom", iconKey: "car" },
      { value: "Home Test Drive", label: "Doorstep Test Drive", sublabel: "Bring vehicle to your location", requiresAddress: true, iconKey: "home" },
    ],
  },
  property: {
    actionKind: "booking",
    badge: "Property Site Visit Booking",
    priceLabel: "Price",
    modeSectionLabel: "Visit Mode",
    dateLabel: "Preferred Visit Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Visit Requirements / Notes",
    notesPlaceholder: "Interested in pricing, floor plan, or possession details...",
    confirmButtonLabel: "Confirm Site Visit",
    successTitle: "Site Visit Scheduled!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "In-Person Site Visit", label: "In-Person Site Visit", sublabel: "Physical property tour", iconKey: "building" },
      { value: "Video Walkthrough", label: "Video Walkthrough", sublabel: "Live virtual property tour", iconKey: "video" },
    ],
  },
  event: {
    actionKind: "booking",
    badge: "Event Pass & Registration",
    priceLabel: "Ticket",
    modeSectionLabel: "Attendance Mode",
    dateLabel: "Preferred Date *",
    slotLabel: "Session / Entry Slot *",
    notesLabel: "Special Requests / Notes",
    notesPlaceholder: "Seat preference, group details, or accessibility notes...",
    confirmButtonLabel: "Confirm Registration",
    successTitle: "Event Pass Booked!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    showAttendees: true,
    modes: [
      { value: "In-Person Venue", label: "In-Person Venue", sublabel: "Attend live at event venue", iconKey: "ticket" },
      { value: "Online / Virtual Pass", label: "Online / Virtual", sublabel: "Join via livestream / virtual pass", iconKey: "video" },
    ],
  },
  room: {
    actionKind: "booking",
    badge: "Room & Stay Booking",
    priceLabel: "Tariff",
    modeSectionLabel: "Check-in Preference",
    dateLabel: "Check-in Date *",
    slotLabel: "Check-in Window *",
    notesLabel: "Stay & Guest Requests",
    notesPlaceholder: "Room preference, early check-in, extra bed, breakfast...",
    confirmButtonLabel: "Confirm Room Booking",
    successTitle: "Room Booking Confirmed!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    showAttendees: true,
    showRoomDates: true,
    modes: [
      { value: "Standard Check-in", label: "Standard Check-in", sublabel: "Check in at hotel desk", iconKey: "bed" },
      { value: "Flexible / Early Check-in", label: "Flexible / Early", sublabel: "Request early or late arrival", iconKey: "building" },
    ],
  },
  course: {
    actionKind: "booking",
    badge: "Admission & Counseling Booking",
    priceLabel: "Fee",
    modeSectionLabel: "Counseling / Admission Mode",
    dateLabel: "Preferred Date *",
    slotLabel: "Preferred Time Slot *",
    notesLabel: "Academic Query / Notes",
    notesPlaceholder: "Questions on batch timing, scholarship, or syllabus...",
    confirmButtonLabel: "Confirm Admission Booking",
    successTitle: "Counseling / Admission Booked!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "View My Bookings",
    modes: [
      { value: "Campus Counseling", label: "At Campus / Center", sublabel: "Meet counselor in person", iconKey: "grad" },
      { value: "Online / Call Counseling", label: "Online / Call", sublabel: "Video or tele-counseling session", iconKey: "video" },
    ],
  },
  job: {
    actionKind: "job",
    badge: "Job Application & Interview",
    priceLabel: "Role",
    modeSectionLabel: "Interview Preference",
    dateLabel: "Available From / Interview Date *",
    slotLabel: "Preferred Interview Slot *",
    notesLabel: "Cover Letter / Note to Recruiter",
    notesPlaceholder: "Briefly describe your background and suitability for this role...",
    confirmButtonLabel: "Submit Job Application",
    successTitle: "Application Submitted!",
    successLinkHref: "/customer/bookings",
    successLinkLabel: "Track Application",
    showJobFields: true,
    modes: [
      { value: "On-site Interview", label: "In-Person Interview", sublabel: "Meet hiring team at office", iconKey: "briefcase" },
      { value: "Remote / Online Screening", label: "Online Screening", sublabel: "Video or phone interview", iconKey: "video" },
    ],
  },
};

const TIME_SLOTS = [
  "09:00 AM - 11:00 AM",
  "11:00 AM - 01:00 PM",
  "02:00 PM - 04:00 PM",
  "04:00 PM - 06:00 PM",
  "06:00 PM - 08:00 PM",
  "Flexible / Anytime",
];

function ModeIcon({ iconKey }: { iconKey: ModeOption["iconKey"] }) {
  switch (iconKey) {
    case "store":
      return <Store className="size-4 mb-1 text-sky-600" />;
    case "truck":
      return <Truck className="size-4 mb-1 text-sky-600" />;
    case "home":
      return <Home className="size-4 mb-1 text-sky-600" />;
    case "car":
      return <Car className="size-4 mb-1 text-sky-600" />;
    case "video":
      return <Video className="size-4 mb-1 text-sky-600" />;
    case "ticket":
      return <Ticket className="size-4 mb-1 text-sky-600" />;
    case "bed":
      return <BedDouble className="size-4 mb-1 text-sky-600" />;
    case "grad":
      return <GraduationCap className="size-4 mb-1 text-sky-600" />;
    case "briefcase":
      return <Briefcase className="size-4 mb-1 text-sky-600" />;
    default:
      return <Building2 className="size-4 mb-1 text-sky-600" />;
  }
}

interface UnifiedActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: UnifiedActionItem | null;
  country?: string;
  onSuccess?: (result: unknown) => void;
}

function getOffsetIsoDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

export function UnifiedActionDialog({
  open,
  onOpenChange,
  item,
  country = "IN",
  onSuccess,
}: UnifiedActionDialogProps) {
  const { user, accessToken } = useAuthStore();
  if (!open || !item) return null;

  return (
    <UnifiedActionDialogInner
      key={`${item.verticalType}:${item.id}:${user?.id ?? "anon"}`}
      open={open}
      onOpenChange={onOpenChange}
      item={item}
      country={country}
      onSuccess={onSuccess}
    />
  );
}

function UnifiedActionDialogInner({
  open,
  onOpenChange,
  item,
  country = "IN",
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: UnifiedActionItem;
  country?: string;
  onSuccess?: (result: unknown) => void;
}) {
  const { user, accessToken } = useAuthStore();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);

  const vType: UnifiedVerticalType = item.verticalType || "service";
  const cfg = VERTICAL_CONFIG[vType] || VERTICAL_CONFIG.service;
  const isCartCheckout = Boolean(item.cartItems && item.cartItems.length > 0);

  // Common form states initialized directly from item/user
  const [selectedMode, setSelectedMode] = useState<string>(cfg.modes[0].value);
  const [quantity, setQuantity] = useState<number>(1);
  const [attendeesOrGuests, setAttendeesOrGuests] = useState<number>(vType === "room" ? 2 : 1);
  const [scheduledDate, setScheduledDate] = useState<string>(() => item.defaultDate || getOffsetIsoDate(1));
  const [checkOutDate, setCheckOutDate] = useState<string>(() => getOffsetIsoDate(2));
  const dialogTimeSlots = useMemo(() => {
    const base = Array.isArray(item.availableTimeSlots) && item.availableTimeSlots.length > 0
      ? item.availableTimeSlots
      : TIME_SLOTS;
    if (item.defaultTime && !base.includes(item.defaultTime)) {
      return [item.defaultTime, ...base];
    }
    return base;
  }, [item.availableTimeSlots, item.defaultTime]);
  const [scheduledTime, setScheduledTime] = useState<string>(() => item.defaultTime || dialogTimeSlots[0] || "11:00 AM - 01:00 PM");

  // Weight options for weight-priced products
  const [selectedWeightKey, setSelectedWeightKey] = useState<string>(() =>
    item.unit ? isWeightBasedProduct(item.unit).defaultKey : "1kg"
  );
  const [showCustomWeight, setShowCustomWeight] = useState(false);
  const [customGrams, setCustomGrams] = useState<string>("250");

  // Contact & address
  const [customerName, setCustomerName] = useState<string>(() => user?.full_name || "");
  const [customerPhone, setCustomerPhone] = useState<string>(() => user?.phone || "");
  const customerEmail = user?.email || "";

  useEffect(() => {
    if (!open) return;
    if (item.defaultDate) setScheduledDate(item.defaultDate);
    if (item.defaultTime) setScheduledTime(item.defaultTime);
    if (!user) return;
    setCustomerName((prev) => prev || user.full_name || "");
    setCustomerPhone((prev) => prev || user.phone || "");
  }, [open, user, item.defaultDate, item.defaultTime]);
  const [address, setAddress] = useState<string>("");
  const [city, setCity] = useState<string>("");
  const [postalCode, setPostalCode] = useState<string>("");
  const [notes, setNotes] = useState<string>(() => item.defaultNotes || "");

  // Job-specific fields
  const [experienceYears, setExperienceYears] = useState<string>("2 Years");
  const [currentOrganization, setCurrentOrganization] = useState<string>("");
  const [resumeUrl, setResumeUrl] = useState<string>("");

  // Payment
  const [paymentMethod, setPaymentMethod] = useState<string>(() =>
    cfg.actionKind === "order" ? "Online (UPI / Card / Netbanking)" : "Pay at Venue / Appointment"
  );
  const [submittedRecord, setSubmittedRecord] = useState<{
    id?: number | string;
    booking_number?: string;
    order_number?: string;
  } | null>(null);

  const currencySymbol = country === "US" ? "$" : "₹";

  const unitComputed = useMemo(() => {
    if (!item) return { unitPrice: 0, displayUnit: "unit", isWeight: false };
    const basePrice = Number(item.price || item.regularPrice || 0);
    const weightMeta = isWeightBasedProduct(item.unit);
    if (weightMeta.isWeight && vType === "product" && !isCartCheckout) {
      let grams = 1000;
      let displayUnit = item.unit || "unit";
      if (showCustomWeight) {
        grams = Math.max(10, Number(customGrams) || 100);
        displayUnit = formatGramsDisplay(grams);
      } else {
        const opt = STANDARD_WEIGHT_OPTIONS.find((o) => o.key === selectedWeightKey) || STANDARD_WEIGHT_OPTIONS[3];
        grams = opt.grams;
        displayUnit = opt.label;
      }
      return {
        unitPrice: calculateWeightPrice(basePrice, weightMeta.baseGrams, grams),
        displayUnit,
        isWeight: true,
      };
    }
    return {
      unitPrice: basePrice,
      displayUnit: item.unit || "unit",
      isWeight: false,
    };
  }, [item, vType, isCartCheckout, showCustomWeight, customGrams, selectedWeightKey]);

  const totalAmount = useMemo(() => {
    if (!item) return 0;
    if (isCartCheckout && item.cartItems) {
      return item.cartItems.reduce(
        (sum, ci) => sum + Number(ci.price || 0) * Math.max(1, Number(ci.quantity) || 1),
        0
      );
    }
    if (cfg.actionKind === "order") {
      return unitComputed.unitPrice * Math.max(1, quantity);
    }
    if (vType === "event") {
      return unitComputed.unitPrice * Math.max(1, attendeesOrGuests);
    }
    if (vType === "room" && scheduledDate && checkOutDate) {
      const start = new Date(scheduledDate).getTime();
      const end = new Date(checkOutDate).getTime();
      const nights = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) || 1);
      return unitComputed.unitPrice * nights;
    }
    return unitComputed.unitPrice;
  }, [item, isCartCheckout, cfg.actionKind, unitComputed.unitPrice, quantity, vType, attendeesOrGuests, scheduledDate, checkOutDate]);

  if (!item) return null;

  const activeModeObj = cfg.modes.find((m) => m.value === selectedMode) || cfg.modes[0];
  const needsAddress = Boolean(activeModeObj.requiresAddress);

  const isPlatformAdmin = isPlatformAdminRestrictedUser(user);

  const isOwner = isUserStoreOwner(user, {
    institution_id: item.institutionId,
    institution_profile_id: item.institutionId,
    user_id: item.sellerUserId,
    owner_id: item.sellerUserId,
  });

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (isPlatformAdmin) {
      toast.error("Platform Admin Restriction: Platform Admin accounts cannot place orders, make bookings, or apply.");
      return;
    }
    if (isOwner) {
      toast.error("Store Owner Restriction: You cannot order or book from your own listing.");
      return;
    }
    if (!scheduledDate) {
      toast.error("Please select a date.");
      return;
    }
    if (cfg.showRoomDates && checkOutDate && checkOutDate <= scheduledDate) {
      toast.error("Check-out date must be after check-in date.");
      return;
    }
    if (needsAddress && !address.trim()) {
      toast.error("Please enter your complete address for doorstep service/delivery.");
      return;
    }
    if (!customerName.trim() || (!customerPhone.trim() && !customerEmail.trim())) {
      toast.error("Please enter your full name and phone number or email.");
      return;
    }
    setStep(2);
  };

  const handleConfirmSubmit = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (isPlatformAdmin) {
      toast.error("Platform Admin Restriction: Platform Admin accounts cannot place orders, make bookings, or apply.");
      return;
    }
    if (isOwner) {
      toast.error("Store Owner Restriction: You cannot order or book from your own listing.");
      return;
    }

    setLoading(true);
    try {
      const sourceUrl =
        item.sourceUrl ||
        (typeof window !== "undefined" ? window.location.pathname : null);

      if (cfg.actionKind === "job") {
        const res = await fetch("/api/public/jobs/apply", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            job_id: Number(item.id),
            applicant_name: customerName.trim(),
            applicant_email: customerEmail.trim() || user.email,
            applicant_phone: customerPhone.trim(),
            experience_years: experienceYears,
            current_organization: currentOrganization.trim(),
            resume_url: resumeUrl.trim(),
            cover_letter: notes.trim(),
            preferred_date: scheduledDate,
            preferred_slot: scheduledTime,
            work_mode: selectedMode,
            source_url: sourceUrl,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to submit application");
        setSubmittedRecord(data.booking || data.data);
        setStep(3);
        toast.success(data.message || "Job application submitted!");
        if (onSuccess) onSuccess(data.booking || data.data);
        return;
      }

      const fullAddress = needsAddress
        ? [address, city, postalCode].filter(Boolean).join(", ")
        : item.providerAddress || "Provider Location";

      const resolvedItemName =
        unitComputed.isWeight && vType === "product"
          ? `${item.name} (${unitComputed.displayUnit})`
          : item.name;

      const payload = {
        itemName: resolvedItemName,
        items: isCartCheckout
          ? item.cartItems!.map((ci) => ({
              id: ci.id,
              name: ci.name,
              quantity: ci.quantity,
              unitPrice: Number(ci.price) || 0,
              totalPrice: (Number(ci.price) || 0) * Math.max(1, Number(ci.quantity) || 1),
              businessId: ci.business_id || null,
            }))
          : undefined,
        itemType: cfg.actionKind === "order" ? "product" : "service",
        verticalType: vType,
        recordId: /^\d+$/.test(String(item.id))
          ? Number(item.id)
          : String(item.id).match(/_(\d+)$/)?.[1]
          ? Number(String(item.id).match(/_(\d+)$/)![1])
          : null,
        quantity: cfg.actionKind === "order" ? (isCartCheckout ? 1 : quantity) : 1,
        unitPrice: unitComputed.unitPrice,
        totalAmount,
        fulfillmentType: cfg.actionKind === "order" ? selectedMode : "appointment",
        bookingMode: selectedMode,
        scheduledDate,
        checkOutDate: cfg.showRoomDates ? checkOutDate : null,
        scheduledTime,
        guestsOrAttendees: cfg.showAttendees ? attendeesOrGuests : null,
        shippingAddress: fullAddress,
        paymentMethod: totalAmount > 0 ? paymentMethod : "No Payment Required",
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim().toLowerCase(),
        notes: notes.trim(),
        businessId: item.businessId || item.cartItems?.[0]?.business_id || null,
        professionalId: item.professionalId || null,
        institutionId: item.institutionId || item.cartItems?.[0]?.institution_id || null,
        sellerUserId: item.sellerUserId || null,
        sourceUrl,
      };

      const res = await fetch("/api/orders/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed. Please try again.");

      setSubmittedRecord(data.booking || data.order);
      setStep(3);
      toast.success(data.message || cfg.successTitle);
      if (onSuccess) onSuccess(data.booking || data.order);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg p-0 flex flex-col max-h-[90dvh] overflow-hidden rounded-2xl gap-0 border">
          {/* UNIFIED HEADER */}
          <div className="shrink-0 bg-gradient-to-r from-sky-600 to-indigo-700 text-white p-4 sm:p-5 pr-11">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <Badge className="bg-white/20 text-white border-0 text-[10px] font-bold uppercase tracking-wider">
                  {cfg.badge}
                </Badge>
                <h3 className="text-base font-bold text-white line-clamp-1">
                  {item.name}
                </h3>
                <p className="text-[11px] text-white/80 truncate">
                  {item.providerName ? `By ${item.providerName}` : "Verified Provider"}
                  {item.durationLabel ? ` • ${item.durationLabel}` : ""}
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="text-[10px] text-white/80 uppercase font-semibold block">
                  {cfg.priceLabel}
                </span>
                <span className="text-lg font-black text-white">
                  {cfg.actionKind === "job"
                    ? "Apply"
                    : totalAmount > 0
                    ? `${currencySymbol}${totalAmount.toLocaleString("en-IN")}`
                    : "On Request"}
                </span>
              </div>
            </div>

            {/* 2-Step Progress Indicator */}
            {step < 3 && user && (
              <div className="flex items-center gap-2 mt-4 pt-3 border-t border-white/20 text-xs text-white/90">
                <span className={`flex items-center gap-1.5 font-semibold ${step >= 1 ? "text-white" : "text-white/60"}`}>
                  <span className={`size-5 rounded-full flex items-center justify-center text-[11px] font-bold ${step === 1 ? "bg-white text-sky-700" : "bg-white/25 text-white"}`}>
                    1
                  </span>
                  {cfg.actionKind === "job" ? "Profile & Info" : "Schedule & Info"}
                </span>
                <span className="text-white/40">›</span>
                <span className={`flex items-center gap-1.5 font-semibold ${step >= 2 ? "text-white" : "text-white/60"}`}>
                  <span className={`size-5 rounded-full flex items-center justify-center text-[11px] font-bold ${step === 2 ? "bg-white text-sky-700" : "bg-white/20 text-white"}`}>
                    2
                  </span>
                  {cfg.actionKind === "job" ? "Review & Submit" : "Confirm & Payment"}
                </span>
              </div>
            )}
          </div>

          {/* BODY */}
          <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto">
            {!user ? (
              <div className="py-8 px-4 text-center space-y-4">
                <div className="size-16 rounded-2xl bg-sky-500/10 text-sky-600 mx-auto flex items-center justify-center">
                  <Lock className="size-8" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-foreground">Login Required</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Please sign in or create an account first to place an order, confirm a booking, or submit an application.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs h-9 px-6 gap-1.5 cursor-pointer"
                >
                  Sign In / Register to Continue
                </Button>
              </div>
            ) : isPlatformAdmin ? (
              <div className="py-8 px-4 text-center space-y-4">
                <div className="size-16 rounded-2xl bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center">
                  <Lock className="size-8" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-foreground">Platform Admin Restriction</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Platform Admin accounts cannot place orders, make bookings, or submit enquiries. Please sign in with a customer or buyer account to continue.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="text-xs font-bold h-9 px-6 cursor-pointer"
                >
                  Close
                </Button>
              </div>
            ) : step === 1 ? (
              <form onSubmit={handleStep1Next} className="space-y-4">
                {/* 2-Card Mode / Fulfillment Selector */}
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">{cfg.modeSectionLabel}</Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {cfg.modes.map((m) => {
                      const active = selectedMode === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setSelectedMode(m.value)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? "border-sky-600 bg-sky-500/10 text-sky-700 dark:text-sky-400 font-bold ring-1 ring-sky-600"
                              : "border-border hover:bg-muted/40"
                          }`}
                        >
                          <ModeIcon iconKey={m.iconKey} />
                          <div className="text-xs">{m.label}</div>
                          <div className="text-[10px] opacity-75 font-normal">{m.sublabel}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weight / Quantity Selector (Ordering single items) */}
                {cfg.showQuantity && !isCartCheckout && (
                  <div className="p-3 rounded-xl border bg-muted/20 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-foreground block">
                        Quantity {unitComputed.isWeight ? `(${unitComputed.displayUnit})` : ""}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {currencySymbol}{unitComputed.unitPrice.toLocaleString("en-IN")} per unit
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="size-8 rounded-lg"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <span className="w-7 text-center text-xs font-bold">{quantity}</span>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="size-8 rounded-lg"
                        onClick={() => setQuantity((q) => q + 1)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                )}

                {unitComputed.isWeight && vType === "product" && !isCartCheckout && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Select Pack Weight</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {STANDARD_WEIGHT_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setSelectedWeightKey(opt.key);
                            setShowCustomWeight(false);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            !showCustomWeight && selectedWeightKey === opt.key
                              ? "border-sky-600 bg-sky-500/10 text-sky-700"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {opt.label} ({currencySymbol}{formatWeightPrice(calculateWeightPrice(Number(item.price || 0), isWeightBasedProduct(item.unit).baseGrams, opt.grams))})
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setShowCustomWeight(true)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          showCustomWeight ? "border-sky-600 bg-sky-500/10 text-sky-700" : "border-border text-muted-foreground"
                        }`}
                      >
                        Custom (g)
                      </button>
                    </div>
                    {showCustomWeight && (
                      <Input
                        type="number"
                        min={10}
                        value={customGrams}
                        onChange={(e) => setCustomGrams(e.target.value)}
                        placeholder="Enter grams (e.g. 250)"
                        className="text-xs h-8 w-44"
                      />
                    )}
                  </div>
                )}

                {/* Date & Slot / Room Check-out */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{cfg.dateLabel}</Label>
                    <Input
                      type="date"
                      value={scheduledDate}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      required
                      className="text-xs h-9"
                    />
                  </div>

                  {cfg.showRoomDates ? (
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Check-out Date *</Label>
                      <Input
                        type="date"
                        value={checkOutDate}
                        min={scheduledDate || new Date().toISOString().split("T")[0]}
                        onChange={(e) => setCheckOutDate(e.target.value)}
                        required
                        className="text-xs h-9"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">{cfg.slotLabel}</Label>
                      <select
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs shadow-xs outline-none"
                      >
                        {dialogTimeSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Room time window + guests OR Event attendees */}
                {(cfg.showRoomDates || cfg.showAttendees) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {cfg.showRoomDates && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">{cfg.slotLabel}</Label>
                        <select
                          value={scheduledTime}
                          onChange={(e) => setScheduledTime(e.target.value)}
                          className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs shadow-xs outline-none"
                        >
                          {dialogTimeSlots.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">
                        {vType === "room" ? "Number of Guests *" : "Number of Attendees *"}
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        value={attendeesOrGuests}
                        onChange={(e) => setAttendeesOrGuests(Math.max(1, Number(e.target.value) || 1))}
                        className="text-xs h-9"
                      />
                    </div>
                  </div>
                )}

                {/* Job Application Fields */}
                {cfg.showJobFields && (
                  <div className="p-3 bg-muted/30 rounded-xl border space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Experience</Label>
                        <Input
                          value={experienceYears}
                          onChange={(e) => setExperienceYears(e.target.value)}
                          placeholder="e.g. 3 Years"
                          className="text-xs h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Current Organization</Label>
                        <Input
                          value={currentOrganization}
                          onChange={(e) => setCurrentOrganization(e.target.value)}
                          placeholder="Current / previous employer"
                          className="text-xs h-9"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Resume / Portfolio Link (Optional)</Label>
                      <Input
                        type="url"
                        value={resumeUrl}
                        onChange={(e) => setResumeUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="text-xs h-9"
                      />
                    </div>
                  </div>
                )}

                {/* Conditional Address (Delivery / Home Visit / Doorstep Test Drive) */}
                {needsAddress && (
                  <div className="space-y-2 p-3 bg-muted/30 rounded-xl border">
                    <Label className="text-xs font-bold text-foreground">
                      {cfg.actionKind === "order" ? "Delivery Address *" : "Your Visit / Pickup Address *"}
                    </Label>
                    <Textarea
                      placeholder="Flat/House No., Street name, Landmark..."
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                      rows={2}
                      className="text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="City"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="text-xs h-8"
                      />
                      <Input
                        placeholder="Postal / PIN Code"
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        className="text-xs h-8"
                      />
                    </div>
                  </div>
                )}

                {/* Only ask contact fields that are missing from the signed-in user's profile */}
                {(!user.full_name?.trim() || (!user.phone?.trim() && !user.email?.trim())) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {!user.full_name?.trim() && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Your Full Name *</Label>
                        <Input
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          required
                          placeholder="e.g. Rahul Sharma"
                          className="text-xs h-9"
                        />
                      </div>
                    )}
                    {!user.phone?.trim() && !user.email?.trim() && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Contact Phone Number *</Label>
                        <Input
                          type="tel"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          required
                          placeholder="e.g. 9876543210"
                          className="text-xs h-9"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Notes */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">{cfg.notesLabel}</Label>
                  <Textarea
                    rows={2}
                    placeholder={cfg.notesPlaceholder}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="text-xs resize-none"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    className="w-full sm:w-auto bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs h-9 px-6 gap-1.5 cursor-pointer"
                  >
                    Proceed to Confirmation <ArrowRight className="size-3.5" />
                  </Button>
                </div>
              </form>
            ) : step === 2 ? (
              <div className="space-y-4">
                {/* Summary Box */}
                <div className="p-3.5 rounded-xl bg-muted/40 border space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Listing / Item:</span>
                    <span className="font-bold text-foreground text-right line-clamp-1">{item.name}</span>
                  </div>
                  {isCartCheckout && item.cartItems && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Cart Items:</span>
                      <span className="font-semibold text-foreground">{item.cartItems.reduce((s, i) => s + i.quantity, 0)} items</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Mode:</span>
                    <span className="font-semibold text-foreground">{activeModeObj.label}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{cfg.showRoomDates ? "Check-in / Out:" : "Date & Slot:"}</span>
                    <span className="font-semibold text-foreground">
                      {cfg.showRoomDates
                        ? `${scheduledDate} → ${checkOutDate}`
                        : `${scheduledDate} • ${scheduledTime}`}
                    </span>
                  </div>
                  {(cfg.showAttendees || (cfg.showQuantity && !isCartCheckout)) && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">
                        {cfg.showQuantity ? "Quantity:" : vType === "room" ? "Guests:" : "Attendees:"}
                      </span>
                      <span className="font-semibold text-foreground">
                        {cfg.showQuantity ? `${quantity}` : `${attendeesOrGuests}`}
                      </span>
                    </div>
                  )}
                  {needsAddress && address && (
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-muted-foreground shrink-0">Address:</span>
                      <span className="font-medium text-foreground text-right">
                        {[address, city, postalCode].filter(Boolean).join(", ")}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t">
                    <span className="font-bold text-foreground">Payable {cfg.priceLabel}:</span>
                    <span className="font-black text-sky-600 text-sm">
                      {cfg.actionKind === "job"
                        ? "Free Application"
                        : totalAmount > 0
                        ? `${currencySymbol}${totalAmount.toLocaleString("en-IN")}`
                        : "On Request / Free"}
                    </span>
                  </div>
                </div>

                {/* Payment Method */}
                {cfg.actionKind !== "job" && totalAmount > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <CreditCard className="size-3.5 text-sky-600" /> Payment Option
                    </Label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs shadow-xs outline-none"
                    >
                      <option value="Online (UPI / Card / Netbanking)">
                        Online (UPI / QR / Debit / Credit Card)
                      </option>
                      <option value={cfg.actionKind === "order" ? "Cash on Delivery / Pickup" : "Pay at Venue / Appointment"}>
                        {cfg.actionKind === "order"
                          ? "Cash on Delivery / Pay at Store"
                          : "Pay at Venue / On Service"}
                      </option>
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep(1)}
                    className="gap-1 text-xs h-9"
                  >
                    <ArrowLeft className="size-3.5" /> Back
                  </Button>
                  <Button
                    type="button"
                    onClick={handleConfirmSubmit}
                    disabled={loading}
                    size="sm"
                    className="flex-1 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs h-9 gap-1.5 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" /> Processing...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-3.5" /> {cfg.confirmButtonLabel}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : (
              /* STEP 3: SUCCESS */
              <div className="py-5 text-center space-y-4">
                <div className="size-16 rounded-full bg-emerald-500/10 text-emerald-600 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="size-9" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-foreground">{cfg.successTitle}</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Reference:{" "}
                    <span className="font-mono font-bold text-foreground">
                      {submittedRecord?.booking_number ||
                        submittedRecord?.order_number ||
                        submittedRecord?.id ||
                        "CONFIRMED"}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <Button
                    asChild
                    size="sm"
                    className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs h-9 gap-1.5"
                    onClick={() => onOpenChange(false)}
                  >
                    <Link
                      href={
                        cfg.actionKind === "job"
                          ? cfg.successLinkHref
                          : toRoleRoutePath(cfg.actionKind === "order" ? "/admin/orders" : "/admin/bookings", user)
                      }
                    >
                      <Receipt className="size-3.5" /> {cfg.successLinkLabel}
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-9"
                    onClick={() => onOpenChange(false)}
                  >
                    Done
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AuthModalDialog
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        defaultTab="signin"
      />
    </>
  );
}
