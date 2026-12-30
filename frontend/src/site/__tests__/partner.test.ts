import { describe, expect, it, vi } from "vitest";
import { blankForm, checkListing, fromServer, stepOf, type ListingForm } from "../partner/api";

// The analytics client starts a browser session as soon as it is imported.
vi.mock("@/lib/analytics", () => ({ trackPartnerListingSubmitted: () => undefined }));

const server = (verificationStatus: string, adminNotes = "") => fromServer({ listingId: "1", verificationStatus, adminNotes });

const complete = (): ListingForm => ({
  ...blankForm(), displayName: "Space", city: "Delhi", locality: "Saket", overview: "A quiet office.", amenities: ["WiFi"],
  offerings: { "private-offices": { enabled: true, title: "Cabins", description: "", startingPrice: "", priceUnit: "month", capacity: { min: 2, max: 8 }, features: [], photos: [{ url: "u", publicId: "p", width: 1, height: 1, bytes: 1, format: "png" }] } },
});

describe("partner listing", () => {
  it("reads the server's review states", () => {
    expect(server("APPROVED_VERIFIED").status).toBe("APPROVED");
    expect(server("PENDING_REVIEW").status).toBe("PENDING");
    expect(server("NEEDS_INFO", "Add a photo").teamNote).toBe("Add a photo");
  });

  it("does not present the automatic edit note as a message from the team", () => {
    const edited = server("PENDING", "Listing edited by partner on 2026-01-01");
    expect(edited.teamNote).toBe("");
    expect(edited.reEdited).toBe(true);
  });

  it("asks for a photograph for every way of working that is switched on", () => {
    expect(checkListing(complete())).toEqual({});
    const form = complete();
    form.offerings["private-offices"].photos = [];
    expect(Object.keys(checkListing(form))).toEqual(["private-offices.photos"]);
    expect(stepOf("private-offices.photos")).toBe(2);
    expect(stepOf("overview")).toBe(1);
  });

  it("refuses a group size the wrong way round and a long description", () => {
    const form = complete();
    form.offerings["private-offices"].capacity = { min: 9, max: 2 };
    form.overview = "x".repeat(501);
    expect(Object.keys(checkListing(form))).toEqual(["overview", "private-offices.min"]);
    expect(checkListing(form, 600).overview).toBeUndefined();
  });
});
