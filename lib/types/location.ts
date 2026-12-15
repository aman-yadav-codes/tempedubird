export type LocationType =
  | "country"
  | "state"
  | "county"
  | "city"
  | "town"
  | "neighborhood"
  | "area"
  | "postal_code";

export type LocationScope = "global" | "seo" | "user" | "institution";

export interface Location {
  id: number;
  name: string;
  slug: string;
  type: LocationType;
  parent_id: number | null;
  parent_name: string | null;
  country_code?: string | null;
  country?: string | null;
  country_name?: string | null;
  state?: string | null;
  state_name?: string | null;
  county?: string | null;
  city?: string | null;
  city_name?: string | null;
  neighborhood?: string | null;
  area?: string | null;
  area_name?: string | null;
  postal_code?: string | null;
  pincode?: string | null;
  latitude: string | null;
  longitude: string | null;
  description?: string | null;
  is_active: boolean;
  is_seo_active?: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  canonical_url?: string | null;
  source_name?: string | null;
  source_code?: string | null;
  source_url?: string | null;
  is_deleted: boolean;
  created_at: string;
  location_scope: LocationScope;
}

export interface PostalCodeRecord {
  id: number;
  code: string;
  code_type: "zip" | "pin";
  country_code: string;
  country_name: string;
  state_name?: string | null;
  state_code?: string | null;
  county_or_district?: string | null;
  primary_city?: string | null;
  place_name?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  source_name?: string | null;
  source_code?: string | null;
  description?: string | null;
  is_active: boolean;
  is_seo_active: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  canonical_url?: string | null;
  linked_locations_count?: number;
}

export interface ListLocationsOptions {
  search?: string;
  limit?: number;
  offset?: number;
  scopes?: string[];
  type?: string;
}

export interface CreateLocationData {
  name: string;
  slug: string;
  type: LocationType;
  parent_id?: number | null;
  country_code?: string | null;
  country?: string | null;
  state?: string | null;
  county?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  is_active?: boolean;
  is_seo_active?: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  canonical_url?: string | null;
  source_name?: string | null;
  source_code?: string | null;
  location_scope?: LocationScope;
}
