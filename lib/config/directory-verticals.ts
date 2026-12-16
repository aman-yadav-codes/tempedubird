export type VerticalDirectoryMeta = {
  key: string;
  label: string;
  order: number;
};

export const DIRECTORY_VERTICALS: VerticalDirectoryMeta[] = [
  { key: "business", label: "Businesses", order: 1 },
  { key: "product", label: "Products", order: 2 },
  { key: "service", label: "Services", order: 3 },
  { key: "professional", label: "Professionals", order: 4 },
  { key: "course", label: "Courses", order: 5 },
  { key: "job", label: "Jobs", order: 6 },
  { key: "property", label: "Property", order: 7 },
  { key: "vehicle", label: "Vehicles / Cars", order: 8 },
  { key: "event", label: "Events", order: 9 },
  { key: "dish", label: "Dishes & Restaurants", order: 10 },
  { key: "room", label: "Rooms & Stays", order: 11 },
  { key: "financial", label: "Finance", order: 12 },
  { key: "places", label: "Places to Visit", order: 13 },
];

