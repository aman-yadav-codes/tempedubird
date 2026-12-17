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
    | "vehicle"
    | "property"
    | "event"
    | "room"
    | "course"
    | "job"
    | "professional";
}

interface ListingQuickActionsProps {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  whatsappText?: string;
  emailSubject?: string;
  cartItem: ListingQuickActionCartItem;
  stopPropagation?: boolean;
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
        vertical_type: cartItem.vertical_type === "job" ? "service" : cartItem.vertical_type,
      },
      1
    );

    if (added) {
      toast.success(`${cartItem.name} added to cart!`);
      setIsOpen(true);
    }
  };

  const whatsappHref = cleanWhatsapp
    ? `https://wa.me/${cleanWhatsapp}${whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : ""}`
    : undefined;

  const emailHref = email
    ? `mailto:${email}${emailSubject ? `?subject=${encodeURIComponent(emailSubject)}` : ""}`
    : undefined;

  return (
    <div className={cn("grid grid-cols-4 gap-1.5 w-full", className)}>
      {/* 1. Call */}
      {cleanPhone ? (
        <a
          href={`tel:${cleanPhone}`}
          onClick={(e) => {
            handleStop(e);
            if (!checkAuthOrPrompt("Please sign in to call", e)) return;
          }}
          className="inline-flex items-center justify-center p-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer"
          title={`Call ${cleanPhone}`}
        >
          <Phone className="size-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("Phone number not provided");
          }}
          className="inline-flex items-center justify-center p-2 rounded-lg bg-blue-50/50 text-blue-300 cursor-not-allowed"
          title="Phone not available"
        >
          <Phone className="size-4" />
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
          className="inline-flex items-center justify-center p-2 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer"
          title="Chat on WhatsApp"
        >
          <MessageCircle className="size-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("WhatsApp number not provided");
          }}
          className="inline-flex items-center justify-center p-2 rounded-lg bg-emerald-50/50 text-emerald-300 cursor-not-allowed"
          title="WhatsApp not available"
        >
          <MessageCircle className="size-4" />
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
          className="inline-flex items-center justify-center p-2 rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 transition-colors cursor-pointer"
          title={`Email ${email}`}
        >
          <Mail className="size-4" />
        </a>
      ) : onEnquiryEmailFallback ? (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            if (!checkBuyerActionAllowed("Please sign in to send an email enquiry", "send enquiries", e)) return;
            onEnquiryEmailFallback();
          }}
          className="inline-flex items-center justify-center p-2 rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 transition-colors cursor-pointer"
          title="Send Email / Enquiry"
        >
          <Mail className="size-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            handleStop(e);
            toast.info("Email address not provided");
          }}
          className="inline-flex items-center justify-center p-2 rounded-lg bg-purple-50/50 text-purple-300 cursor-not-allowed"
          title="Email not available"
        >
          <Mail className="size-4" />
        </button>
      )}

      {/* 4. Vertical-specific action: Cart (product/dish), Booking (room/service/event/property/vehicle/professional), Enquiry (job/course) */}
      {(() => {
        const vt = cartItem.vertical_type;
        const isEnquiryVertical = Boolean(onEnquiry) || vt === "job" || vt === "course";
        const isBookingVertical =
          !isEnquiryVertical &&
          (vt === "room" ||
            vt === "service" ||
            vt === "event" ||
            vt === "property" ||
            vt === "vehicle" ||
            vt === "professional");

        if (isEnquiryVertical && (onEnquiry || onEnquiryEmailFallback)) {
          return (
            <button
              type="button"
              onClick={(e) => {
                handleStop(e);
                if (!checkBuyerActionAllowed("Please sign in to send an enquiry", "send enquiries", e)) return;
                if (isPlatformAdminRestrictedUser(user)) return;
                (onEnquiry ?? onEnquiryEmailFallback)?.();
              }}
              className="inline-flex items-center justify-center p-2 rounded-lg bg-amber-50 text-amber-600 hover:bg-amber-100 transition-colors cursor-pointer"
              title={vt === "job" ? "Apply / Enquire" : "Send Enquiry"}
              aria-label={vt === "job" ? "Apply / Enquire" : "Send Enquiry"}
            >
              <Send className="size-4" />
            </button>
          );
        }

        if (isBookingVertical) {
          return (
            <button
              type="button"
              onClick={(e) => {
                handleStop(e);
                if (!checkBuyerActionAllowed("Please sign in to make a booking", "make bookings", e)) return;
                if (isPlatformAdminRestrictedUser(user)) return;
                if (onEnquiryEmailFallback) {
                  onEnquiryEmailFallback();
                } else {
                  handleAddToCart(e);
                }
              }}
              className="inline-flex items-center justify-center p-2 rounded-lg bg-amber-50 text-amber-600 hover:bg-amber-100 transition-colors cursor-pointer"
              title={vt === "room" ? "Book Room" : "Book Now"}
              aria-label={vt === "room" ? "Book Room" : "Book Now"}
            >
              <CalendarCheck className="size-4" />
            </button>
          );
        }

        return (
          <button
            type="button"
            onClick={handleAddToCart}
            className={cn(
              "inline-flex items-center justify-center gap-1 p-2 rounded-lg transition-colors cursor-pointer",
              inCartQty > 0
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-amber-50 text-amber-600 hover:bg-amber-100"
            )}
            title={inCartQty > 0 ? `In Cart (${inCartQty})` : "Add to Cart"}
          >
            {inCartQty > 0 ? (
              <>
                <Check className="size-4" />
                <span className="text-[10px] font-bold">{inCartQty}</span>
              </>
            ) : (
              <ShoppingCart className="size-4" />
            )}
          </button>
        );
      })()}
    </div>
  );
}
