/** What must be refused, checked against the running server, and how the screens react. */
import { test, expect, API, PARTNER_PASSWORD, auth, adminToken, newPartner, newListing, setPartnerStatus, signInAsPartner, png, unique } from "./support";

const refused = [401, 403, 404];

test("one partner cannot reach another's listing or photographs", async ({ request }) => {
  const owner = await newPartner(request);
  const other = await newPartner(request);
  const made = await newListing(request, owner);
  const base = `${API}/api/partner/listings/${made.listingId}`;
  const mine = await (await request.get(base, { headers: auth(owner.token) })).json();
  const photo = mine.offerings["private-offices"].photos[0].publicId as string;
  const headers = auth(other.token);
  for (const response of [
    await request.get(base, { headers }),
    await request.put(base, { headers, data: { displayName: "Taken over" } }),
    await request.put(`${base}/availability`, { headers, data: { availability_status: "unavailable" } }),
    await request.post(`${base}/submit`, { headers }),
    await request.delete(`${base}/offerings/private-offices/photos/${photo}`, { headers }),
    await request.delete(`${API}/api/partner/delete-photo/${photo}`, { headers }),
  ]) expect(refused, `${response.url()} answered ${response.status()}`).toContain(response.status());
  const after = await (await request.get(base, { headers: auth(owner.token) })).json();
  expect(after.displayName).toBe(made.name);
  expect(after.offerings["private-offices"].photos).toHaveLength(1);
});

test("an unapproved account cannot change anything", async ({ request }) => {
  const partner = await newPartner(request, { approve: false });
  const headers = auth(partner.token);
  const upload = await request.post(`${API}/api/partner/upload-photo`, {
    headers, multipart: { offering_type: "hero", file: { name: "a.png", mimeType: "image/png", buffer: png() } },
  });
  expect(upload.status()).toBe(403);
  const submit = await request.post(`${API}/api/partner/listings/submit`, { headers, data: { displayName: "x", locality: "Saket", city: "Delhi", offerings: {} } });
  expect([403, 422]).toContain(submit.status());
});

test("suspension takes effect on a token already issued, and the screen says so", async ({ page, request }) => {
  const partner = await newPartner(request);
  await signInAsPartner(page, partner);
  await setPartnerStatus(request, partner.id, "SUSPENDED");
  expect((await request.get(`${API}/api/partner/listings`, { headers: auth(partner.token) })).status()).toBe(403);
  await page.goto("/partner/listings");
  await expect(page).toHaveURL(/\/partner\/login/);
  await expect(page.locator('[data-t="p-out"]')).toHaveCount(0);
  await page.locator('[data-t="p-email"]').fill(partner.email);
  await page.locator('[data-t="p-password"]').fill(PARTNER_PASSWORD);
  await page.locator('[data-t="p-go"]').click();
  await expect(page.locator('[data-t="p-error"]')).toContainText(/suspended/i);
});

test("an invalid or expired token signs the browser out", async ({ page, request }) => {
  const partner = await newPartner(request);
  await signInAsPartner(page, partner);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (localStorage.getItem(key)?.split(".").length === 3) localStorage.setItem(key, "a.b.c");
  });
  await page.goto("/partner/listings");
  await expect(page).toHaveURL(/\/partner\/login/);
});

test("roles do not cross, and private fields stay private", async ({ request }) => {
  const partner = await newPartner(request);
  const made = await newListing(request, partner);
  const admin = await adminToken(request);
  expect((await request.get(`${API}/api/admin/partners`, { headers: auth(partner.token) })).status()).toBe(403);
  expect((await request.get(`${API}/api/admin/leads`, { headers: auth(partner.token) })).status()).toBe(403);
  expect((await request.get(`${API}/api/partner/listings`, { headers: auth(admin) })).status()).toBe(403);
  expect((await request.get(`${API}/api/admin/leads`)).status()).toBe(403);
  const list = await (await request.get(`${API}/api/public/listings?pageSize=100`)).text();
  expect(list).toContain(made.name);
  for (const secret of ["partnerId", "adminNotes", "publicId", partner.email]) expect(list, secret).not.toContain(secret);
  // The upload folder is named after the partner, so photo addresses carry the ID. Nothing else may.
  expect(list.replace(/"https?:\/\/[^"]*"/g, '""')).not.toContain(partner.id);
  expect((await request.get(`${API}/api/design-system/preferences/${partner.id}`)).status()).toBe(403);
  expect((await request.get(`${API}/api/design-system/preferences/${partner.id}`, { headers: auth(admin) })).status()).toBe(403);
});

test("production settings: no debug page, and an over-long password is refused", async ({ request }) => {
  expect((await request.get(`${API}/api/debug`)).status()).toBe(404);
  const response = await request.post(`${API}/api/partner/auth/register`, {
    data: { workspaceBrandName: "Long", contactName: "Test Person", phone: "9000000000", email: `${unique("long")}@example.com`, password: "é".repeat(37) },
  });
  expect(response.status()).toBe(422);
  expect(await response.text()).not.toContain("é".repeat(10));
});
