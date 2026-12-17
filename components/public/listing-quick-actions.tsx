"use client";

import React from "react";
import { CalendarCheck, Check, Mail, MessageCircle, Phone, Send, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { checkAuthOrPrompt, checkBuyerActionAllowed, useAuthStore, useCartStore } from "@/store";
import { isPlatformAdminRestrictedUser, isUserStoreOwner } from "@/lib/auth/store-ownership";
import { cn } from "@/lib/utils";

export interface ListingQuickActionCartItem {
  id: number | string;
  name: string;
  price?: number | null;
  regular_price?: number | null;
  image_url?: string | null;
  brand?: string | null;
  unit?: string | null;
  business_id?: number | null;
  business_name?: string | null;
  business_slug?: string | null;
  institution_id?: number | null;
  professional_id?: number | null;
  seller_user_id?: number | string | null;
  item_type?: "product" | "service";
  vertical_type?:
    | "product"
    | "dish"
    | "service"
    | "financial"
    | "vehicle"
    | "property"
    | "event"
    | "room"
    | "course"
    | "job"
    | "professional"
    | "business"
    | "place"
    | "places";
}

interface ListingQuickActionsProps {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  whatsappText?: string;
  emailSubject?: string;
  cartItem: ListingQuickActionCartItem;
  stopPropagation?: boolean;
  compact?: boolean;
  quantity?: number;
  className?: string;
  onEnquiry?: () => void;
  onEnquiryEmailFallback?: () => void;
}

export function ListingQuickActions({
  phone,
  whatsapp,
  email,
  whatsappText,
  emailSubject,
  cartItem,
  stopPropagation = false,
  compact = false,
  quantity = 1,
  className,
  onEnquiry,
  onEnquiryEmailFallback,
}: ListingQuickActionsProps) {
  const { user } = useAuthStore();
  const { addItem, setIsOpen, getItemQuantity } = useCartStore();

  const cleanPhone = phone ? String(phone).replace(/[^0-9+]/g, "") : "";
  const cleanWhatsapp = whatsapp
    ? String(whatsapp).replace(/[^0-9]/g, "")
    : cleanPhone.replace(/[^0-9]/g, "");

  const inCartQty = getItemQuantity(cartItem.id);

  const handleStop = (e: React.SyntheticEvent) => {
    if (stopPropagation) e.stopPropagation();
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    handleStop(e);
    if (!checkBuyerActionAllowed("Please sign in to add items to your cart", "place orders or make bookings", e)) return;

    if (
      isUserStoreOwner(user, {
        id: cartItem.business_id,
        institution_id: cartItem.institution_id,
        institution_profile_id: cartItem.institution_id,
        user_id: cartItem.seller_user_id,
      })
    ) {
      toast.error("Store Owner Restriction: You cannot order or book your own listing.");
      return;
    }

    const added = addItem(
      {
        id: cartItem.id,
        name: cartItem.name,
        price: Number(cartItem.price) || 0,
        regular_price: cartItem.regular_price ?? null,
        image_url: cartItem.image_url ?? null,
        brand: cartItem.brand || cartItem.business_name || undefined,
        unit: cartItem.unit || undefined,
        business_id: cartItem.business_id ?? null,
        business_name: cartItem.business_name ?? null,
        business_slug: cartItem.business_slug ?? null,
        institution_id: cartItem.institution_id ?? null,
        professional_id: cartItem.professional_id ?? null,
        seller_user_id: cartItem.seller_user_id ?? null,
        item_type: cartItem.item_type || "service",
        vertical_type:
          cartItem.vertical_type === "job" ||
          cartItem.vertical_type === "business" ||
          cartItem.vertical_type === "place" ||
          cartItem.vertical_type === "places"
            ? "service"
            : cartItem.vertical_type,
      },
      Math.max(1, quantity)
    );

    if (added) {
      toast.success(`${cartItem.name} added to cart!`, {
        action: {
          label: "View Cart",
          onClick: () => setIsOpen(true),
        },
      });
    }
  };

  const whatsappHref = cleanWhatsapp
    ? `https://wa.me/${cleanWhatsapp}${whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : ""}`
    : undefined;

  const emailHref = email
    ? `mailto:${email}${emailSubject ? `?subject=${encodeURIComponent(emailSubject)}` : ""}`
    : undefined;

  const vt = cartItem.vertical_type;
  const isEnquiryOnlyJob =
    vt === "job" || vt === "business" || vt === "place" || vt === "places";
  const isBookingOrCourseWithDualAction =
    !isEnquiryOnlyJob &&
    (vt === "room" ||
      vt === "service" ||
      vt === "financial" ||
      vt === "event" ||
      vt === "property" ||
      vt === "vehicle" ||
      vt === "professional" ||
      vt === "course" ||
      vt === "dish") &&
    Boolean(onEnquiry || onEnquiryEmailFallback);

  const btnPadding = compact ? "p-1.5 sm:p-2" : "p-2";
  const iconSize = compact ? "size-3.5 sm:size-4" : "size-4";

  return (
    <div
      className={cn(
        compact
          ? "flex items-center justify-between sm:inline-flex gap-1.5 shrink-0"
          : cn("grid gap-1.5 w-full", isBookingOrCourseWithDualAction ? "grid-cols-5" : "grid-cols-4"),
        className
      )}
    >
      {/* 1. Call */}
      {cleanPhone ? (
        <a
          href={`tel:${cleanPhone}`}
          onClick={(e) => {
            handleStop(e);
            if (!checkAuthOrPrompt("Please sign in to call", e)) return;
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer",
            btnPadding
          )}
          title={`Call ${cleanPhone}`}
        >
          <Phone className={iconSize} />
        </a>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("Phone number not provided");
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-blue-50/50 text-blue-300 cursor-not-allowed",
            btnPadding
          )}
          title="Phone not available"
        >
          <Phone className={iconSize} />
        </button>
      )}

      {/* 2. WhatsApp */}
      {whatsappHref ? (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            handleStop(e);
            if (!checkAuthOrPrompt("Please sign in to message on WhatsApp", e)) return;
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer",
            btnPadding
          )}
          title="Chat on WhatsApp"
        >
          <MessageCircle className={iconSize} />
        </a>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("WhatsApp number not provided");
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-emerald-50/50 text-emerald-300 cursor-not-allowed",
            btnPadding
          )}
          title="WhatsApp not available"
        >
          <MessageCircle className={iconSize} />
        </button>
      )}

      {/* 3. Email */}
      {emailHref ? (
        <a
          href={emailHref}
          onClick={(e) => {
            handleStop(e);
            if (!checkAuthOrPrompt("Please sign in to send an email", e)) return;
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 transition-colors cursor-pointer",
            btnPadding
          )}
          title={`Email ${email}`}
        >
          <Mail className={iconSize} />
        </a>
      ) : onEnquiryEmailFallback ? (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            if (!checkBuyerActionAllowed("Please sign in to send an email enquiry", "send enquiries", e)) return;
            onEnquiryEmailFallback();
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 transition-colors cursor-pointer",
            btnPadding
          )}
          title="Send Email / Enquiry"
        >
          <Mail className={iconSize} />
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("Email address not provided");
          }}
          className={cn(
            "inline-flex items-center justify-center rounded-lg bg-purple-50/50 text-purple-300 cursor-not-allowed",
            btnPadding
          )}
          title="Email not available"
        >
          <Mail className={iconSize} />
        </button>
      )}

      {/* 4. Booking / Enquiry action (when applicable) + Cart action (all purchasable & bookable items) */}
      {(() => {
        const isCourseOrJobEnquiry =
          Boolean(onEnquiry) &&
          (vt === "job" || vt === "course" || vt === "business" || vt === "place" || vt === "places" || vt === "dish");
        const isBookingVertical =
          vt === "room" ||
          vt === "service" ||
          vt === "financial" ||
          vt === "event" ||
          vt === "property" ||
          vt === "vehicle" ||
          vt === "professional";

        const quickActionButton =
          (isCourseOrJobEnquiry || isEnquiryOnlyJob) && (onEnquiry || onEnquiryEmailFallback) ? (
            <button
              type="button"
              onClick={(e) => {
                handleStop(e);
                if (!checkBuyerActionAllowed("Please sign in to send an enquiry", "send enquiries", e)) return;
                if (isPlatformAdminRestrictedUser(user)) return;
                (onEnquiry ?? onEnquiryEmailFallback)?.();
              }}
              className={cn(
                "inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer",
                btnPadding,
                isEnquiryOnlyJob
                  ? "bg-amber-50 text-amber-600 hover:bg-amber-100"
                  : "bg-sky-50 text-[#0066EE] hover:bg-sky-100"
              )}
              title={
                vt === "job"
                  ? "Apply / Enquire"
                  : vt === "dish"
                  ? "Order / Enquire"
                  : "Send Enquiry"
              }
              aria-label={
                vt === "job"
                  ? "Apply / Enquire"
                  : vt === "dish"
                  ? "Order / Enquire"
                  : "Send Enquiry"
              }
            >
              <Send className={iconSize} />
            </button>
          ) : isBookingVertical && (onEnquiry || onEnquiryEmailFallback) ? (
            <button
              type="button"
              onClick={(e) => {
                handleStop(e);
                if (!checkBuyerActionAllowed("Please sign in to make a booking", "make bookings", e)) return;
                if (isPlatformAdminRestrictedUser(user)) return;
                (onEnquiry ?? onEnquiryEmailFallback)?.();
              }}
              className={cn(
                "inline-flex items-center justify-center rounded-lg bg-sky-50 text-[#0066EE] hover:bg-sky-100 transition-colors cursor-pointer",
                btnPadding
              )}
              title={vt === "room" ? "Book Room Now" : "Book / Enquire Now"}
              aria-label={vt === "room" ? "Book Room Now" : "Book / Enquire Now"}
            >
              <CalendarCheck className={iconSize} />
            </button>
          ) : null;

        const addToCartButton = !isEnquiryOnlyJob ? (
          <button
            type="button"
            onClick={handleAddToCart}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-lg transition-colors cursor-pointer",
              btnPadding,
              inCartQty > 0
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-amber-50 text-amber-600 hover:bg-amber-100"
            )}
            title={
              inCartQty > 0
                ? `In Cart (${inCartQty})`
                : isBookingVertical || vt === "course"
                ? "Add Booking to Cart"
                : "Add to Cart"
            }
          >
            {inCartQty > 0 ? (
              <>
                <Check className={iconSize} />
                <span className="text-[10px] font-bold">{inCartQty}</span>
              </>
            ) : (
              <ShoppingCart className={iconSize} />
            )}
          </button>
        ) : null;

        return (
          <>
            {quickActionButton}
            {addToCartButton}
          </>
        );
      })()}
    </div>
  );
}
