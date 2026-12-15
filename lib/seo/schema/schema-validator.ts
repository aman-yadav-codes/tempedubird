import type { SchemaNode, SchemaValidationIssue, SchemaValidationResult } from "./types";

const REQUIRED_FIELDS_BY_TYPE: Record<string, string[]> = {
  Organization: ["name", "url"],
  WebSite: ["name", "url"],
  WebPage: ["url"],
  AboutPage: ["url"],
  ContactPage: ["url"],
  CollectionPage: ["url"],
  ProfilePage: ["url", "mainEntity"],
  FAQPage: ["mainEntity"],
  BreadcrumbList: ["itemListElement"],
  LocalBusiness: ["name", "address"],
  Restaurant: ["name", "address"],
  CafeOrCoffeeShop: ["name", "address"],
  Hotel: ["name"],
  LodgingBusiness: ["name"],
  Hostel: ["name"],
  Resort: ["name"],
  BedAndBreakfast: ["name"],
  Campground: ["name"],
  Hospital: ["name"],
  Dentist: ["name"],
  School: ["name"],
  CollegeOrUniversity: ["name"],
  RealEstateAgent: ["name"],
  AutoDealer: ["name"],
  TravelAgency: ["name"],
  SportsActivityLocation: ["name"],
  BeautySalon: ["name"],
  HairSalon: ["name"],
  BankOrCreditUnion: ["name"],
  InsuranceAgency: ["name"],
  VeterinaryCare: ["name"],
  ProfessionalService: ["name"],
  Store: ["name"],
  HotelRoom: ["name"],
  VacationRental: ["identifier", "name", "containsPlace"],
  Apartment: ["name"],
  House: ["name"],
  RealEstateListing: ["name", "url"],
  Product: ["name"],
  Offer: ["price", "priceCurrency", "availability"],
  AggregateOffer: ["lowPrice", "priceCurrency"],
  Service: ["name"],
  Event: ["name", "startDate", "location"],
  BusinessEvent: ["name", "startDate", "location"],
  EducationEvent: ["name", "startDate", "location"],
  MusicEvent: ["name", "startDate", "location"],
  SportsEvent: ["name", "startDate", "location"],
  JobPosting: ["title", "description", "datePosted", "hiringOrganization"],
  Course: ["name", "description", "provider"],
  Article: ["headline", "datePublished", "author"],
  BlogPosting: ["headline", "datePublished", "author"],
  NewsArticle: ["headline", "datePublished", "author"],
  VideoObject: ["name", "description"],
  Person: ["name"],
  Vehicle: ["name"],
  Car: ["name"],
  MenuItem: ["name"],
};

const RECOMMENDED_FIELDS_BY_TYPE: Record<string, string[]> = {
  Organization: ["logo", "contactPoint"],
  Product: ["image", "description", "offers", "brand"],
  LocalBusiness: ["telephone", "image", "url"],
  Restaurant: ["telephone", "image", "openingHoursSpecification"],
  Hotel: ["address", "telephone", "image"],
  VacationRental: ["image", "address", "geo"],
  Event: ["image", "description", "organizer", "offers"],
  JobPosting: ["validThrough", "employmentType", "baseSalary"],
  Course: ["hasCourseInstance", "offers"],
  BlogPosting: ["image", "publisher", "dateModified"],
  VideoObject: ["thumbnailUrl", "uploadDate", "contentUrl"],
};

function hasValue(val: unknown): boolean {
  if (val === undefined || val === null || val === "") return false;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === "object") return Object.keys(val as object).length > 0;
  return true;
}

function validateSingleNode(
  node: SchemaNode,
  errors: SchemaValidationIssue[],
  warnings: SchemaValidationIssue[]
) {
  const typeRaw = node["@type"];
  const typeName = Array.isArray(typeRaw) ? String(typeRaw[0] || "") : String(typeRaw || "");
  if (!typeName) {
    errors.push({
      severity: "error",
      schemaType: "Unknown",
      field: "@type",
      message: "Missing Schema.org @type on JSON-LD entity.",
    });
    return;
  }

  const reqFields = REQUIRED_FIELDS_BY_TYPE[typeName] || [];
  for (const field of reqFields) {
    if (!hasValue(node[field])) {
      errors.push({
        severity: "error",
        schemaType: typeName,
        field,
        message: `Missing required Google property '${field}' on ${typeName}.`,
      });
    }
  }

  const recFields = RECOMMENDED_FIELDS_BY_TYPE[typeName] || [];
  for (const field of recFields) {
    if (!hasValue(node[field])) {
      warnings.push({
        severity: "warning",
        schemaType: typeName,
        field,
        message: `Recommended property '${field}' is missing on ${typeName}.`,
      });
    }
  }

  // Product offer / merchant checks
  if (typeName === "Product") {
    if (!hasValue(node.offers) && !hasValue(node.review) && !hasValue(node.aggregateRating)) {
      errors.push({
        severity: "error",
        schemaType: "Product",
        field: "offers",
        message: "Google requires at least one of 'offers', 'review', or 'aggregateRating' on Product.",
      });
    }
    if (node.offers && typeof node.offers === "object" && !Array.isArray(node.offers)) {
      validateSingleNode(node.offers as SchemaNode, errors, warnings);
    }
  }

  // Breadcrumb validation
  if (typeName === "BreadcrumbList" && Array.isArray(node.itemListElement)) {
    const list = node.itemListElement as Array<Record<string, unknown>>;
    list.forEach((entry, idx) => {
      if (Number(entry.position) !== idx + 1) {
        errors.push({
          severity: "error",
          schemaType: "BreadcrumbList",
          field: `itemListElement[${idx}].position`,
          message: `Invalid breadcrumb position (${entry.position}); expected ${idx + 1}.`,
        });
      }
      if (!hasValue(entry.name)) {
        errors.push({
          severity: "error",
          schemaType: "BreadcrumbList",
          field: `itemListElement[${idx}].name`,
          message: "Breadcrumb ListItem is missing 'name'.",
        });
      }
    });
  }

  // FAQPage validation
  if (typeName === "FAQPage" && Array.isArray(node.mainEntity)) {
    const qs = node.mainEntity as Array<Record<string, unknown>>;
    qs.forEach((q, idx) => {
      if (!hasValue(q.name) || !hasValue((q.acceptedAnswer as any)?.text)) {
        errors.push({
          severity: "error",
          schemaType: "FAQPage",
          field: `mainEntity[${idx}]`,
          message: "FAQ Question must include both 'name' and 'acceptedAnswer.text'.",
        });
      }
    });
  }
}

/**
 * Validates either a single Schema.org JSON-LD object or a `@graph` payload
 * for missing mandatory fields, recommended fields, duplicate `@id`s, and JSON syntax.
 */
export function validateJsonLdPayload(payload: SchemaNode): SchemaValidationResult {
  const errors: SchemaValidationIssue[] = [];
  const warnings: SchemaValidationIssue[] = [];
  const schemaTypes: string[] = [];
  const seenIds = new Set<string>();

  if (!payload || typeof payload !== "object") {
    return {
      valid: false,
      schemaTypes: [],
      errors: [
        {
          severity: "error",
          schemaType: "Document",
          field: "root",
          message: "JSON-LD payload must be a valid object.",
        },
      ],
      warnings: [],
    };
  }

  const nodes: SchemaNode[] = Array.isArray(payload["@graph"])
    ? (payload["@graph"] as SchemaNode[])
    : [payload];

  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const t = Array.isArray(node["@type"])
      ? String(node["@type"][0] || "Unknown")
      : String(node["@type"] || "Unknown");
    schemaTypes.push(t);

    if (typeof node["@id"] === "string" && node["@id"].trim()) {
      const idVal = node["@id"].trim();
      if (seenIds.has(idVal)) {
        errors.push({
          severity: "error",
          schemaType: t,
          field: "@id",
          message: `Duplicate @id '${idVal}' detected within structured data graph.`,
        });
      }
      seenIds.add(idVal);
    }

    validateSingleNode(node, errors, warnings);
  }

  return {
    valid: errors.length === 0,
    schemaTypes: Array.from(new Set(schemaTypes)),
    errors,
    warnings,
  };
}
