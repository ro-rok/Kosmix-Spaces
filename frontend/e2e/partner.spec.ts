import { test, expect, API, auth, adminToken, newPartner, newListing, signInAsPartner, png, unique } from "./support";

test("a waiting account keeps a draft on this device, private to that account", async ({ page, request }) => {
  const first = await newPartner(request, { approve: false });
  const second = await newPartner(request, { approve: false });
  const name = unique("Draft");
  await signInAsPartner(page, first);
  await page.goto("/partner/listings/new");
  await page.locator('[data-t="b-name"]').fill(name);
  await page.locator('[data-t="b-save"]').click();
  await expect(page).toHaveURL(/\/partner\/listings$/);
  await expect(page.getByText("On this device only")).toBeVisible();
  await page.goto("/partner/listings/new?step=2");
  await page.locator('[data-t="of-private-offices"]').check();
  await expect(page.getByText("Photographs can be added once your account is approved.")).toBeVisible();

  await page.locator('[data-t="p-out"]').click();
  await expect(page).toHaveURL(/\/partner\/login/);
  await signInAsPartner(page, second);
  await page.goto("/partner/listings");
  await expect(page.getByRole("heading", { name: "No listings yet." })).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("a note from the team, then edit and resubmit, availability and removing a photograph", async ({ page, request }) => {
  const partner = await newPartner(request);
  const made = await newListing(request, partner, { approve: false });
  const admin = await adminToken(request);
  const note = "Please add a photograph of the cabins.";
  expect((await request.post(`${API}/api/admin/premium-listings/${made.listingId}/needs-info`, { headers: auth(admin), data: { notes: note } })).ok()).toBeTruthy();

  await signInAsPartner(page, partner);
  await page.goto(`/partner/listings/${made.listingId}`);
  await expect(page.locator('[data-t="p-note"]')).toContainText(note);
  await page.locator('[data-t="p-edit"]').click();
  await page.locator('[data-t="step-2"]').click();
  await page.locator('[data-t="photo-private-offices"]').setInputFiles({ name: "cabin.png", mimeType: "image/png", buffer: png(800, 600, [90, 120, 150]) });
  await expect(page.getByRole("button", { name: "Remove: photograph 2" })).toBeVisible();
  await page.getByRole("button", { name: "Show first: photograph 2" }).click();
  await page.getByRole("button", { name: "Remove: photograph 2" }).click();
  await page.locator('[data-t="step-3"]').click();
  await page.locator('[data-t="b-submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/partner/listings/${made.listingId}$`));
  await expect(page.getByRole("heading", { level: 1, name: made.name })).toBeVisible();
  await expect(page.locator('[data-t="p-note"]')).toHaveCount(0);

  const saved = await (await request.get(`${API}/api/partner/listings/${made.listingId}`, { headers: auth(partner.token) })).json();
  expect(saved.verificationStatus).toBe("PENDING_REVIEW");
  expect(saved.offerings["private-offices"].photos).toHaveLength(1);

  expect((await request.post(`${API}/api/admin/premium-listings/${made.listingId}/approve`, { headers: auth(admin), data: {} })).ok()).toBeTruthy();
  await page.reload();
  await page.locator('[data-t="avail"]').click();
  await expect(page.locator('[data-t="avail"]')).toHaveAttribute("aria-checked", "false");
});

test("nothing is offered that the server cannot do", async ({ page, request }) => {
  const partner = await newPartner(request);
  const made = await newListing(request, partner);
  await signInAsPartner(page, partner);
  for (const path of ["/partner", "/partner/listings", `/partner/listings/${made.listingId}`]) {
    await page.goto(path);
    // Wait for the listing itself: before it loads there are no buttons to find.
    await expect(page.getByText(made.name).first()).toBeVisible();
    // "Approved 1" is a filter, so approving is matched as a whole word.
    await expect(page.getByRole("button", { name: /delete|remove account|\bapprove\b|practice/i })).toHaveCount(0);
  }
  await page.goto("/partner/analytics");
  await expect(page.getByText("Figures appear once people open a live listing.")).toBeVisible();
});
