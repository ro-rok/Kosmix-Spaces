/**
 * The two things a visitor can send. Both are requests: an enquiry reaches the team,
 * a visit request waits until the workspace and the team confirm it.
 */
import { api, ApiError } from "@/lib/api";

export interface Person {
  name: string;
  phone: string;
  email?: string;
  company?: string;
}

/** Accepts the usual ways of writing an Indian mobile or landline number, and international ones. */
export function phoneError(phone: string): string {
  const text = phone.trim();
  if (!text) return "Enter a phone number so the team can reply.";
  const digits = text.replace(/\D/g, "");
  return /^\+?[\d\s().-]+$/.test(text) && digits.length >= 10 && digits.length <= 13 && text.length <= 30
    ? ""
    : "Enter a phone number with 10 to 13 digits.";
}

export function emailError(email: string): string {
  const text = email.trim();
  return !text || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text) ? "" : "Enter an email address, like name@company.com, or leave this empty.";
}

export const nameError = (name: string) =>
  !name.trim() ? "Enter your name." : name.trim().length > 120 ? "Use 120 characters or fewer." : "";

/** A contact-page message has no team size: send none rather than guessing the smallest. */
export const teamBand = (team: number) =>
  !(team > 0) ? undefined : team <= 5 ? "1-5" : team <= 15 ? "6-15" : team <= 30 ? "16-30" : team <= 50 ? "31-50" : "50+";

export function budgetBand(perSeat: number | ""): string {
  if (!perSeat) return "";
  return perSeat <= 10_000 ? "5k-10k" : perSeat <= 20_000 ? "10k-20k" : perSeat <= 40_000 ? "20k-40k" : perSeat <= 80_000 ? "40k-80k" : "80k+";
}

export const spaceType = (type: string) =>
  ({ "dedicated-desks": "dedicated-desk", "private-offices": "private-cabin", managed: "managed-office", "meeting-rooms": "meeting-room" })[type] ?? type;

export interface EnquiryInput extends Person {
  localities: string[];
  team: number;
  budget: number | "";
  type: string;
  moveIn: string;
  also: string[];
  nearMetro: boolean;
  notes: string;
  listingSlug?: string;
}

export function enquiryBody(input: EnquiryInput) {
  return {
    name: input.name.trim(),
    phone: input.phone.trim(),
    email: input.email?.trim() || undefined,
    company: input.company?.trim() || undefined,
    preferredLocalities: input.localities.filter(Boolean),
    teamSizeBand: teamBand(input.team),
    budgetBandId: budgetBand(input.budget) || undefined,
    spaceType: spaceType(input.type) || undefined,
    moveInTimeframe: input.moveIn || undefined,
    meetingRoomsAddon: input.also.includes("meeting rooms as an add-on"),
    gstInvoiceRequired: input.also.includes("a GST invoice"),
    parkingNeeded: input.also.includes("parking"),
    powerBackupRequired: input.also.includes("power backup"),
    nearMetroPreferred: input.nearMetro,
    notes: input.notes.trim().slice(0, 5000) || undefined,
    source: "website",
    listingSlug: input.listingSlug,
  };
}

export const sendEnquiry = (input: EnquiryInput) => api.public.createLead(enquiryBody(input));

export interface Slot {
  /** YYYY-MM-DD, as typed: never converted through UTC. */
  date: string;
  timeWindow: string;
}

export interface VisitInput extends Person {
  listingId: string;
  slots: Slot[];
  visitors: number;
}

export function visitBody(input: VisitInput) {
  return {
    name: input.name.trim(),
    phone: input.phone.trim(),
    email: input.email?.trim() || undefined,
    listingIds: [input.listingId],
    preferredSlots: input.slots
      .filter((slot) => /^\d{4}-\d{2}-\d{2}$/.test(slot.date))
      .map((slot) => ({ date: slot.date, timeWindow: slot.timeWindow || "Any time" })),
    visitorCount: Math.min(500, Math.max(1, Math.round(input.visitors) || 1)),
  };
}

export const sendVisit = (input: VisitInput) => api.public.createSiteVisit(visitBody(input));

/** What to tell the visitor when a request is not accepted. Their form is left as it was. */
export function sendError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return "This did not reach us. Check your connection and send again.";
    if (error.status === 404) return "This office is no longer listed, so a visit cannot be requested for it.";
    if (error.status === 422) return "Some details were not accepted. Check the dates, phone and email, then send again.";
    // The server says how long the wait is
    if (error.status === 429) return `${error.message} Your details are still here.`;
  }
  return "Something went wrong on our side. Your details are still here, so you can send again.";
}
