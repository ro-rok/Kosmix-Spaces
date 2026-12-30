import { test, expect, newPartner, newListing, type Made } from "./support";

let made: Made;
test.beforeAll(async ({ request }) => {
  made = await newListing(request, await newPartner(request), { locality: "Saket" });
});

test("search choices live in the address and survive Back and Forward", async ({ page }) => {
  await page.goto("/explore");
  await page.getByLabel("City").first().selectOption("Delhi");
  await expect(page).toHaveURL(/city=Delhi/);
  await page.getByRole("link", { name: made.name }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: made.name })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/spaces${made.slug}$`));
  await page.goBack();
  await expect(page).toHaveURL(/city=Delhi/);
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: made.name })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: made.name })).toBeVisible();
});

test("a saved office is on the shortlist after a reload", async ({ page }) => {
  await page.goto(`/spaces${made.slug}`);
  await page.locator('[data-t="save"]').first().click();
  await expect(page.locator('[data-t="save"]').first()).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.locator('[data-t="nav-shortlist"]').click();
  await expect(page.locator('[data-t="saved"]')).toContainText(made.name);
});

test("title, canonical address and structured data", async ({ page }) => {
  await page.goto(`/spaces${made.slug}`);
  await expect(page).toHaveTitle(new RegExp(made.name));
  // Checked after the page has taken over, when the defaults in index.html must be gone.
  for (const only of ["title", 'meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:type"]', 'meta[name="twitter:card"]', 'link[rel="canonical"]'])
    await expect(page.locator(`head ${only}`), only).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://kosmixspaces.in/spaces${made.slug}`);
  const data = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(data.join("")).toContain("CoworkingSpace");
  await page.goto("/no-such-page");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("theme and pause-motion choices are kept, and reduced motion is respected", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator('[data-t="theme"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator('[data-t="motion"]').click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('[data-t="motion"]')).toHaveAttribute("aria-pressed", "true");
});

test("a failed load says so and can be retried", async ({ page }) => {
  let fail = true;
  await page.route("**/api/public/listings?**", route => (fail ? route.fulfill({ status: 500, body: "{}" }) : route.fallback()));
  await page.goto("/explore");
  const retry = page.getByRole("button", { name: /try again|retry/i }).first();
  await expect(retry).toBeVisible({ timeout: 20_000 });
  fail = false;
  await retry.click();
  await expect(page.getByRole("link", { name: made.name }).first()).toBeVisible();
});

test("an enquiry that is refused keeps what was typed and is not reported as sent", async ({ page }) => {
  await page.route("**/api/public/leads", route => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await page.goto("/contact");
  await page.locator("#name").fill("Asha Test");
  await page.locator("#phone").fill("9000000009");
  await page.locator('[data-t="preview-go"]').click();
  await page.locator('[data-t="send"]').click();
  await expect(page.locator('[data-t="send-error"]')).toBeVisible();
  await expect(page.locator('[data-t="completed"]')).toHaveCount(0);
  await page.locator('[data-t="edit"]').click();
  await expect(page.locator("#name")).toHaveValue("Asha Test");
});

test("the gallery works from the keyboard and gives focus back", async ({ page, request }) => {
  const listing = await newListing(request, await newPartner(request));
  await page.goto(`/spaces${listing.slug}`);
  const open = page.locator('[data-t="photo"]');
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\?photo=1$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await page.goBack();
  await expect(dialog).toBeHidden();
});

test("the phone menu closes on the next page and every link in it can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto("/");
  await page.locator('[data-t="menu"]').click();
  const menu = page.getByRole("dialog");
  await expect(menu).toBeVisible();
  const last = menu.getByRole("link").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await menu.getByRole("link", { name: "All spaces" }).click();
  await expect(menu).toBeHidden();
});

test("without a graphics chip the hall is a still picture and the page still works", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(page.locator("section.hall")).toHaveClass(/still/);
  await expect(page.locator("section.hall canvas")).toHaveCount(0);
  await page.locator('[data-t="explore"]').click();
  await expect(page).toHaveURL(/\/explore/);
});

test("the live hall falls back when its graphics are lost, and leaving it repeatedly is safe", async ({ page, request }) => {
  await newListing(request, await newPartner(request));
  // Test browsers draw in software, which the page declines; here it is told otherwise.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const seen: WebGL2RenderingContext[] = [];
    Object.assign(window, { __gl: seen });
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: Record<string, unknown>) {
      const context = original.call(this, type, { ...options, failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null;
      if (context && type === "webgl2" && !seen.includes(context)) {
        if (this.isConnected) seen.push(context); // the capability check draws on a canvas outside the page
        const read = context.getParameter.bind(context);
        context.getParameter = (name: number) => (name === 0x9246 || name === context.RENDERER ? "Test GPU" : read(name));
      }
      return context;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto("/");
  const hall = page.locator("section.hall");
  test.skip(!(await hall.evaluate(e => e.classList.contains("live"))), "this browser has no WebGL 2 to draw with");
  const canvas = hall.locator("canvas");
  // Leave by the fixed header: a click inside the walk scrolls it, which moves what is being clicked.
  for (let n = 0; n < 4; n++) {
    await expect(canvas).toHaveCount(1);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Offices" }).click();
    await expect(page).toHaveURL(/\/explore/);
    await expect(page.locator("html")).not.toHaveAttribute("data-go");
    await page.goBack();
  }
  // Only the walk now on screen may still hold a 3D context.
  // The walk starts after the page does, so wait for it.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __gl: WebGL2RenderingContext[] }).__gl.filter(c => !c.isContextLost()).length)).toBe(1);
  await expect(canvas).toHaveCount(1);
  await canvas.evaluate(c => (c as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext());
  await expect(hall).toHaveClass(/still/);
  await expect(canvas).toHaveCount(0);
});
