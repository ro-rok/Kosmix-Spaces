"""The admin portal's blog, listing and partner contracts."""
import pytest
from bson import ObjectId


def create_post(env, title="A first post", **extra):
    response = env.api.post("/api/admin/blogs", token=env.admin, json={"title": title, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def test_the_blog_list_loads_after_admin_creates_a_post(env):
    create_post(env)
    response = env.api.get("/api/admin/blogs?page=1&limit=20", token=env.admin)
    assert response.status_code == 200, response.text
    assert response.json()["blogs"][0]["authorId"] == "admin"


def test_older_posts_with_an_object_id_author_still_list(env):
    author = ObjectId()
    create_post(env)
    env.db.blogs.update_one({}, {"$set": {"authorId": author}})
    response = env.api.get("/api/admin/blogs", token=env.admin)
    assert response.status_code == 200, response.text
    assert response.json()["blogs"][0]["authorId"] == str(author)


def test_one_identifier_on_every_blog_response(env):
    created = create_post(env)
    blog_id = created["blogId"]
    base = f"/api/admin/blogs/{blog_id}"
    responses = [
        created,
        env.api.get("/api/admin/blogs", token=env.admin).json()["blogs"][0],
        env.api.get(base, token=env.admin).json(),
        env.api.put(base, token=env.admin, json={"title": "Renamed"}).json(),
        env.api.put(f"{base}/seo", token=env.admin, json={"metaTitle": "Meta"}).json(),
        env.api.post(f"{base}/publish", token=env.admin, json={"publishNow": True}).json(),
    ]
    for body in responses:
        assert body["blogId"] == blog_id and body["_id"] == blog_id, body


@pytest.mark.parametrize("query", ["page=0", "limit=0", "limit=-1", "limit=100000"])
def test_blog_paging_is_bounded(env, query):
    for path in (f"/api/admin/blogs?{query}", f"/api/public/blogs?{query}"):
        assert env.api.get(path, token=env.admin).status_code == 422, path


@pytest.mark.parametrize("path", [
    "/api/admin/blogs?search=(", "/api/public/blogs?search=(", "/api/admin/partners?search=(",
    "/api/admin/blogs/workspaces/search?query=(", "/api/admin/blogs/workspaces/search?city=(",
])
def test_search_text_is_not_treated_as_a_pattern(env, path):
    assert env.api.get(path, token=env.admin).status_code == 200


def budget(env, offerings):
    listing = env.listing(offerings=offerings)
    listed = env.api.get("/api/admin/premium-listings", token=env.admin).json()
    one = env.api.get(f"/api/admin/premium-listings/{listing['_id']}", token=env.admin).json()
    assert listed[0]["budgetDisplayText"] == one["budgetDisplayText"]
    return one["budgetDisplayText"]


def offer(price, unit="month", enabled=True):
    return {"enabled": enabled, "startingPrice": price, "unit": unit}


@pytest.mark.parametrize("offerings,text", [
    ({"hot-desks": offer(9000), "private-offices": offer(125000)}, "₹9,000/month"),
    ({"hot-desks": offer(1250000)}, "₹12,50,000/month"),
    ({"hot-desks": offer(9000), "meeting-rooms": offer(500, "hr")}, "₹9,000/month"),
    ({"meeting-rooms": offer(500, "hr"), "event-spaces": offer(20000, "day")}, "₹500/hr"),
    ({"hot-desks": offer(9000, None)}, "₹9,000"),
    ({"hot-desks": offer(9000, "NA")}, "₹9,000"),
    ({"hot-desks": offer(9000, enabled=False)}, "Not provided"),
    ({"hot-desks": offer(None)}, "Not provided"),
    ({"hot-desks": offer(0)}, "Not provided"),
    ({"hot-desks": offer("call us")}, "Not provided"),
    ({}, "Not provided"),
])
def test_budget_text_states_only_what_is_recorded(env, offerings, text):
    assert budget(env, offerings) == text


@pytest.mark.parametrize("action,status,field", [
    ("needs-info", "NEEDS_INFO", "notes"), ("reject", "REJECTED", "reason"),
])
@pytest.mark.parametrize("send", ["body", "query"])
def test_reject_and_needs_info_accept_what_the_portal_sends(env, action, status, field, send):
    listing = env.listing()
    url = f"/api/admin/premium-listings/{listing['_id']}/{action}"
    kwargs = {"json": {field: "Please add photos"}} if send == "body" else \
        {"params": {field: "Please add photos"}}
    response = env.api.post(url, token=env.admin, **kwargs)
    assert response.status_code == 200, response.text
    after = env.db.premium_listings.find_one()
    assert after["verificationStatus"] == status
    assert after["adminNotes"] == "Please add photos"


@pytest.mark.parametrize("action", ["needs-info", "reject"])
def test_reject_and_needs_info_require_a_reason(env, action):
    listing = env.listing()
    url = f"/api/admin/premium-listings/{listing['_id']}/{action}"
    assert env.api.post(url, token=env.admin, json={}).status_code == 422
    assert env.db.premium_listings.find_one()["verificationStatus"] == "APPROVED_VERIFIED"


@pytest.mark.parametrize("action", ["needs-info", "reject"])
def test_a_rejected_listing_is_no_longer_public(env, action):
    listing = env.listing()
    url = f"/api/admin/premium-listings/{listing['_id']}/{action}"
    env.api.post(url, token=env.admin, json={"notes": "x", "reason": "x"})
    assert env.api.get("/api/public/listings").json()["items"] == []
    assert env.db.premium_listings.find_one()["isPublished"] is False


def test_approval_notes_sent_in_the_body_are_kept(env):
    listing = env.listing(published=False)
    url = f"/api/admin/premium-listings/{listing['_id']}/approve"
    assert env.api.post(url, token=env.admin, json={"notes": "Visited"}).status_code == 200
    after = env.db.premium_listings.find_one()
    assert after["adminNotes"] == "Visited" and after["isPublished"]


def test_approval_without_a_body_still_works(env):
    listing = env.listing(published=False)
    url = f"/api/admin/premium-listings/{listing['_id']}/approve"
    assert env.api.post(url, token=env.admin).status_code == 200


@pytest.mark.parametrize("action,body", [
    ("approve", {}), ("needs-info", {"notes": "x"}), ("reject", {"reason": "x"}),
])
def test_acting_on_a_missing_listing_is_not_found(env, action, body):
    url = f"/api/admin/premium-listings/{ObjectId()}/{action}"
    assert env.api.post(url, token=env.admin, json=body).status_code == 404


def test_partner_status_changes(env):
    partner_id, _ = env.partner(status="PENDING")
    url = f"/api/admin/partners/{partner_id}/status"
    assert env.api.patch(url, token=env.admin, json={"status": "ACTIVE"}).status_code == 200
    assert env.api.patch(url, token=env.admin, json={"status": "OWNER"}).status_code == 422
    assert env.api.patch(url, token=env.admin, json=[1]).status_code == 422
    bad = env.api.patch("/api/admin/partners/not-an-id/status", token=env.admin,
                        json={"status": "ACTIVE"})
    assert bad.status_code == 422


def test_analytics_export_cannot_inject_spreadsheet_formulas(env):
    event = {"eventId": "1", "eventName": "page_view", "timestamp": "2099-01-01T00:00:00Z",
             "sessionId": "=HYPERLINK(1)", "userRole": "anon", "path": "/x",
             "utmSource": "@SUM(1)", "utmCampaign": "+1"}
    assert env.api.post("/api/analytics/events", json={"events": [event]}).status_code == 201
    text = env.api.get("/api/analytics/export?end_date=2100-01-01T00:00:00Z", token=env.admin).text
    assert "'=HYPERLINK(1)" in text and "'@SUM(1)" in text


@pytest.mark.parametrize("by", ["listingId", "listingSlug"])
def test_events_about_a_listing_are_recorded(env, by):
    partner_id, _ = env.partner()
    listing = env.listing(partner_id)
    value = str(listing["_id"]) if by == "listingId" else listing["slugData"]["slug"]
    event = {"eventId": "1", "eventName": "listing_view", "timestamp": "2026-01-01T00:00:00Z",
             "sessionId": "s", "userRole": "anon", "path": "/spaces", by: value}
    response = env.api.post("/api/analytics/events", json={"events": [event]})
    assert response.status_code == 201, response.text
    assert env.db.analytics_events.find_one()["partnerId"] == partner_id
