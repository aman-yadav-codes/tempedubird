export interface BusinessListingsBundle {
  products: any[];
  services: any[];
  professionals: any[];
  courses: any[];
  jobs: any[];
  packages?: any[];
  properties: any[];
  vehicles: any[];
  events: any[];
  dishes: any[];
  rooms: any[];
  places?: any[];
  finance?: any[];
}

/**
 * Preserves all vertical items that a business account has explicitly added,
 * so every added product, service, professional, job, vehicle, course, event,
 * finance service, dish, room, place to visit, and property renders on its storefront.
 */
export function filterListingsByBusinessCategory(_business: any, raw: BusinessListingsBundle): BusinessListingsBundle {
  return raw;
}
