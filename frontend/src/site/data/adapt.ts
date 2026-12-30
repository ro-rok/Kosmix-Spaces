/**
 * Turns public API records into the shape the pages read. The rule throughout: show what the
 * record says, say when it says nothing, and never turn a gap into a claim.
 */
import { fileKey, register } from "./photos";
import type { ApiListing, ApiOffering, ApiPhoto, Conflict, SiteListing, SiteOffering, SitePhoto } from "./types";

export const TYPE_ORDER = ["private-offices", "dedicated-desks", "hot-desks", "meeting-rooms", "event-spaces"];
export const OFFER_LABEL: Record<string, string> = {
  "private-offices": "Private cabins",
  "dedicated-desks": "Dedicated desks",
  "hot-desks": "Hot desks",
  "meeting-rooms": "Meeting rooms",
  "event-spaces": "Event spaces",
};

/** Maximum the listing form pre-fills for each offering (see lib/offerings.ts). */
const FORM_DEFAULT_MAX: Record<string, number> = {
  "private-offices": 20,
  "dedicated-desks": 50,
  "hot-desks": 100,
  "meeting-rooms": 12,
  "event-spaces": 200,
};

const AMENITY: Record<string, string> = {
  "Onsite Staff": "On-site staff",
  "Tea/Coffee": "Tea and coffee",
  "Printer/Scanner": "Printer and scanner",
  "High-speed WiFi": "Wi-Fi",
  "Phone Booth": "Phone booth",
  "Conference Room": "Conference room",
  "Natural Light": "Natural light",
  "Power Backup": "Power backup",
  "Lift Access": "Lift",
  "Mail Handling": "Mail handling",
  "CCTV Cameras": "CCTV",
  "Air Conditioning": "Air conditioning",
  "Cleaning Services": "Cleaning",
  "Lounge Area": "Lounge",
  "Outdoor Seating": "Outdoor seating",
};

const tidy = (text?: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

/** The path a listing lives at: stored slugs look like "/listing/operator/area/name". */
export const listingId = (slug: string) => slug.replace(/^\/+/, "").replace(/^listing\//, "");

/**
 * The public policy is to show localities, not addresses, but some locality fields hold a building
 * address. Keep the sector if there is one, otherwise show nothing.
 */
export function safeLocality(locality?: string, city?: string): string {
  let text = tidy(locality);
  if (!text) return "";
  if (city) text = text.replace(new RegExp(`,\\s*${city.replace(/[^a-z ]/gi, "")}\\b.*$`, "i"), "");
  const sector = text.match(/\bsec(?:tor)?\b\.?\s*-?\s*(\d+[a-z]?)\b/i);
  const looksLikeAddress = /\b(floor|plot|tower|buil?ding|buiding|unit)\b|\b\d{6}\b|near .*station/i.test(text);
  if (looksLikeAddress) return sector ? `Sector ${sector[1]}` : "";
  if (sector && sector[0].length === text.length) return `Sector ${sector[1]}`;
  return text.replace(/\bExt\.?(?=\s)/i, "Extension");
}

const UNKNOWN_OPEN = 1e9;
const UNKNOWN_CLOSE = -1;

function minutes(text: string): number | null {
  const match = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (!match) return null;
  return ((Number(match[1]) % 12) + (match[3].toLowerCase() === "pm" ? 12 : 0)) * 60 + Number(match[2] ?? 0);
}

export function accessHours(record: Pick<ApiListing, "accessHours" | "twentyFourSevenAccess">) {
  if (record.twentyFourSevenAccess) return { hours: "24 hours, every day", open: 0, close: 1440, allDay: true };
  const raw = tidy(record.accessHours);
  if (!raw) return { hours: "Not published", open: UNKNOWN_OPEN, close: UNKNOWN_CLOSE, allDay: false };
  if (/24\s*(hours|hrs|[x×*/]\s*[67])/i.test(raw)) {
    const sixDays = /[x×*/]\s*6/i.test(raw);
    return { hours: sixDays ? "24 hours, six days a week" : "24 hours", open: 0, close: 1440, allDay: true };
  }
  const hours = raw
    .replace(/\s*[-–]\s*/, " to ")
    .replace(/\b0(\d)/g, (m, d, i, s) => (s[i - 1] === ":" ? m : d))
    .replace(/AM\b/gi, "am")
    .replace(/PM\b/gi, "pm");
  const [from, to] = hours.split(/ to /i);
  return { hours, open: minutes(from ?? "") ?? UNKNOWN_OPEN, close: minutes(to ?? "") ?? UNKNOWN_CLOSE, allDay: false };
}

function offering(type: string, record: ApiOffering): SiteOffering {
  const c = record.capacity ?? {};
  const max = c.max ?? c.maxSeats ?? c.seats ?? c.capacity ?? null;
  const min = max === null ? null : (c.min ?? c.minSeats ?? c.seats ?? c.capacity ?? 1);
  const start = record.startingPrice || null;
  const units: Record<string, string> = { month: "month", day: "day", hr: "hour" };
  return {
    type,
    label: OFFER_LABEL[type] ?? type,
    min,
    max,
    isFormDefault: min === 1 && max === FORM_DEFAULT_MAX[type],
    start,
    unit: start ? (units[record.unit ?? ""] ?? null) : null,
    features: (record.features ?? []).map(tidy).filter(Boolean),
  };
}

const asPhoto = (photo: ApiPhoto | string): ApiPhoto => (typeof photo === "string" ? { url: photo } : photo);

/** Each picture once: the same address, or the same byte count and pixel size, is the same file. */
export function distinctPhotos(record: Pick<ApiListing, "heroPhotos" | "offerings">): SitePhoto[] {
  const photos: SitePhoto[] = [];
  const seen = new Map<string, SitePhoto>();
  const add = (input: ApiPhoto | string, type: string) => {
    const photo = asPhoto(input);
    if (!photo?.url) return;
    const signature = photo.bytes && photo.width && photo.height ? `${photo.bytes}:${photo.width}x${photo.height}` : null;
    let entry = seen.get(photo.url) ?? (signature ? seen.get(signature) : undefined);
    if (!entry) {
      entry = { f: fileKey(photo.url), url: photo.url, type, w: photo.width || 1500, h: photo.height || 1000, also: [] };
      if (photos.some((p) => p.f === entry!.f)) entry.f = photo.url;
      photos.push(entry);
    } else if (entry.type === "property") {
      entry.type = type;
    } else if (type !== "property" && entry.type !== type && !entry.also.includes(type)) {
      entry.also.push(type);
    }
    seen.set(photo.url, entry);
    if (signature) seen.set(signature, entry);
  };
  record.heroPhotos?.forEach((photo) => add(photo, "property"));
  for (const type of TYPE_ORDER) {
    const found = record.offerings?.[type];
    if (found?.enabled) found.photos?.forEach((photo) => add(photo, type));
  }
  return photos;
}

export function adaptListing(record: ApiListing, index = 0): SiteListing {
  const { hours, open, close, allDay } = accessHours(record);
  const amenitiesRaw = record.amenities ?? [];
  const parkingField =
    typeof record.parking === "string" ? !["", "NONE", "NO"].includes(record.parking.toUpperCase()) : Boolean(record.parking);
  const offerings = TYPE_ORDER.flatMap((type) => {
    const found = record.offerings?.[type];
    return found?.enabled ? [offering(type, found)] : [];
  });
  const copy = Object.values(record.offerings ?? {}).map((o) => o?.description ?? "").join(" ");

  const conflicts: Conflict[] = [];
  if (amenitiesRaw.includes("Parking") && !parkingField)
    conflicts.push({ k: "parking", t: "Parking", d: "The amenity list includes parking, but the record's parking field says none.", q: "Is parking available for our team, and is it charged?" });
  if (amenitiesRaw.includes("Power Backup") && !record.powerBackup)
    conflicts.push({ k: "power", t: "Power backup", d: "Listed as an amenity, but not confirmed in the record's power field.", q: "Does power backup cover our cabin, the internet and air conditioning?" });
  if (!allDay && /24\s*\/\s*7/.test(copy))
    conflicts.push({ k: "hours", t: "Access hours", d: `Desk copy mentions 24/7 access, but listed hours are ${hours.toLowerCase()}.`, q: "What are the real access hours for our team, including late evenings?" });

  const photos = distinctPhotos(record);
  photos.forEach((photo) => register(photo.f, photo.url, photo.type));

  const rules = Array.isArray(record.houseRules) ? record.houseRules : tidy(record.houseRules) ? [tidy(record.houseRules)] : [];
  const metroNote = tidy(record.metroDetails || record.metroNote);

  return {
    id: listingId(record.slug),
    slug: record.slug,
    path: `/spaces${record.slug}`,
    listingId: record.listingId,
    n: index + 1,
    name: tidy(record.displayName),
    city: tidy(record.city),
    locality: safeLocality(record.locality, record.city) || tidy(record.city),
    overview: (record.overview ?? "").trim(),
    hours,
    open,
    close,
    weekend: Boolean(record.weekendAccess) || (allDay && !/six days/.test(hours)),
    metro: Boolean(record.nearMetro),
    metroNote: /^near metro station$/i.test(metroNote) ? "" : metroNote,
    parking: parkingField,
    power: Boolean(record.powerBackup),
    internet: record.internetSpeedMbps || null,
    rules: rules.map(tidy).filter(Boolean),
    gst: Boolean(record.gstInvoiceAvailable),
    unavailable: record.availabilityStatus === "unavailable",
    amenities: [...new Set(amenitiesRaw.map((a) => AMENITY[a] ?? tidy(a)).filter((a) => a && a !== "Near Metro Station"))],
    offerings,
    photos,
    conflicts,
    managed: /managed/i.test(`${record.overview ?? ""} ${copy}`),
    updated: (record.updatedAt ?? "").slice(0, 10),
    markedVerified: record.verificationStatus === "APPROVED_VERIFIED",
    exactAddress: tidy(record.exactAddress),
    coords: record.approximateCoordinates ?? null,
    seo: record.seoMetadata,
    twin: null,
  };
}

export function adaptListings(records: ApiListing[]): SiteListing[] {
  const list = records.map(adaptListing);
  const seen = new Map<string, number>();
  list.forEach((l) => seen.set(`${l.name}|${l.locality}`, (seen.get(`${l.name}|${l.locality}`) ?? 0) + 1));
  list.forEach((l) => {
    if (seen.get(`${l.name}|${l.locality}`)! > 1)
      l.twin = "Two public records share this name and locality. Ask whether they are separate centres.";
  });
  return list;
}
