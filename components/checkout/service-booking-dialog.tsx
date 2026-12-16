"use client";

import React from "react";
import {
  UnifiedActionDialog,
  UnifiedActionItem,
  UnifiedVerticalType,
} from "@/components/checkout/unified-action-dialog";

export interface BookingServiceItem {
  id: number | string;
  name: string;
  verticalType?: UnifiedVerticalType;
  price?: number | null;
  regular_price?: number | null;
  pricing_model?: string | null;
  estimated_duration?: string | null;
  service_location?: string | null;
  default_image_url?: string | null;
  provider_name?: string | null;
  provider_address?: string | null;
  business_id?: number | null;
  professional_id?: number | null;
  institution_id?: number | null;
  seller_user_id?: number | null;
  default_date?: string | null;
  default_time?: string | null;
  availableTimeSlots?: string[];
}

interface ServiceBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: BookingServiceItem | null;
  onSuccess?: (booking: unknown) => void;
}

export function ServiceBookingDialog({
  open,
  onOpenChange,
  service,
  onSuccess,
}: ServiceBookingDialogProps) {
  const mappedItem: UnifiedActionItem | null = service
    ? {
        id: service.id,
        name: service.name,
        verticalType: service.verticalType || "service",
        price: service.price ?? service.regular_price ?? 0,
        regularPrice: service.regular_price ?? null,
        durationLabel: service.estimated_duration ?? null,
        providerName: service.provider_name ?? null,
        providerAddress: service.provider_address ?? null,
        businessId: service.business_id ?? null,
        professionalId: service.professional_id ?? null,
        institutionId: service.institution_id ?? null,
        sellerUserId: service.seller_user_id ?? null,
        defaultDate: service.default_date ?? undefined,
        defaultTime: service.default_time ?? undefined,
        availableTimeSlots: service.availableTimeSlots,
      }
    : null;

  return (
    <UnifiedActionDialog
      open={open}
      onOpenChange={onOpenChange}
      item={mappedItem}
      onSuccess={onSuccess}
    />
  );
}
