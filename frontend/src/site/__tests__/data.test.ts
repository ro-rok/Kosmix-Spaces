import { describe, expect, it } from "vitest";
import { accessHours, adaptListing, adaptListings, distinctPhotos, listingId, safeLocality } from "../data/adapt";
import { budgetBand, emailError, enquiryBody, phoneError, teamBand, visitBody, type EnquiryInput } from "../data/submit";
import type { ApiListing } from "../data/types";
import { headline } from "../shared/logic.js";

const record = (over: Partial<ApiListing> = {}): ApiListing => ({
  listingId: "1", slug: "/listing/brand/saket/space-1", displayName: "  Test   Space ", locality: "Saket", city: "Delhi",
  offerings: { "private-offices": { enabled: true, startingPrice: 12000, unit: "month", capacity: { min: 2, max: 8 }, photos: ["https://img.test/a.jpg"] } },
  ...over,
});

describe("listing adapter", () => {
  it("keeps the production address of a listing", () => {
    const l = adaptListing(record());
    expect(l.path).toBe("/spaces/listing/brand/saket/space-1");
    expect(l.id).toBe("brand/saket/space-1");
    expect(listingId("/listing/a/b/c")).toBe("a/b/c");
    expect(l.name).toBe("Test Space");
  });

  it("does not invent a price, a capacity or opening hours", () => {
    const l = adaptListing(record({ offerings: { "hot-desks": { enabled: true, startingPrice: 0, unit: "month" } } }));
    expect(l.offerings[0]).toMatchObject({ start: null, unit: null, min: null, max: null });
    expect(l.hours).toBe("Not published");
    expect(l.photos).toEqual([]);
  });

  it("leaves out offerings that are switched off", () => {
    expect(adaptListing(record({ offerings: { "meeting-rooms": { enabled: false } } })).offerings).toEqual([]);
  });

  it("shows a locality, never a building address", () => {
    expect(safeLocality("Plot 12, 3rd Floor, Sector 62, Noida", "Noida")).toBe("Sector 62");
    expect(safeLocality("Tower B, Near Metro Station", "Delhi")).toBe("");
    expect(safeLocality("Saket", "Delhi")).toBe("Saket");
  });

  it("lists each photograph once", () => {
    const photo = { url: "https://img.test/a.jpg", bytes: 10, width: 4, height: 3 };
    const copy = { ...photo, url: "https://img.test/copy.jpg" };
    const found = distinctPhotos({ heroPhotos: [photo], offerings: { "hot-desks": { enabled: true, photos: [photo, copy] } } });
    expect(found).toHaveLength(1);
    expect(found[0].type).toBe("hot-desks");
  });

  it("reads round-the-clock access", () => {
    expect(accessHours({ twentyFourSevenAccess: true }).allDay).toBe(true);
    expect(accessHours({ accessHours: "09:00 AM - 07:00 PM" })).toMatchObject({ hours: "9:00 am to 7:00 pm", open: 540, close: 1140 });
  });

  it("points out two records with the same name and place", () => {
    const [a, b] = adaptListings([record(), record({ listingId: "2", slug: "/listing/brand/saket/space-2" })]);
    expect(a.twin && b.twin).toBeTruthy();
  });
});

const enquiry: EnquiryInput = { name: " Asha ", phone: "98765 43210", email: "", localities: ["", "Saket"], team: 4, budget: 12000, type: "private-offices", moveIn: "", also: [], nearMetro: false, notes: "  " };

describe("enquiry", () => {
  it("sends only what the visitor gave", () => {
    expect(enquiryBody(enquiry)).toMatchObject({ name: "Asha", phone: "98765 43210", email: undefined, preferredLocalities: ["Saket"], teamSizeBand: "1-5", budgetBandId: "10k-20k", spaceType: "private-cabin", notes: undefined, source: "website" });
  });

  it("claims no team size, budget or space type for a plain message", () => {
    const body = enquiryBody({ ...enquiry, team: 0, budget: "", type: "", localities: [] });
    expect(body.teamSizeBand).toBeUndefined();
    expect(body.budgetBandId).toBeUndefined();
    expect(body.spaceType).toBeUndefined();
  });

  it("bands team size and budget at the edges", () => {
    expect([1, 5, 6, 15, 16, 50, 51].map(teamBand)).toEqual(["1-5", "1-5", "6-15", "6-15", "16-30", "31-50", "50+"]);
    expect([10000, 10001, 80001].map(budgetBand)).toEqual(["5k-10k", "10k-20k", "80k+"]);
  });

  it("accepts the usual ways of writing a phone number", () => {
    for (const good of ["9876543210", "+91 98765-43210", "(011) 2345 6789"]) expect(phoneError(good)).toBe("");
    for (const bad of ["", "12345", "phone me", "98765432101234"]) expect(phoneError(bad)).not.toBe("");
    expect(emailError("")).toBe("");
    expect(emailError("a@b")).not.toBe("");
  });
});

describe("visit request", () => {
  it("sends the dates exactly as typed and drops unfinished ones", () => {
    const body = visitBody({ name: "Asha", phone: "9876543210", listingId: "abc", visitors: 0, slots: [{ date: "2027-03-01", timeWindow: "" }, { date: "1/3/2027", timeWindow: "Morning" }] });
    expect(body.listingIds).toEqual(["abc"]);
    expect(body.preferredSlots).toEqual([{ date: "2027-03-01", timeWindow: "Any time" }]);
    expect(body.visitorCount).toBe(1);
  });
});

describe("headline price", () => {
  it("is the cheapest monthly desk or cabin, not the first one listed", () => {
    const l = adaptListing(record({ offerings: {
      "private-offices": { enabled: true, startingPrice: 51000, unit: "month" },
      "hot-desks": { enabled: true, startingPrice: 8500, unit: "month" },
      "meeting-rooms": { enabled: true, startingPrice: 500, unit: "hr" },
    } }));
    expect(headline(l)?.start).toBe(8500);
    expect(headline(l, "private-offices")?.start).toBe(51000);
  });
});
