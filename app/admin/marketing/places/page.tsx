"use client";

import { MapPin } from "lucide-react";
import { BusinessRecordManager } from "@/components/business/records/business-record-manager";

export default function MarketingPlacesPage({ isMasterCatalog }: { isMasterCatalog?: boolean } = {}) {
  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6">
      <BusinessRecordManager
        vertical="places"
        title={isMasterCatalog ? "Master Places & Destinations Catalog" : "Places to Visit Directory"}
        description={
          isMasterCatalog
            ? "Centralized platform directory of tourist attractions, historical places, parks, and heritage destinations."
            : "Create and manage your tourism destinations and place listings powered by centralized place master data."
        }
        icon={MapPin}
        isMasterCatalog={isMasterCatalog}
      />
    </div>
  );
}
