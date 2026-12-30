/** A listing as the public API returns it (backend `PublicListing`). */
export interface ApiPhoto {
  url: string;
  width?: number;
  height?: number;
  bytes?: number;
}

export interface ApiOffering {
  type?: string;
  title?: string;
  description?: string;
  features?: string[];
  enabled?: boolean;
  startingPrice?: number | null;
  unit?: string | null;
  photos?: Array<ApiPhoto | string>;
  capacity?: { min?: number; max?: number; minSeats?: number; maxSeats?: number; seats?: number; capacity?: number } | null;
}

export interface ApiListing {
  listingId: string;
  slug: string;
  displayName: string;
  overview?: string;
  locality?: string;
  city?: string;
  exactAddress?: string | null;
  approximateCoordinates?: { lat: number; lng: number } | null;
  nearMetro?: boolean;
  metroNote?: string | null;
  metroDetails?: string | null;
  accessHours?: string | null;
  weekendAccess?: boolean;
  twentyFourSevenAccess?: boolean;
  parking?: boolean | string | null;
  parkingNotes?: string | null;
  powerBackup?: boolean;
  internetSpeedMbps?: number | null;
  houseRules?: string | string[] | null;
  amenities?: string[];
  offerings?: Record<string, ApiOffering>;
  heroPhotos?: Array<ApiPhoto | string>;
  availabilityStatus?: string | null;
  gstInvoiceAvailable?: boolean;
  verificationStatus?: string;
  createdAt?: string;
  updatedAt?: string;
  seoMetadata?: { metaTitle?: string; metaDescription?: string; keywords?: string[]; canonicalUrl?: string; ogImage?: string; ogTitle?: string; ogDescription?: string } | null;
}

export interface SitePhoto {
  /** Stable key: the stored file's name, the same at any delivered size. */
  f: string;
  url: string;
  type: string;
  w: number;
  h: number;
  /** Other offering types the same picture was filed under. */
  also: string[];
}

export interface SiteOffering {
  type: string;
  label: string;
  min: number | null;
  max: number | null;
  /** The record holds exactly what the listing form pre-fills, so it may never have been checked. */
  isFormDefault: boolean;
  start: number | null;
  unit: string | null;
  features: string[];
}

export interface Conflict {
  k: string;
  t: string;
  d: string;
  q: string;
}

export interface SiteListing {
  /** Path under /spaces, e.g. "operator/area/name". */
  id: string;
  /** The slug exactly as the API stores it. */
  slug: string;
  /** The public address, the same one the site has always used. */
  path: string;
  listingId: string;
  n: number;
  name: string;
  city: string;
  locality: string;
  overview: string;
  hours: string;
  /** Minutes after midnight. Unknown hours never satisfy "opens early" or "closes late". */
  open: number;
  close: number;
  weekend: boolean;
  metro: boolean;
  metroNote: string;
  parking: boolean;
  power: boolean;
  internet: number | null;
  rules: string[];
  gst: boolean;
  unavailable: boolean;
  amenities: string[];
  offerings: SiteOffering[];
  photos: SitePhoto[];
  conflicts: Conflict[];
  managed: boolean;
  updated: string;
  markedVerified: boolean;
  exactAddress: string;
  coords: { lat: number; lng: number } | null;
  seo: ApiListing["seoMetadata"];
  twin: string | null;
}

export interface PhotoMeta {
  kind: string;
  cap: string;
  x: number;
  y: number;
  flag?: string;
  code?: string;
  lead?: boolean;
}
