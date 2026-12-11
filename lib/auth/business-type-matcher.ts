export type BusinessTypeRef = {
  id: number;
  name: string;
  slug: string;
};

/**
 * Matches a business category name/slug to the canonical institution_types record.
 */
export function matchCategoryToBusinessTypeId(
  catName?: string | null,
  catSlug?: string | null,
  instTypes: BusinessTypeRef[] = [],
): { id: number; name: string } | null {
  const norm = `${catName || ""} ${catSlug || ""}`.toLowerCase();
  if (!norm.trim() || instTypes.length === 0) return null;

  // 1. Automotive & Transport
  if (/\b(automotive|transport|vehicle|vehicles|car|cars|rental|bike|bikes|dealership|cab|fleet|auto|motor)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "automotive-and-transport" || x.name.toLowerCase().includes("automotive"));
    if (t) return t;
  }
  // 2. Real Estate & Construction
  if (/\b(real estate|property|properties|builder|construction|housing|realtor|developer|plots|flat|flats)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "real-estate-and-construction" || x.name.toLowerCase().includes("real estate"));
    if (t) return t;
  }
  // 3. Hospitality & Events
  if (/\b(hospitality|hotel|hotels|resort|resorts|guest house|homestay|hostel|lodge|events|event|banquet|wedding|venue|places to visit)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "hospitality-and-events" || x.name.toLowerCase().includes("hospitality"));
    if (t) return t;
  }
  // 4. Food, Dining & Cafes
  if (/\b(food|dining|cafe|cafes|restaurant|restaurants|bakery|bakeries|catering|eatery|fast food|bar|pub|bistro|dhaba)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "food-dining-and-cafes" || x.name.toLowerCase().includes("food"));
    if (t) return t;
  }
  // 5. IT & Digital Agency
  if (/\b(it|digital|software|agency|tech|technology|web|app|marketing|seo|design|cloud|data|ai|cyber|telecom|electronics)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "it-and-digital-agencies" || x.slug === "it-and-digital-agency" || x.name.toLowerCase().includes("it & digital"));
    if (t) return t;
  }
  // 6. Healthcare & Medical
  if (/\b(health|healthcare|medical|clinic|hospital|dental|pharmacy|doctor|diagnostic|lab|labs|diagnostics|wellness|ayurveda|physio)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "healthcare-and-medical" || x.slug === "healthcare-and-clinic" || x.name.toLowerCase().includes("healthcare"));
    if (t) return t;
  }
  // 7. Salons & Personal Care
  if (/\b(salon|salons|spa|spas|beauty|parlour|barber|personal care)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "salons-and-personal-care" || x.name.toLowerCase().includes("salon"));
    if (t) return t;
  }
  // 8. Fitness & Sports
  if (/\b(fitness|gym|sports|yoga|crossfit)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "fitness-and-sports" || x.name.toLowerCase().includes("fitness"));
    if (t) return t;
  }
  // 9. Retail & Commerce
  if (/\b(retail|shopping|commerce|store|mart|market|shop|grocer|boutique|cloth|fashion)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "retail-and-shopping" || x.slug === "retail-commerce" || x.name.toLowerCase().includes("retail"));
    if (t) return t;
  }
  // 10. Home Services & Maintenance
  if (/\b(home services|maintenance|repair|plumb|electric|cleaning|carpenter|appliance)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "home-services-and-maintenance" || x.name.toLowerCase().includes("home services"));
    if (t) return t;
  }
  // 11. Professional & Financial Services
  if (/\b(professional|financial|finance|tax|legal|law|audit|consult|accounting|advocate|services)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "professional-and-financial-services" || x.slug === "professional-services" || x.name.toLowerCase().includes("professional"));
    if (t) return t;
  }
  // 12. Education & Coaching
  if (/\b(education|coaching|tuition|entrance|competitive)\b/i.test(norm)) {
    const t =
      instTypes.find((x) => x.slug === "education-and-coaching") ||
      instTypes.find((x) => x.slug === "coaching") ||
      instTypes.find((x) => x.name.toLowerCase().includes("coaching") || x.name.toLowerCase().includes("education"));
    if (t) return t;
  }
  // 13. School
  if (/\b(school|k12|cbse|icse|secondary|primary|matric)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "school" || x.name.toLowerCase() === "school");
    if (t) return t;
  }
  // 14. College
  if (/\b(college|degree|undergraduate)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "college" || x.name.toLowerCase() === "college");
    if (t) return t;
  }
  // 15. University
  if (/\b(university|campus)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "university" || x.name.toLowerCase() === "university");
    if (t) return t;
  }
  // 16. Institute
  if (/\b(institute|institution|academy|training)\b/i.test(norm)) {
    const t = instTypes.find((x) => x.slug === "institute" || x.name.toLowerCase() === "institute");
    if (t) return t;
  }

  return null;
}

export type RootBusinessCategoryRef = {
  id: number;
  name: string;
  slug: string;
};

const LEGACY_EDU_TYPE_SLUGS = new Set(["school", "college", "university", "institute", "coaching"]);

/**
 * Resolves the root business category ID matching a canonical business type ID/name/slug
 * when an institution_profiles row has no linked business_profiles.category_id.
 */
export function resolveCategoryForBusinessType(
  businessType: BusinessTypeRef | null | undefined,
  rootCategories: RootBusinessCategoryRef[] = [],
  allTypes: BusinessTypeRef[] = [],
): RootBusinessCategoryRef | null {
  if (!businessType || rootCategories.length === 0) return null;

  const targetTypeId = Number(businessType.id);
  const direct = rootCategories.find(
    (cat) => matchCategoryToBusinessTypeId(cat.name, cat.slug, allTypes.length > 0 ? allTypes : [businessType])?.id === targetTypeId,
  );
  if (direct) return direct;

  if (LEGACY_EDU_TYPE_SLUGS.has((businessType.slug || "").toLowerCase())) {
    const eduType = allTypes.find((t) => t.slug === "education-and-coaching");
    if (eduType) {
      return (
        rootCategories.find(
          (cat) => matchCategoryToBusinessTypeId(cat.name, cat.slug, allTypes)?.id === Number(eduType.id),
        ) ?? null
      );
    }
  }

  return null;
}
