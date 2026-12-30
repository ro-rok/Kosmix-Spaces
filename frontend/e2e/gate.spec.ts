/**
 * The cross-role gate, through the screens: a partner registers, the admin approves them, they
 * send a listing, the admin approves it, a visitor enquires and asks to visit, the admin sees
 * both, and editing the approved listing takes it off the site until it is approved again.
 */
import { test, expect, API, PARTNER_PASSWORD, png, unique, signInAsAdmin, signInAsPartner, type Partner } from "./support";

test("partner to public site to admin and back", async ({ browser, page, request }) => {
  test.setTimeout(300_000);
  const brand = unique("Gate");
  const name = `${brand} House`;
  const partner: Partner = { brand, email: `${brand.toLowerCase()}@example.com`, id: "", token: "" };
  const visitor = `Visitor ${brand}`;
  const enquirer = `Enquirer ${brand}`;

  // The admin works in a window of their own.
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  const onPublicSite = async () => (await (await request.get(`${API}/api/public/listings?pageSize=100`)).text()).includes(name);

  await test.step("a partner registers", async () => {
    await page.goto("/partner/login?new=1");
    await page.locator('[data-t="p-workspaceBrandName"]').fill(brand);
    await page.locator('[data-t="p-contactName"]').fill("Test Person");
    await page.locator('[data-t="p-phone"]').fill("9000000001");
    await page.locator('[data-t="p-email"]').fill(partner.email);
    await page.locator('[data-t="p-password"]').fill(PARTNER_PASSWORD);
    await page.locator('[data-t="p-go"]').click();
    await expect(page.locator('[data-t="made"]')).toContainText(partner.email);
    await signInAsPartner(page, partner);
    await expect(page.locator('[data-t="p-pending"]')).toBeVisible();
  });

  await test.step("the admin approves the partner", async () => {
    await signInAsAdmin(admin);
    await admin.goto("/admin/partners");
    const row = admin.getByRole("row").filter({ hasText: partner.email });
    await row.getByRole("button").click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await admin.getByRole("option", { name: "Active" }).click();
    await dialog.getByRole("button", { name: "Update Status" }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText("Active");
  });

  await test.step("the partner sends a listing with a photograph", async () => {
    await page.goto("/partner/listings/new");
    await page.locator('[data-t="b-name"]').fill(name);
    await expect(page.locator('[data-t="p-pending"]')).toHaveCount(0);
    await page.locator('[data-t="b-city"]').selectOption("Delhi");
    await page.locator('[data-t="b-loc"]').selectOption("+");
    await page.locator('[data-t="b-own"]').fill("Saket");
    await page.locator('[data-t="b-over"]').fill("A quiet office for small teams, made up for testing.");
    await page.locator('[data-t="b-am-0"]').check();
    await page.locator('[data-t="b-next"]').click();
    await page.locator('[data-t="of-private-offices"]').check();
    await page.locator('[data-t="private-offices-min"]').fill("2");
    await page.locator('[data-t="private-offices-max"]').fill("8");
    await page.locator('[data-t="private-offices-price"]').fill("15000");
    await page.locator('[data-t="photo-private-offices"]').setInputFiles({ name: "office.png", mimeType: "image/png", buffer: png(900, 600) });
    await expect(page.getByRole("button", { name: "Remove: photograph 1" })).toBeVisible();
    await page.locator('[data-t="b-next"]').click();
    await page.locator('[data-t="b-submit"]').click();
    await expect(page).toHaveURL(/\/partner\/listings\/[0-9a-f]{24}$/);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    expect(await onPublicSite()).toBe(false);
  });
  const listingId = page.url().split("/").pop()!;

  await test.step("the admin approves the listing", async () => {
    await admin.goto(`/admin/listings/${listingId}`);
    await admin.getByRole("button", { name: "Approve & Publish" }).click();
    await admin.getByRole("button", { name: "Yes, Approve Listing" }).click();
    await expect(admin.getByRole("alertdialog")).toBeHidden();
    await expect.poll(onPublicSite).toBe(true);
  });

  let publicPath = "";
  await test.step("it appears on the public site", async () => {
    await page.goto("/explore");
    const link = page.getByRole("link", { name }).first();
    await expect(link).toBeVisible();
    publicPath = (await link.getAttribute("href"))!;
    expect(publicPath).toMatch(/^\/spaces\/listing\//);
    await page.goto(publicPath);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  });

  await test.step("a visitor sends an enquiry; nothing opens by itself", async () => {
    await page.goto("/contact");
    await page.locator("#name").fill(enquirer);
    await page.locator("#phone").fill("9000000002");
    await page.locator('[data-t="preview-go"]').click();
    await page.locator('[data-t="send"]').click();
    await expect(page.locator('[data-t="completed"]')).toBeVisible();
    expect(await page.locator('[data-t="send-wa"]').getAttribute("href")).toMatch(/^https:\/\/wa\.me\/919555457457\?text=/);
    expect(await page.locator('[data-t="send-mail"]').getAttribute("href")).toMatch(/^mailto:swati\.kapoor@kosmixspaces\.in\?/);
    expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([]);
  });

  await test.step("a visitor asks to visit", async () => {
    await page.goto("/explore");
    await page.getByRole("link", { name }).first().click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    const id = publicPath.replace("/spaces/listing/", "");
    await page.goto(`/request?space=${encodeURIComponent(id)}`);
    await expect(page.getByRole("heading", { level: 1, name: `Visit ${name}` })).toBeVisible();
    const day = new Date(Date.now() + 9 * 864e5);
    while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
    const typed = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    await page.locator("#from").fill(typed);
    await page.locator("#name").fill(visitor);
    await page.locator("#phone").fill("9000000003");
    await page.locator('[data-t="preview-go"]').click();
    const sent = page.waitForRequest(r => r.url().endsWith("/api/public/site-visits") && r.method() === "POST");
    await page.locator('[data-t="send"]').click();
    const body = (await sent).postDataJSON();
    expect(body.preferredSlots[0].date).toBe(typed);
    expect(body.listingIds).toEqual([listingId]);
    await expect(page.locator('[data-t="completed"]')).toContainText("No visit is booked yet");
  });

  await test.step("the admin sees both records", async () => {
    await admin.goto("/admin/leads");
    await expect(admin.getByRole("row").filter({ hasText: enquirer })).toBeVisible();
    await expect(admin.getByRole("row").filter({ hasText: visitor })).toBeVisible();
    await admin.goto("/admin/visits");
    await expect(admin.getByRole("row")).not.toHaveCount(1);
  });

  await test.step("editing the approved listing takes it off the site", async () => {
    await page.goto(`/partner/listings/${listingId}?edit=true`);
    await expect(page.locator('[data-t="live-warning"]')).toBeVisible();
    await page.locator('[data-t="b-over"]').fill("The same quiet office, with a changed description.");
    await page.locator('[data-t="step-3"]').click();
    await page.locator('[data-t="b-submit-ask"]').click();
    await page.locator('[data-t="b-submit"]').click();
    await expect(page).toHaveURL(new RegExp(`/partner/listings/${listingId}$`));
    await expect(page.getByText("You edited this listing")).toBeVisible();
    await expect.poll(onPublicSite).toBe(false);
    await page.goto(publicPath);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/); // the not-found page has arrived
    await expect(page.getByRole("heading", { level: 1, name })).toHaveCount(0);
  });

  await test.step("approval puts it back", async () => {
    await admin.goto(`/admin/listings/${listingId}`);
    await admin.getByRole("button", { name: "Approve & Publish" }).click();
    await admin.getByRole("button", { name: "Yes, Approve Listing" }).click();
    await expect.poll(onPublicSite).toBe(true);
    await page.goto(publicPath);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  });

  await adminContext.close();
});
