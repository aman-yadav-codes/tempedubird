"use client";

import React from "react";
import {
  UnifiedActionDialog,
  UnifiedActionItem,
  UnifiedVerticalType,
} from "@/components/checkout/unified-action-dialog";

export interface CheckoutItem {
  id: number | string;
  name: string;
  type: "product" | "service" | "dish" | "vehicle" | "property" | "event" | "room" | "course" | "job";
  price?: number | null;
  sale_price?: number | null;
  suggested_price_inr?: number | null;
  suggested_price_usd?: number | null;
  pricing_model?: string | null;
  duration_minutes?: number | null;
  image_url?: string | null;
  unit?: string | null;
  provider_name?: string | null;
  provider_address?: string | null;
  provider_phone?: string | null;
  business_id?: number | null;
  professional_id?: number | null;
  institution_id?: number | null;
  seller_info?: Record<string, unknown> | null;
  provider_info?: Record<string, unknown> | null;
}

interface OrderCheckoutDialogProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  item: CheckoutItem | null;
  country?: string;
  onSuccess?: (order: unknown) => void;
}

export function OrderCheckoutDialog({
  open,
  isOpen,
  onOpenChange,
  onClose,
  item,
  country = "IN",
  onSuccess,
}: OrderCheckoutDialogProps) {
  const isDialogActive = Boolean(open ?? isOpen);
  const handleOpenChange = (v: boolean) => {
    if (!v && onClose) onClose();
    if (onOpenChange) onOpenChange(v);
  };

  const mappedItem: UnifiedActionItem | null = item
    ? {
        id: item.id,
        name: item.name,
        verticalType: (item.type || "product") as UnifiedVerticalType,
        price:
          country === "US"
            ? item.suggested_price_usd ?? item.price ?? item.sale_price ?? 0
            : item.suggested_price_inr ?? item.sale_price ?? item.price ?? 0,
        regularPrice: item.price ?? null,
        unit: item.unit ?? null,
        durationLabel: item.duration_minutes ? `${item.duration_minutes} mins` : null,
        providerName:
          item.provider_name ||
          (item.seller_info?.business_name as string | undefined) ||
          (item.provider_info?.name as string | undefined) ||
          null,
        providerAddress: item.provider_address || null,
        providerPhone: item.provider_phone || null,
        businessId:
          item.business_id ||
          (item.seller_info?.business_id as number | undefined) ||
          (item.provider_info?.business_id as number | undefined) ||
          null,
        professionalId:
          item.professional_id || (item.provider_info?.professional_id as number | undefined) || null,
        institutionId: item.institution_id || null,
        sellerUserId:
          (item.seller_info?.user_id as number | undefined) ||
          (item.provider_info?.user_id as number | undefined) ||
          (item.seller_info?.owner_id as number | undefined) ||
          (item.provider_info?.owner_id as number | undefined) ||
          null,
      }
    : null;

  return (
    <UnifiedActionDialog
      open={isDialogActive}
      onOpenChange={handleOpenChange}
      item={mappedItem}
      country={country}
      onSuccess={onSuccess}
    />
  );
}
