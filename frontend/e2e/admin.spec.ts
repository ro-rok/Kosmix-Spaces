import { test, expect, API, auth, adminToken, newPartner, newListing, signInAsAdmin, unique } from "./support";

test("leads and visits can be paged through", async ({ page, request }) => {
  const made = await newListing(request, await newPartner(request));
  for (let n = 0; n < 23; n++) {
    expect((await request.post(`${API}/api/public/leads`, { data: { name: `Paged ${n}`, phone: "9000000000", source: "website" } })).ok()).toBeTruthy();
    expect((await request.post(`${API}/api/public/site-visits`, { data: { name: `Visit ${n}`, phone: "9000000000", listingIds: [made.listingId], preferredSlots: [{ date: "2030-01-15", timeWindow: "Morning" }], visitorCount: 1 } })).ok()).toBeTruthy();
  }
  const admin = await adminToken(request);
  await signInAsAdmin(page);
  for (const [path, api, noun] of [["/admin/leads", "leads", "leads"], ["/admin/visits", "site-visits", "visits"]]) {
    const total = Number((await request.get(`${API}/api/admin/${api}?pageSize=1`, { headers: auth(admin) })).headers()["x-total-count"]);
    expect(total).toBeGreaterThan(20);
    await page.goto(path);
    const pager = page.getByRole("navigation", { name: `${noun} pages` });
    await expect(pager).toContainText(`Page 1 of ${Math.ceil(total / 20)}, ${total} ${noun} in all`);
    await expect(page.getByRole("row")).toHaveCount(21);
    await pager.getByRole("button", { name: "Next" }).click();
    await expect(pager).toContainText("Page 2 of");
    await expect(page.getByRole("row")).toHaveCount(Math.min(20, total - 20) + 1);
  }
});

test("listing review: budget text, a required note, rejection and a missing record", async ({ page, request }) => {
  const made = await newListing(request, await newPartner(request), { approve: false, price: 17500 });
  await signInAsAdmin(page);
  await page.goto("/admin/listings");
  await expect(page.getByRole("row").filter({ hasText: made.name })).toContainText("17,500");
  await page.goto(`/admin/listings/${made.listingId}`);
  const status = async (id: string) =>
    (await (await request.get(`${API}/api/admin/premium-listings/${id}`, { headers: auth(await adminToken(request)) })).json()).verificationStatus;
  const changes = page.getByRole("button", { name: "Request Changes" });
  await expect(changes).toBeDisabled();
  await page.locator("#needs-info-notes").fill("Add a photograph of the meeting room.");
  await changes.click();
  await expect(page.getByText("Listing marked as needs info")).toBeVisible();
  expect(await status(made.listingId)).toBe("NEEDS_INFO");
  const second = await newListing(request, await newPartner(request), { approve: false });
  await page.goto(`/admin/listings/${second.listingId}`);
  await page.locator("#reject-reason").fill("The photographs do not show this space.");
  await page.getByRole("button", { name: "Reject Listing" }).click();
  await expect(page.getByText("Listing has been rejected")).toBeVisible();
  expect(await status(second.listingId)).toBe("REJECTED");
  await page.goto("/admin/listings/000000000000000000000000");
  await expect(page.getByRole("alert")).toContainText("Failed to load listing.");
});

test("a new post is created, opens again with its content, and stays published after saving", async ({ page, request }) => {
  const title = unique("Post");
  await signInAsAdmin(page);
  await page.goto("/admin/blogs/new");
  await page.getByPlaceholder(/title/i).first().fill(title);
  await page.getByRole("button", { name: "Paragraph" }).click();
  await page.getByPlaceholder("Write your paragraph here...").fill("Made-up body text.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/admin\/blogs\/[0-9a-f]{24}\/edit$/);
  const url = page.url();

  await page.goto("/admin/blogs");
  await expect(page.getByRole("row").filter({ hasText: title })).toBeVisible();
  await page.goto(url);
  await expect(page.getByPlaceholder("Write your paragraph here...")).toHaveValue("Made-up body text.");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Blog published!")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Blog saved")).toBeVisible();
  const admin = await adminToken(request);
  const post = await (await request.get(`${API}/api/admin/blogs/${url.split("/").at(-2)}`, { headers: auth(admin) })).json();
  expect(post.status).toBe("published");
});

test("a partner's new locality waits for approval", async ({ page, request }) => {
  const partner = await newPartner(request);
  const name = unique("Nagar");
  await request.get(`${API}/api/locations/localities`); // the first read creates the cities
  expect((await request.post(`${API}/api/locations/localities`, { headers: auth(partner.token), data: { name, cityId: "delhi" } })).ok()).toBeTruthy();
  await signInAsAdmin(page);
  await page.goto("/admin/localities");
  const card = page.locator("div").filter({ has: page.getByText(name, { exact: true }) }).filter({ has: page.getByRole("button", { name: "Approve" }) }).last();
  await card.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => (await (await request.get(`${API}/api/locations/localities`)).text()).includes(name)).toBe(true);
});

test("lead, visit and partner updates are saved from their screens", async ({ page, request }) => {
  const partner = await newPartner(request);
  const made = await newListing(request, partner);
  const name = unique("Caller");
  await request.post(`${API}/api/public/leads`, { data: { name, phone: "9000000000", source: "website" } });
  await request.post(`${API}/api/public/site-visits`, {
    data: { name, phone: "9000000000", listingIds: [made.listingId], preferredSlots: [{ date: "2030-01-15", timeWindow: "Morning" }], visitorCount: 1 },
  });
  await signInAsAdmin(page);

  await page.goto("/admin/leads");
  await page.getByRole("button", { name: "Lead actions" }).first().click();
  await page.getByRole("menuitem", { name: "Update Lead" }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Priority" }).click();
  await page.getByRole("option", { name: "High" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Update Lead" }).click();
  await expect(page.getByText("Lead updated successfully")).toBeVisible();

  await page.goto("/admin/visits");
  await page.getByRole("button", { name: "Open menu" }).last().click();
  await page.getByRole("menuitem", { name: "Update Visit" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Update Visit" }).click();
  await expect(page.getByText("Visit updated successfully")).toBeVisible();

  await page.goto("/admin/partners");
  await page.getByRole("button", { name: `Change the status of ${partner.brand}` }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: /suspended/i }).click();
  await page.getByRole("button", { name: "Update Status" }).click();
  await expect(page.getByText("Partner status updated successfully")).toBeVisible();
  expect((await request.get(`${API}/api/partner/listings`, { headers: auth(partner.token) })).status()).toBe(403);
});

test("a listing is deleted and a post archived only after confirming", async ({ page, request }) => {
  const made = await newListing(request, await newPartner(request));
  const title = unique("Old post");
  const token = await adminToken(request);
  await request.post(`${API}/api/admin/blogs/`, { headers: auth(token), data: { title, contentBlocks: [{ type: "paragraph", content: "Made up." }] } });
  await signInAsAdmin(page);

  await page.goto("/admin/listings");
  await page.getByRole("button", { name: "Listing actions" }).first().waitFor();
  const record = () => request.get(`${API}/api/admin/premium-listings/${made.listingId}`, { headers: auth(token) });
  await page.goto(`/admin/listings`);
  const row = page.getByRole("row").filter({ hasText: made.name });
  await row.getByRole("button", { name: "Listing actions" }).click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  expect((await record()).status()).toBe(200);
  await row.getByRole("button", { name: "Listing actions" }).click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /delete/i }).click();
  await expect(page.getByText("has been deleted")).toBeVisible();
  expect((await record()).status()).toBe(404);

  await page.goto("/admin/blogs");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("row").filter({ hasText: title }).getByRole("button", { name: "Post actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Blog archived successfully")).toBeVisible();
  const posts = await (await request.get(`${API}/api/admin/blogs/?limit=100`, { headers: auth(token) })).json();
  expect(posts.blogs.find((b: { title: string }) => b.title === title).status).toBe("archived");
});

test("a visit request names the person and the office", async ({ page, request }) => {
  const made = await newListing(request, await newPartner(request));
  const name = unique("Visitor");
  expect((await request.post(`${API}/api/public/site-visits`, { data: { name, phone: "9000000000", listingIds: [made.listingId], preferredSlots: [{ date: "2030-01-15", timeWindow: "Morning" }], visitorCount: 1 } })).ok()).toBeTruthy();
  await signInAsAdmin(page);
  await page.goto("/admin/visits");
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("9000000000");
  await expect(row.getByRole("link", { name: made.name })).toHaveAttribute("href", `/admin/listings/${made.listingId}`);
  await page.getByLabel("Search this page of visits").fill(made.name);
  await row.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("menuitem", { name: "Update Visit" }).click();
  await expect(page.getByRole("dialog")).toContainText(`${name}, for ${made.name}`);
  await page.goto("/admin");
  await expect(page.getByText(name)).toBeVisible();
});

test("partners and listings past the first twenty can be reached", async ({ page, request }) => {
  test.slow(); // makes 21 partners and listings first
  const oldest = await newListing(request, await newPartner(request), { approve: false });
  for (let n = 0; n < 20; n++) await newListing(request, await newPartner(request), { approve: false });
  const admin = await adminToken(request);
  const { total } = await (await request.get(`${API}/api/admin/partners?pageSize=1`, { headers: auth(admin) })).json();
  await signInAsAdmin(page);

  await page.goto("/admin/partners");
  const pager = page.getByRole("navigation", { name: "partners pages" });
  await expect(pager).toContainText(`Page 1 of ${Math.ceil(total / 20)}, ${total} partners in all`);
  await expect(page.getByRole("row")).toHaveCount(21);
  await pager.getByRole("button", { name: "Next" }).click();
  await expect(pager).toContainText("Page 2 of");
  await expect(page.getByRole("row")).toHaveCount(Math.min(20, total - 20) + 1);
  await page.getByPlaceholder("Search partners...").fill(oldest.partner.brand);
  await expect(pager).toContainText("Page 1 of 1, 1 partners in all");

  await page.goto("/admin/listings");
  await expect(page.getByText(/Showing 1 to 20 of \d+ listings/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/Showing 21 to \d+ of \d+ listings/)).toBeVisible();
  await page.getByPlaceholder("Search by name or locality...").fill(oldest.name);
  await expect(page.getByRole("row").filter({ hasText: oldest.name })).toBeVisible();
});
