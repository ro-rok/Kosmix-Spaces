/** Shared by the browser tests. Every name, number and address here is made up. */
import { deflateSync } from "node:zlib";
import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = process.env.E2E_API!;
export const ADMIN = { email: "admin@example.com", get password() { return process.env.E2E_ADMIN_PASSWORD!; } };
export const PARTNER_PASSWORD = "synthetic-password";

/**
 * Every test refuses requests that would leave this machine, records what would have
 * opened another application, and fails on an uncaught page error.
 */
export const test = base.extend<{ outside: string[]; errors: string[] }>({
  outside: [async ({ context }, use) => {
    const outside: string[] = [];
    await context.route(url => !["127.0.0.1", "localhost"].includes(url.hostname), route => {
      outside.push(route.request().url());
      return route.abort();
    });
    await context.addInitScript(() => {
      const w = window as unknown as { __opened: string[] };
      w.__opened = [];
      window.open = (url?: string | URL) => { w.__opened.push(String(url)); return null; };
    });
    await use(outside);
  }, { auto: true }],
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(String(error)));
    await use(errors);
    expect(errors, "uncaught errors in the page").toEqual([]);
  }, { auto: true }],
});
export { expect };

export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/** A solid-colour PNG, large enough to pass as a photograph. */
export function png(width = 640, height = 480, [r, g, b] = [150, 120, 90]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (data: Buffer) => {
    let c = 0xffffffff;
    for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(body));
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test data read back from the server
async function ok<T = any>(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${response.status()}: ${await response.text()}`).toBeTruthy();
  return response.json();
}

export async function adminToken(request: APIRequestContext): Promise<string> {
  const body = await ok(await request.post(`${API}/api/admin/auth/login`, { data: { email: ADMIN.email, password: ADMIN.password } }));
  return body.accessToken;
}

export interface Partner { email: string; brand: string; id: string; token: string }

export async function newPartner(request: APIRequestContext, { approve = true } = {}): Promise<Partner> {
  const brand = unique("Brand");
  const email = `${brand.toLowerCase()}@example.com`;
  await ok(await request.post(`${API}/api/partner/auth/register`, {
    data: { workspaceBrandName: brand, contactName: "Test Person", phone: "9000000000", email, password: PARTNER_PASSWORD },
  }));
  const login = await ok(await request.post(`${API}/api/partner/auth/login`, { data: { email, password: PARTNER_PASSWORD } }));
  const me = await ok(await request.get(`${API}/api/partner/auth/me`, { headers: auth(login.accessToken) }));
  if (approve) await setPartnerStatus(request, me.partnerId, "ACTIVE");
  return { email, brand, id: me.partnerId, token: login.accessToken };
}

export async function setPartnerStatus(request: APIRequestContext, partnerId: string, status: "ACTIVE" | "PENDING" | "SUSPENDED") {
  const token = await adminToken(request);
  await ok(await request.patch(`${API}/api/admin/partners/${partnerId}/status`, { headers: auth(token), data: { status } }));
}

export async function uploadPhoto(request: APIRequestContext, token: string, offering = "private-offices") {
  const body = await ok(await request.post(`${API}/api/partner/upload-photo`, {
    headers: auth(token), multipart: { offering_type: offering, file: { name: "photo.png", mimeType: "image/png", buffer: png() } },
  }));
  return body.photo;
}

export interface Made { listingId: string; slug: string; name: string; partner: Partner }

/** A listing sent by a partner and, unless told otherwise, approved by the admin. */
export async function newListing(request: APIRequestContext, partner: Partner, { approve = true, name = unique("Space"), locality = "Saket", city = "Delhi", price = 12000 } = {}): Promise<Made> {
  const photo = await uploadPhoto(request, partner.token);
  const created = await ok(await request.post(`${API}/api/partner/listings/submit`, {
    headers: auth(partner.token),
    data: {
      displayName: name, locality, city, overview: "A quiet office for small teams, made up for testing.",
      amenities: ["WiFi"], accessHours: "9 am to 7 pm", weekendAccess: false,
      offerings: { "private-offices": { enabled: true, title: "Private Offices", description: "Cabins", features: [], startingPrice: price, unit: "month", capacity: { min: 2, max: 8 }, photos: [photo] } },
    },
  }));
  const listingId = created.listingId;
  const token = await adminToken(request);
  if (approve) await ok(await request.post(`${API}/api/admin/premium-listings/${listingId}/approve`, { headers: auth(token), data: {} }));
  const record = await ok(await request.get(`${API}/api/admin/premium-listings/${listingId}`, { headers: auth(token) }));
  return { listingId, slug: record.slug, name, partner };
}

export async function signInAsAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.locator('input[type="email"]').fill(ADMIN.email);
  await page.locator('input[type="password"]').fill(ADMIN.password);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}

export async function signInAsPartner(page: Page, partner: Partner) {
  await page.goto("/partner/login");
  await page.locator('[data-t="p-email"]').fill(partner.email);
  await page.locator('[data-t="p-password"]').fill(PARTNER_PASSWORD);
  await page.locator('[data-t="p-go"]').click();
  await expect(page.locator('[data-t="p-out"]')).toBeVisible();
}
