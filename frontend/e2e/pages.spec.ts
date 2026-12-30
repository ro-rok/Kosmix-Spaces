/** Every screen: it renders, fits six widths, and passes automated accessibility checks. */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect, API, ADMIN, auth, adminToken, newPartner, newListing, signInAsAdmin, signInAsPartner, type Made } from "./support";

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const SHOTS = process.env.E2E_SHOTS;

let made: Made;
let blogPath: string;
let blogId: string;

test.beforeAll(async ({ request }) => {
  made = await newListing(request, await newPartner(request));
  const token = await adminToken(request);
  const created = await request.post(`${API}/api/admin/blogs/`, {
    headers: auth(token),
    data: { title: `Choosing an office ${Date.now()}`, excerpt: "A made-up post for testing.", status: "published",
      contentBlocks: [{ type: "heading", content: "Start with the commute" }, { type: "paragraph", content: "Visit at the hour you would arrive." }],
      categories: ["Guides"], tags: ["offices"] },
  });
  expect(created.status()).toBe(201);
  const post = await created.json();
  blogPath = post.slug;
  blogId = post.blogId;
});

async function settle(page: Page) {
  await expect(page.locator("h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

async function fits(page: Page, label: string) {
  const wide: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (extra <= 1) continue;
    // Name the outermost things that stick out, so a failure says what to fix.
    const culprits = await page.evaluate(() => {
      const edge = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll<HTMLElement>("body *")].filter(e => e.getBoundingClientRect().right > edge + 1);
      return out.filter(e => !out.includes(e.parentElement as HTMLElement)).slice(0, 4)
        .map(e => `${e.tagName.toLowerCase()}.${String(e.className).trim().split(/\s+/).slice(0, 5).join(".")} "${e.textContent?.trim().slice(0, 30)}"`);
    });
    wide.push(`${width}px by ${extra}px: ${culprits.join(" | ")}`);
  }
  expect.soft(wide, `${label} scrolls sideways`).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function accessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const found = result.violations.map(v => `${v.impact} ${v.id}: ${v.nodes.length} × ${v.nodes.slice(0, 3).map(n => n.target.join(" ")).join(" | ")}`);
  expect.soft(found, `${label} accessibility`).toEqual([]);
}

async function shot(page: Page, name: string, browser: string) {
  if (SHOTS && browser === "chromium") await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 70 });
}

async function check(page: Page, path: string, name: string, browser: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  await settle(page);
  await fits(page, path);
  await accessible(page, `${path} (light or default)`);
  await shot(page, `${name}-desktop`, browser);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, `${name}-phone`, browser);
  // The other theme: the public site and partner area open light, the admin screens dark.
  const other = path.startsWith("/admin") ? "light" : "dark";
  await page.evaluate(theme => localStorage.setItem("kosmix-theme", theme), other);
  await page.reload();
  await settle(page);
  await accessible(page, `${path} (${other}, phone)`);
  await shot(page, `${name}-phone-${other}`, browser);
  await page.evaluate(() => localStorage.removeItem("kosmix-theme"));
}

const PUBLIC: [string, () => string][] = [
  ["home", () => "/"], ["explore", () => "/explore"], ["listing", () => `/spaces${made.slug}`],
  ["shortlist", () => "/shortlist"], ["finder", () => "/find"], ["meeting-rooms", () => "/meeting-rooms"],
  ["request", () => "/request"], ["locations", () => "/locations"], ["city", () => "/locations/delhi"],
  ["types", () => "/workspaces"], ["type", () => "/workspaces/private-offices"], ["gallery", () => "/gallery"],
  ["amenities", () => "/amenities"], ["teams", () => "/teams"], ["about", () => "/about"], ["faq", () => "/faq"],
  ["how-it-works", () => "/how-it-works"], ["trust", () => "/trust"], ["partners", () => "/partners"],
  ["privacy", () => "/privacy"], ["terms", () => "/terms"], ["contact", () => "/contact"], ["blog", () => "/blog"],
  ["blog-post", () => blogPath], ["not-found", () => "/no-such-page"], ["partner-login", () => "/partner/login"],
];

for (const [name, path] of PUBLIC) {
  test(`public: ${name}`, async ({ page, browserName }) => {
    await check(page, path(), name, browserName);
  });
}

for (const [name, path] of [["partner-overview", () => "/partner"], ["partner-listings", () => "/partner/listings"],
  ["partner-new", () => "/partner/listings/new"], ["partner-listing", () => `/partner/listings/${made.listingId}`],
  ["partner-edit", () => `/partner/listings/${made.listingId}?edit=true`], ["partner-analytics", () => "/partner/analytics"]] as [string, () => string][]) {
  test(`partner: ${name}`, async ({ page, browserName }) => {
    await signInAsPartner(page, made.partner);
    await check(page, path(), name, browserName);
  });
}

test("admin: sign-in screen", async ({ page, browserName }) => {
  expect(ADMIN.password).toBeTruthy();
  await check(page, "/admin/login", "admin-login", browserName);
});

for (const [name, path] of [["admin-dashboard", () => "/admin"], ["admin-analytics", () => "/admin/analytics"],
  ["admin-listings", () => "/admin/listings"], ["admin-listing", () => `/admin/listings/${made.listingId}`],
  ["admin-partners", () => "/admin/partners"], ["admin-localities", () => "/admin/localities"],
  ["admin-leads", () => "/admin/leads"], ["admin-visits", () => "/admin/visits"], ["admin-blogs", () => "/admin/blogs"],
  ["admin-blog-new", () => "/admin/blogs/new"], ["admin-blog-edit", () => `/admin/blogs/${blogId}/edit`]] as [string, () => string][]) {
  test(`admin: ${name}`, async ({ page, browserName }) => {
    await signInAsAdmin(page);
    await check(page, path(), name, browserName);
  });
}
