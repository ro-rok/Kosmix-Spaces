/**
 * The partner area's only route to the server. It turns the API's records into what the pages show,
 * keeps unsent work on this device under the signed-in account, and checks a form before it is sent.
 */
import { ApiError, api } from "@/lib/api";
import { trackPartnerListingSubmitted } from "@/lib/analytics";

export type Status = "DRAFT" | "PENDING" | "NEEDS_INFO" | "APPROVED" | "REJECTED";

export interface Photo {
  url: string;
  publicId: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
}

export interface Offering {
  enabled: boolean;
  title: string;
  description: string;
  startingPrice: number | "";
  priceUnit: string;
  capacity: { min: number | ""; max: number | "" };
  features: string[];
  photos: Photo[];
}

export interface ListingForm {
  displayName: string;
  city: string;
  locality: string;
  overview: string;
  amenities: string[];
  accessHours: string;
  weekendAccess: boolean;
  heroPhotos: Photo[];
  offerings: Record<string, Offering>;
}

export interface PartnerListing extends ListingForm {
  listingId: string;
  status: Status;
  /** A message the team wrote for the partner. */
  teamNote: string;
  /** True when an approved listing was edited and is waiting to be approved again. */
  reEdited: boolean;
  availabilityStatus: string;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  viewCount: number;
}

/** A record as the API sends it; the client library does not type these. */
type Raw = Record<string, unknown>;
type ServerRecord = Raw & {
  listingId: string;
  verificationStatus: string;
  adminNotes?: string | null;
  offerings?: Record<string, ServerOffering>;
} & Partial<Omit<ListingForm, "offerings">> & {
    availabilityStatus?: string;
    isPublished?: boolean;
    createdAt?: string;
    updatedAt?: string;
    viewCount?: number;
  };
type ServerOffering = Partial<Omit<Offering, "priceUnit">> & { unit?: string | null };

const NOTICE = "kosmix_partner_notice";
export const takeNotice = () => {
  const text = sessionStorage.getItem(NOTICE) ?? "";
  sessionStorage.removeItem(NOTICE);
  return text;
};

/** A session the server no longer accepts ends here, whichever request found out. */
async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    const expired = error instanceof ApiError && error.status === 401;
    const closed = error instanceof ApiError && error.status === 403 && /can no longer be used/i.test(error.message);
    if (expired || closed) {
      sessionStorage.setItem(NOTICE, closed ? (error as ApiError).message : "You have been signed out. Sign in to carry on.");
      localStorage.removeItem("kosmix_auth_token");
      localStorage.removeItem("kosmix_user_type");
      window.location.assign("/partner/login");
    }
    throw error;
  }
}

const statusOf = (value: string): Status =>
  value === "APPROVED" || value === "APPROVED_VERIFIED"
    ? "APPROVED"
    : value === "NEEDS_INFO" || value === "REJECTED"
      ? value
      : "PENDING";

const offeringFrom = (o: ServerOffering): Offering => ({
  enabled: !!o.enabled,
  title: o.title ?? "",
  description: o.description ?? "",
  startingPrice: o.startingPrice || "",
  priceUnit: o.unit && o.unit !== "NA" ? o.unit : "month",
  capacity: { min: o.capacity?.min || "", max: o.capacity?.max || "" },
  features: o.features ?? [],
  photos: o.photos ?? [],
});

export function fromServer(r: ServerRecord): PartnerListing {
  const status = statusOf(r.verificationStatus);
  const note = r.adminNotes ?? "";
  // The server writes its own note when an approved listing is edited. It is not a message from the team.
  const automatic = note.startsWith("Listing edited by partner on");
  return {
    listingId: r.listingId,
    displayName: r.displayName ?? "",
    city: r.city ?? "",
    locality: r.locality ?? "",
    overview: r.overview ?? "",
    amenities: r.amenities ?? [],
    accessHours: r.accessHours ?? "",
    weekendAccess: !!r.weekendAccess,
    heroPhotos: r.heroPhotos ?? [],
    offerings: Object.fromEntries(Object.entries(r.offerings ?? {}).map(([k, o]) => [k, offeringFrom(o)])),
    status,
    teamNote: !automatic && (status === "NEEDS_INFO" || status === "REJECTED") ? note : "",
    reEdited: automatic && status === "PENDING",
    availabilityStatus: r.availabilityStatus ?? "available",
    isPublished: !!r.isPublished,
    createdAt: r.createdAt ?? "",
    updatedAt: r.updatedAt ?? "",
    viewCount: r.viewCount ?? 0,
  };
}

export async function getListings(): Promise<PartnerListing[]> {
  const all: ServerRecord[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const response = (await call(() => api.partner.getListings({ page, pageSize: 100 }))) as unknown as { items: ServerRecord[]; total: number };
    all.push(...response.items);
    if (response.items.length === 0 || all.length >= response.total) break;
  }
  return all.map(fromServer);
}

export const getListing = async (id: string) => fromServer((await call(() => api.partner.getListing(id))) as ServerRecord);

export const setAvailability = (id: string, status: "available" | "unavailable") =>
  call(() => api.partner.updateAvailability(id, status));

/* ---------- photographs ---------- */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];
export const PHOTO_MB = 15;

export async function uploadPhoto(file: File, type: string): Promise<Photo> {
  if (!PHOTO_TYPES.includes(file.type)) throw new ApiError(400, `${file.name}: use a JPEG, PNG, WebP or HEIC photograph.`);
  if (file.size > PHOTO_MB * 1024 * 1024) throw new ApiError(400, `${file.name} is larger than ${PHOTO_MB} MB.`);
  const response = await call(() => api.partner.uploadPhoto(file, type));
  return response.photo;
}

/** For a photograph that was uploaded but never saved to a listing. */
export const discardUpload = (publicId: string) => call(() => api.partner.deletePhoto(publicId)).catch(() => undefined);

export const allPhotos = (form: Pick<ListingForm, "heroPhotos" | "offerings">): Photo[] => [
  ...new Map(
    [...form.heroPhotos, ...Object.values(form.offerings).flatMap((o) => o.photos)].map((p) => [p.publicId, p]),
  ).values(),
];

/* ---------- the form ---------- */
export const blankForm = (): ListingForm => ({
  displayName: "",
  city: "",
  locality: "",
  overview: "",
  amenities: [],
  accessHours: "9 AM - 9 PM",
  weekendAccess: false,
  heroPhotos: [],
  offerings: {},
});

export const formFrom = (listing: PartnerListing): ListingForm => {
  const blank = blankForm();
  return Object.fromEntries(Object.keys(blank).map((k) => [k, listing[k as keyof ListingForm]])) as unknown as ListingForm;
};

export function checkListing(form: ListingForm, overviewLimit = 500): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.displayName.trim()) problems.displayName = "Enter the workspace name.";
  if (!form.city) problems.city = "Choose a city.";
  if (!form.locality.trim()) problems.locality = "Choose a locality, or add your own.";
  const length = form.overview.trim().length;
  if (length < 10) problems.overview = "Write at least 10 characters.";
  if (length > overviewLimit) problems.overview = `Shorten this to ${overviewLimit} characters. It is ${length} now.`;
  if (!form.amenities.length) problems.amenities = "Choose at least one amenity.";
  const on = Object.entries(form.offerings).filter(([, o]) => o.enabled);
  if (!on.length) problems.offerings = "Turn on at least one way to work here.";
  for (const [type, o] of on) {
    const min = Number(o.capacity.min) || 0;
    const max = Number(o.capacity.max) || 0;
    if (!o.title.trim()) problems[`${type}.title`] = "Give this a name.";
    if (!min || !max) problems[`${type}.min`] = "Enter the smallest and largest group.";
    else if (min > max) problems[`${type}.min`] = "The smallest group cannot be larger than the largest.";
    if (!o.photos.length) problems[`${type}.photos`] = "Add at least one photograph.";
  }
  return problems;
}

const STEP_ONE = ["displayName", "city", "locality", "overview", "amenities"];
export const stepOf = (key: string) => (STEP_ONE.includes(key) ? 1 : 2);

const offeringBody = (o: Offering) => ({
  title: o.title.trim(),
  description: o.description.trim(),
  features: o.features,
  enabled: o.enabled,
  startingPrice: o.startingPrice === "" ? "" : Number(o.startingPrice),
  unit: o.priceUnit,
  capacity: { min: Number(o.capacity.min) || 1, max: Number(o.capacity.max) || Number(o.capacity.min) || 1 },
  photos: o.photos.map(({ url, publicId, width, height, bytes, format }) => ({ url, publicId, width, height, bytes, format })),
});

const basics = (form: ListingForm) => ({
  displayName: form.displayName.trim(),
  overview: form.overview.trim(),
  city: form.city,
  locality: form.locality.trim(),
  amenities: form.amenities,
  accessHours: form.accessHours,
  weekendAccess: form.weekendAccess,
});

/** A new listing goes to the team in one request: everything is saved or nothing is. */
export async function submitNew(form: ListingForm): Promise<string> {
  const enabled = Object.entries(form.offerings).filter(([, o]) => o.enabled);
  const has = (amenity: string) => form.amenities.includes(amenity);
  const response = await call(() =>
    api.partner.submitListing({
      ...basics(form),
      nearMetro: has("Near Metro Station"),
      parking: has("Parking") ? "Yes" : "NONE",
      powerBackup: has("Power Backup"),
      heroPhotos: form.heroPhotos,
      offerings: Object.fromEntries(enabled.map(([k, o]) => [k, offeringBody(o)])),
    }),
  );
  trackPartnerListingSubmitted(response.listingId, enabled.map(([k]) => k).join(","));
  return response.listingId;
}

/**
 * Saves changes to a listing the server already holds. Photographs taken off an offering are removed
 * first, so their files are deleted too. A listing the team sent back is then submitted again.
 */
export async function saveExisting(original: PartnerListing, form: ListingForm): Promise<void> {
  const id = original.listingId;
  for (const [type, before] of Object.entries(original.offerings)) {
    const after = form.offerings[type];
    if (!after?.enabled) continue;
    const kept = new Set(after.photos.map((p) => p.publicId));
    for (const photo of before.photos.filter((p) => !kept.has(p.publicId))) {
      try {
        await call(() => api.partner.deleteListingPhoto(id, type, photo.publicId));
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error; // already gone
      }
    }
  }
  const offerings = Object.fromEntries(
    Object.entries(form.offerings)
      .filter(([type, o]) => o.enabled || original.offerings[type]?.enabled)
      .map(([type, o]) => [type, o.enabled ? offeringBody(o) : { enabled: false }]),
  );
  // Parking, metro and power are only touched when their tick changed, so stored details survive.
  const changed: Raw = {};
  const flip = (amenity: string, field: string, on: unknown, off: unknown) => {
    const now = form.amenities.includes(amenity);
    if (now !== original.amenities.includes(amenity)) changed[field] = now ? on : off;
  };
  flip("Near Metro Station", "nearMetro", true, false);
  flip("Parking", "parking", "Yes", "NONE");
  flip("Power Backup", "powerBackup", true, false);
  await call(() => api.partner.updateListing(id, { ...basics(form), ...changed, offerings }));
  if (original.status === "NEEDS_INFO" || original.status === "REJECTED") {
    await call(() => api.partner.submitExistingListing(id));
  }
}

export const addLocality = (name: string, city: string) =>
  call(() => api.partner.addLocality({ name: name.trim(), cityId: city.toLowerCase(), metroConnected: false }));

/* ---------- unsent work, on this device, under this account ---------- */
const draftKey = (partnerId: string, id: string) => `kosmix-partner-draft:${partnerId}:${id}`;

export function readDraft(partnerId: string, id: string): ListingForm | null {
  try {
    const value = JSON.parse(localStorage.getItem(draftKey(partnerId, id)) ?? "null");
    return value && typeof value === "object" ? { ...blankForm(), ...value } : null;
  } catch {
    return null;
  }
}

export function writeDraft(partnerId: string, id: string, form: ListingForm | null) {
  try {
    if (form) localStorage.setItem(draftKey(partnerId, id), JSON.stringify(form));
    else localStorage.removeItem(draftKey(partnerId, id));
  } catch {
    /* a full or private store only means the work is not kept */
  }
}

/* ---------- figures ---------- */
export async function getFigures(from: string, to: string) {
  const range = { start: new Date(`${from}T00:00:00`).toISOString(), end: new Date(`${to}T23:59:59`).toISOString() };
  const partner = api.analytics.partner;
  const overview = await call(() => partner.getOverview(range));
  const [series, before, funnel, insights, localities] = await Promise.all([
    call(() => partner.getTimeSeries(range)),
    call(() => partner.getTimeSeries({ start: overview.previousPeriodStart, end: overview.previousPeriodEnd })),
    call(() => partner.getFunnel(range)),
    call(() => partner.getInsights(range)),
    call(() => partner.getTopLocalities({ ...range, limit: 10 })),
  ]);
  return { o: overview, t: series.dataPoints, b: before.dataPoints, f: funnel, i: insights.insights, p: localities };
}
