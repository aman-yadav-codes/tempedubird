/**
 * Shared TypeScript types for 143Panda dynamic Schema.org structured data system.
 */

export type SeoSchemaPageType =
  | "home"
  | "business"
  | "professional"
  | "product"
  | "service"
  | "property"
  | "room"
  | "hotel"
  | "event"
  | "vehicle"
  | "dish"
  | "course"
  | "job"
  | "article"
  | "location"
  | "category"
  | "faq"
  | "about"
  | "contact";

export type SchemaNode = Record<string, unknown>;

export interface SchemaBreadcrumbEntry {
  name: string;
  url?: string | null;
}

export interface SchemaValidationIssue {
  severity: "error" | "warning";
  schemaType: string;
  field: string;
  message: string;
}

export interface SchemaValidationResult {
  valid: boolean;
  schemaTypes: string[];
  errors: SchemaValidationIssue[];
  warnings: SchemaValidationIssue[];
}

export interface SchemaAuditUrlReport {
  id: string;
  pageType: SeoSchemaPageType;
  entityName: string;
  url: string;
  schemaTypes: string[];
  status: "valid" | "warning" | "error" | "disabled";
  missingRequired: string[];
  warnings: string[];
  lastValidatedAt: string;
}

export interface SeoSchemaSettings {
  scope_key: string;
  enabled_page_types: Record<SeoSchemaPageType, boolean>;
  category_schema_overrides: Record<string, string>;
  url_overrides: Record<
    string,
    {
      disabled?: boolean;
      schema_type?: string;
      note?: string;
      updated_at?: string;
    }
  >;
  enforce_google_review_policy: boolean;
  default_currency: string;
  default_country: string;
  last_validated_at?: string | null;
  validation_summary?: {
    total_checked: number;
    valid_count: number;
    warning_count: number;
    error_count: number;
    items: SchemaAuditUrlReport[];
  } | null;
  updated_at?: string | null;
}

export const ALL_SCHEMA_PAGE_TYPES: Array<{
  key: SeoSchemaPageType;
  label: string;
  description: string;
  gscGroup: "Shopping" | "Enhancements" | "Core Search";
  primarySchema: string;
}> = [
  {
    key: "home",
    label: "Homepage & Site Identity",
    description: "Organization, WebSite, WebPage, and Sitelinks SearchAction.",
    gscGroup: "Core Search",
    primarySchema: "Organization / WebSite",
  },
  {
    key: "business",
    label: "Business Storefronts",
    description: "Category-mapped LocalBusiness subtypes (Restaurant, Hotel, Hospital, School, etc.).",
    gscGroup: "Core Search",
    primarySchema: "LocalBusiness (Subtyped)",
  },
  {
    key: "product",
    label: "Product Detail Pages",
    description: "Product, Offer, Brand, Seller, Shipping, Return Policy, and approved Reviews.",
    gscGroup: "Shopping",
    primarySchema: "Product / Offer",
  },
  {
    key: "service",
    label: "Service Detail Pages",
    description: "Service, Offer pricing, areaServed, and provider LocalBusiness/Person.",
    gscGroup: "Core Search",
    primarySchema: "Service / Offer",
  },
  {
    key: "room",
    label: "Hotel & Room Stays",
    description: "Hotel, LodgingBusiness, HotelRoom, Occupancy, Amenities, and Nightly Offer.",
    gscGroup: "Core Search",
    primarySchema: "Hotel / HotelRoom",
  },
  {
    key: "property",
    label: "Property & Accommodation",
    description: "VacationRental, Apartment, House, Hostel, or RealEstateListing with floorSize & geo.",
    gscGroup: "Core Search",
    primarySchema: "Accommodation / RealEstateListing",
  },
  {
    key: "event",
    label: "Events & Expos",
    description: "Event / BusinessEvent / EducationEvent / MusicEvent / SportsEvent with venue & offers.",
    gscGroup: "Enhancements",
    primarySchema: "Event",
  },
  {
    key: "course",
    label: "Courses & Programs",
    description: "Course, CourseInstance, EducationalOrganization provider, and verified ratings.",
    gscGroup: "Core Search",
    primarySchema: "Course",
  },
  {
    key: "job",
    label: "Job Postings",
    description: "JobPosting with hiringOrganization, employmentType, remote mode, and salary.",
    gscGroup: "Enhancements",
    primarySchema: "JobPosting",
  },
  {
    key: "article",
    label: "Blogs & Articles",
    description: "BlogPosting / Article / NewsArticle and optional VideoObject when video is embedded.",
    gscGroup: "Enhancements",
    primarySchema: "BlogPosting / Article",
  },
  {
    key: "dish",
    label: "Dishes & Food Menu",
    description: "MenuItem with NutritionInformation, FoodEstablishment, and Offer pricing.",
    gscGroup: "Core Search",
    primarySchema: "MenuItem",
  },
  {
    key: "vehicle",
    label: "Vehicles & Dealers",
    description: "Vehicle / Car with modelDate, color, mileageFromOdometer, and Offer.",
    gscGroup: "Core Search",
    primarySchema: "Vehicle / Car",
  },
  {
    key: "professional",
    label: "Professional Profiles",
    description: "ProfilePage + Person with jobTitle, worksFor, knowsAbout, and location.",
    gscGroup: "Core Search",
    primarySchema: "ProfilePage / Person",
  },
  {
    key: "location",
    label: "Location SEO Directories",
    description: "CollectionPage + Place / PostalAddress + ItemList + BreadcrumbList.",
    gscGroup: "Enhancements",
    primarySchema: "CollectionPage / Place",
  },
  {
    key: "category",
    label: "Category Discovery Pages",
    description: "CollectionPage + BreadcrumbList for vertical and category hubs.",
    gscGroup: "Enhancements",
    primarySchema: "CollectionPage / BreadcrumbList",
  },
  {
    key: "faq",
    label: "FAQ & Help Pages",
    description: "FAQPage with Question and acceptedAnswer Question/Answer pairs.",
    gscGroup: "Enhancements",
    primarySchema: "FAQPage",
  },
  {
    key: "about",
    label: "About Us Pages",
    description: "AboutPage linked to primary Organization entity.",
    gscGroup: "Core Search",
    primarySchema: "AboutPage",
  },
  {
    key: "contact",
    label: "Contact Pages",
    description: "ContactPage with ContactPoint telephone and email.",
    gscGroup: "Core Search",
    primarySchema: "ContactPage",
  },
];
