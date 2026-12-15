import type {
  SchemaBreadcrumbEntry,
  SchemaNode,
  SeoSchemaPageType,
  SeoSchemaSettings,
} from "./types";
import {
  DEFAULT_BRAND_NAME,
  DEFAULT_ORG_LEGAL_NAME,
  DEFAULT_PRODUCTION_SITE_URL,
  toAbsoluteUrl,
} from "./site-config";
import { buildOrganizationSchema } from "./organization";
import { buildWebSiteSchema } from "./website";
import { buildWebPageSchema, type WebPageSchemaSubtype } from "./webpage";
import { buildBreadcrumbListSchema } from "./breadcrumb";
import { buildLocalBusinessSchema } from "./local-business";
import { buildProductSchema } from "./product";
import { buildHotelAndRoomSchema } from "./hotel";
import { buildPropertyOrAccommodationSchema } from "./vacation-rental";
import { buildEventSchema } from "./event";
import { buildArticleSchema } from "./article";
import { buildJobPostingSchema } from "./job-posting";
import { buildCourseSchema } from "./course";
import { buildCollectionAndLocationSchema, buildFaqPageSchema, type CollectionListItem } from "./collection-page";
import {
  buildDishMenuItemSchema,
  buildProfessionalSchema,
  buildServiceSchema,
  buildVehicleSchema,
} from "./verticals";
import type { RawReviewRecord } from "./review";

/**
 * Generates global Schema.org @graph (`Organization` + `WebSite` + `SearchAction`)
 * intended for root layout across the entire site.
 */
export function generateGlobalSiteGraph(input: {
  origin?: string;
  companyProfile?: Record<string, any> | null;
  googleBusinessProfileUrl?: string | null;
}): SchemaNode {
  const origin = (input.origin || DEFAULT_PRODUCTION_SITE_URL).replace(/\/+$/, "");
  const cp = input.companyProfile || null;

  const orgNode = buildOrganizationSchema({
    origin,
    name: cp?.brand_name || cp?.company_name || cp?.name || DEFAULT_ORG_LEGAL_NAME,
    legalName: cp?.legal_name || cp?.company_name || DEFAULT_ORG_LEGAL_NAME,
    description:
      cp?.about ||
      cp?.tagline ||
      "Discover verified local businesses, professionals, courses, products, stays, and services on 143Panda.",
    url: `${origin}/`,
    logoUrl: cp?.logo_url,
    phone: cp?.phone,
    email: cp?.email,
    address: cp
      ? {
          streetAddress: cp.address || cp.headquarters_address,
          addressLocality: cp.locality || cp.city,
          addressRegion: cp.state,
          postalCode: cp.pincode,
          addressCountry: cp.country_code || "IN",
        }
      : undefined,
    socialLinks: cp?.social_links,
    googleBusinessProfileUrl: input.googleBusinessProfileUrl,
    foundingDate: cp?.established_year,
  });

  const siteNode = buildWebSiteSchema({
    origin,
    name: cp?.brand_name || DEFAULT_BRAND_NAME,
    alternateName: cp?.company_name && cp.company_name !== cp?.brand_name ? cp.company_name : undefined,
    description: cp?.tagline || cp?.about,
    publisherId: `${origin}/#organization`,
    enableSearchAction: true,
    searchUrlTemplate: `${origin}/explore?q={search_term_string}`,
  });

  return {
    "@context": "https://schema.org",
    "@graph": [orgNode, siteNode],
  };
}

export type PageSchemaPayload =
  | {
      pageType: "business";
      url: string;
      business: Record<string, any>;
      reviews?: RawReviewRecord[];
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "professional";
      url: string;
      professional: Record<string, any>;
      associatedBusiness?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "product";
      url: string;
      product: Record<string, any>;
      seller?: Record<string, any> | null;
      reviews?: RawReviewRecord[];
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "service";
      url: string;
      service: Record<string, any>;
      provider?: Record<string, any> | null;
      providerType?: "business" | "professional";
      reviews?: RawReviewRecord[];
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "room";
      url: string;
      room: Record<string, any>;
      hotel?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "property";
      url: string;
      property: Record<string, any>;
      owner?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "event";
      url: string;
      event: Record<string, any>;
      owner?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "vehicle";
      url: string;
      vehicle: Record<string, any>;
      owner?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "dish";
      url: string;
      dish: Record<string, any>;
      restaurant?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "job";
      url: string;
      job: Record<string, any>;
      employer?: Record<string, any> | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "course";
      url: string;
      course: Record<string, any>;
      institution?: Record<string, any> | null;
      reviews?: RawReviewRecord[];
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "article";
      url: string;
      article: Record<string, any>;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "location" | "category";
      url: string;
      title: string;
      description?: string | null;
      location?: {
        name: string;
        type?: string | null;
        country?: string | null;
        state?: string | null;
        county?: string | null;
        city?: string | null;
        neighborhood?: string | null;
        postalCode?: string | null;
        latitude?: number | string | null;
        longitude?: number | string | null;
      } | null;
      items?: CollectionListItem[];
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "faq";
      url: string;
      title: string;
      description?: string | null;
      faqs: Array<{ question?: string | null; answer?: string | null }>;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    }
  | {
      pageType: "about" | "contact";
      url: string;
      title: string;
      description?: string | null;
      breadcrumbs?: SchemaBreadcrumbEntry[];
    };

/**
 * Generates complete, deduplicated Schema.org `@graph` JSON-LD for any public route.
 * Automatically integrates BreadcrumbList, WebPage, primary schema entity, and admin controls.
 */
export function generatePageSchemaGraph(
  payload: PageSchemaPayload,
  options?: {
    origin?: string;
    settings?: SeoSchemaSettings | null;
  }
): SchemaNode | null {
  const origin = (options?.origin || DEFAULT_PRODUCTION_SITE_URL).replace(/\/+$/, "");
  const settings = options?.settings;
  const pageType: SeoSchemaPageType = payload.pageType;

  const cleanPath = payload.url.split("?")[0].replace(/\/+$/, "") || "/";
  const urlOverride = settings?.url_overrides?.[cleanPath];

  if (settings?.enabled_page_types?.[pageType] === false || urlOverride?.disabled) {
    return null;
  }

  const absUrl = toAbsoluteUrl(payload.url, origin) || origin;
  const nodes: SchemaNode[] = [];

  // 1. BreadcrumbList
  let breadcrumbId: string | undefined;
  if (payload.breadcrumbs && payload.breadcrumbs.length > 0) {
    const bc = buildBreadcrumbListSchema(payload.breadcrumbs, {
      origin,
      currentPageUrl: absUrl,
    });
    if (bc) {
      breadcrumbId = String(bc["@id"]);
      nodes.push(bc);
    }
  }

  let webPageType: WebPageSchemaSubtype = "WebPage";
  let mainEntityId: string | undefined;
  let entityTitle = "";
  let entityDescription: string | undefined;

  switch (payload.pageType) {
    case "business": {
      const node = buildLocalBusinessSchema({
        business: payload.business,
        reviews: payload.reviews,
        canonicalUrl: absUrl,
        origin,
        categoryOverrides: settings?.category_schema_overrides,
        enforceGoogleReviewPolicy: settings?.enforce_google_review_policy !== false,
        explicitSchemaType: urlOverride?.schema_type || null,
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "professional": {
      webPageType = "ProfilePage";
      const { profilePageNode, personNode } = buildProfessionalSchema({
        professional: payload.professional,
        associatedBusiness: payload.associatedBusiness,
        canonicalUrl: absUrl,
        origin,
      });
      if (breadcrumbId) profilePageNode.breadcrumb = { "@id": breadcrumbId };
      nodes.push(profilePageNode, personNode);
      return { "@context": "https://schema.org", "@graph": nodes };
    }
    case "product": {
      const node = buildProductSchema({
        product: payload.product,
        seller: payload.seller,
        reviews: payload.reviews,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "service": {
      const node = buildServiceSchema({
        service: payload.service,
        provider: payload.provider,
        providerType: payload.providerType,
        reviews: payload.reviews,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "room": {
      const node = buildHotelAndRoomSchema({
        room: payload.room,
        hotel: payload.hotel,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "property": {
      const node = buildPropertyOrAccommodationSchema({
        property: payload.property,
        owner: payload.owner,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "event": {
      const node = buildEventSchema({
        event: payload.event,
        owner: payload.owner,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "vehicle": {
      const node = buildVehicleSchema({
        vehicle: payload.vehicle,
        owner: payload.owner,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "dish": {
      const node = buildDishMenuItemSchema({
        dish: payload.dish,
        restaurant: payload.restaurant,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "job": {
      const node = buildJobPostingSchema({
        job: payload.job,
        employer: payload.employer,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.title || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "course": {
      const node = buildCourseSchema({
        course: payload.course,
        institution: payload.institution,
        reviews: payload.reviews,
        canonicalUrl: absUrl,
        origin,
        defaultCurrency: settings?.default_currency || "INR",
      });
      mainEntityId = String(node["@id"]);
      entityTitle = String(node.name || "");
      entityDescription = node.description as string | undefined;
      nodes.push(node);
      break;
    }
    case "article": {
      const { articleNode, videoNode } = buildArticleSchema({
        article: payload.article,
        canonicalUrl: absUrl,
        origin,
      });
      mainEntityId = String(articleNode["@id"]);
      entityTitle = String(articleNode.headline || "");
      entityDescription = articleNode.description as string | undefined;
      nodes.push(articleNode);
      if (videoNode) nodes.push(videoNode);
      break;
    }
    case "location":
    case "category": {
      const { collectionPage, placeNode, itemListNode } = buildCollectionAndLocationSchema({
        origin,
        url: absUrl,
        title: payload.title,
        description: payload.description,
        breadcrumbId,
        location: payload.location,
        items: payload.items,
      });
      nodes.push(collectionPage);
      if (placeNode) nodes.push(placeNode);
      if (itemListNode) nodes.push(itemListNode);
      return { "@context": "https://schema.org", "@graph": nodes };
    }
    case "faq": {
      const faqNode = buildFaqPageSchema(payload.faqs, absUrl, origin);
      if (faqNode) {
        if (breadcrumbId) faqNode.breadcrumb = { "@id": breadcrumbId };
        nodes.push(faqNode);
      }
      return nodes.length > 0 ? { "@context": "https://schema.org", "@graph": nodes } : null;
    }
    case "about":
    case "contact": {
      webPageType = payload.pageType === "about" ? "AboutPage" : "ContactPage";
      mainEntityId = `${origin}/#organization`;
      entityTitle = payload.title;
      entityDescription = payload.description || undefined;
      break;
    }
  }

  nodes.push(
    buildWebPageSchema({
      origin,
      url: absUrl,
      type: webPageType,
      name: entityTitle,
      description: entityDescription,
      breadcrumbId,
      mainEntityId,
    })
  );

  return {
    "@context": "https://schema.org",
    "@graph": nodes,
  };
}
