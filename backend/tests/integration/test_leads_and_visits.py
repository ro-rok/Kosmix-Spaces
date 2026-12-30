"""Enquiries, visit requests and the admin lists of both."""
from datetime import date, datetime, timedelta

import pytest
from bson import ObjectId

from app.services import visit_service


def visit(listing_id, **overrides):
    body = {
        "name": "Test Visitor", "phone": "9000000000", "email": "visitor@example.com",
        "listingIds": [str(listing_id)], "visitorCount": 2,
        "preferredSlots": [{"date": (date.today() + timedelta(days=2)).isoformat(),
                            "timeWindow": "11:00 AM - 12:00 PM"}],
    }
    body.update(overrides)
    return body


def nothing_stored(env):
    return env.db.leads.count_documents({}) == 0 and env.db.site_visits.count_documents({}) == 0


def test_a_visit_request_stores_one_lead_and_one_visit(env):
    listing = env.listing()
    response = env.api.post("/api/public/site-visits", json=visit(listing["_id"]))
    assert response.status_code == 200, response.text
    stored = env.db.site_visits.find_one()
    assert stored["listingIds"] == [listing["_id"]]
    assert env.db.leads.find_one()["_id"] == stored["leadId"]
    assert env.db.premium_listings.find_one()["enquiryCount"] == 1


@pytest.mark.parametrize("listing_ids,status", [
    ([], 422), (["not-an-id"], 422), (["brand/saket/test-space"], 422),
    ([str(ObjectId())], 404),
])
def test_bad_listing_ids_store_nothing(env, listing_ids, status):
    env.listing()
    response = env.api.post("/api/public/site-visits", json=visit("x", listingIds=listing_ids))
    assert response.status_code == status, response.text
    assert nothing_stored(env)


def test_one_bad_id_among_good_ones_stores_nothing(env):
    listing = env.listing()
    response = env.api.post("/api/public/site-visits", json=visit(
        "x", listingIds=[str(listing["_id"]), "not-an-id"]))
    assert response.status_code == 422 and nothing_stored(env)


def test_an_unpublished_listing_cannot_be_visited(env):
    listing = env.listing(published=False)
    response = env.api.post("/api/public/site-visits", json=visit(listing["_id"]))
    assert response.status_code == 404 and nothing_stored(env)


@pytest.mark.parametrize("slots", [
    [], [{"date": "tomorrow", "timeWindow": "morning"}],
    [{"date": "2026-02-30", "timeWindow": "morning"}],
    [{"date": "2020-01-01", "timeWindow": "morning"}],
    [{"date": "2099-01-01", "timeWindow": "   "}],
    [{"date": "2099-01-01"}], [{"timeWindow": "morning"}],
])
def test_bad_slots_store_nothing(env, slots):
    listing = env.listing()
    response = env.api.post("/api/public/site-visits",
                            json=visit(listing["_id"], preferredSlots=slots))
    assert response.status_code == 422, response.text
    assert nothing_stored(env)


@pytest.mark.parametrize("field,value", [
    ("name", ""), ("name", "   "), ("phone", ""), ("visitorCount", 0),
    ("visitorCount", -3), ("name", "n" * 1000), ("name", {"$ne": None}),
])
def test_bad_details_store_nothing(env, field, value):
    listing = env.listing()
    response = env.api.post("/api/public/site-visits",
                            json=visit(listing["_id"], **{field: value}))
    assert response.status_code == 422, response.text
    assert nothing_stored(env)


def test_malformed_json_is_a_validation_error(env):
    response = env.api.post("/api/public/site-visits", content=b"{",
                            headers={"Content-Type": "application/json"})
    assert response.status_code == 422 and nothing_stored(env)


def test_an_empty_email_field_is_accepted_as_no_email(env):
    listing = env.listing()
    response = env.api.post("/api/public/site-visits", json=visit(listing["_id"], email=""))
    assert response.status_code == 200, response.text


def test_a_failed_visit_write_leaves_no_lead_behind(env, monkeypatch):
    listing = env.listing()

    async def fail(_):
        raise RuntimeError("database went away: secret-host:27017")

    from app.routers import premium_public
    monkeypatch.setattr(premium_public, "create_visit_request", fail)
    response = env.api.post("/api/public/site-visits", json=visit(listing["_id"]))
    assert response.status_code == 500
    assert "secret-host" not in response.text
    assert nothing_stored(env)


def test_a_failed_counter_does_not_fail_a_saved_request(env, monkeypatch):
    listing = env.listing()

    async def fail(_):
        raise RuntimeError("counter failed")

    from app.routers import premium_public
    monkeypatch.setattr(premium_public, "increment_listing_enquiry", fail)
    assert env.api.post("/api/public/site-visits",
                        json=visit(listing["_id"])).status_code == 200
    slug = listing["slugData"]["slug"]
    enquiry = env.api.post("/api/public/leads", json={
        "name": "A", "phone": "9000000000", "listingSlug": slug})
    assert enquiry.status_code == 200, enquiry.text
    assert env.db.leads.count_documents({}) == 2 and env.db.site_visits.count_documents({}) == 1


def test_an_enquiry_is_stored_with_what_was_asked_for(env):
    response = env.api.post("/api/public/leads", json={
        "name": "Test Visitor", "phone": "9000000000", "email": "", "teamSizeBand": "6-15",
        "preferredLocalities": ["Saket"], "gstInvoiceRequired": True,
        "meetingRoomsAddon": True, "status": "BOOKED", "assignedTo": "someone",
        "_id": "abc"})
    assert response.status_code == 200, response.text
    lead = env.db.leads.find_one()
    assert lead["status"] == "NEW" and "assignedTo" not in lead
    assert lead["gstInvoiceRequired"] and lead["meetingRoomsAddon"]
    assert response.json()["leadId"] == str(lead["_id"])


@pytest.mark.parametrize("body", [
    {}, {"name": "", "phone": "9000000000"}, {"name": "A", "phone": " "},
    {"name": "A", "phone": "9", "notes": "n" * 10001},
    {"name": "A", "phone": "9", "email": "not-an-email"},
])
def test_bad_enquiries_are_not_stored(env, body):
    assert env.api.post("/api/public/leads", json=body).status_code == 422
    assert env.db.leads.count_documents({}) == 0


def seed_leads(env, count, same_time=True):
    moment = datetime(2026, 1, 1)
    env.db.leads.insert_many([
        {"name": f"Lead {i}", "phone": "9000000000", "status": "NEW",
         "createdAt": moment if same_time else moment + timedelta(minutes=i),
         "updatedAt": moment}
        for i in range(count)])


def test_lead_pages_cover_every_lead_once_and_report_the_total(env):
    seed_leads(env, 45)
    seen = []
    for page in (1, 2, 3):
        response = env.api.get(f"/api/admin/leads?page={page}&pageSize=20", token=env.admin)
        assert response.status_code == 200
        assert response.headers["X-Total-Count"] == "45"
        assert response.headers["X-Total-Pages"] == "3"
        assert response.headers["X-Page"] == str(page)
        assert response.headers["X-Page-Size"] == "20"
        seen += [lead["leadId"] for lead in response.json()]
    assert len(seen) == 45 and len(set(seen)) == 45


def test_lead_pages_beyond_the_end_are_empty(env):
    seed_leads(env, 3)
    response = env.api.get("/api/admin/leads?page=9", token=env.admin)
    assert response.json() == [] and response.headers["X-Total-Count"] == "3"
    empty = env.api.get("/api/admin/leads?status=BOOKED", token=env.admin)
    assert empty.json() == [] and empty.headers["X-Total-Pages"] == "0"


@pytest.mark.parametrize("query", [
    "page=0", "page=-1", "pageSize=0", "pageSize=101", "page=abc",
    "page=100000000000000000000",
])
def test_lead_page_values_are_bounded(env, query):
    assert env.api.get(f"/api/admin/leads?{query}", token=env.admin).status_code == 422


def test_the_browser_may_read_the_paging_headers(env):
    response = env.api.get("/api/admin/leads", token=env.admin,
                           headers={"Origin": "http://localhost:3000"})
    exposed = response.headers.get("access-control-expose-headers", "")
    assert "X-Total-Count" in exposed


def test_visit_pages_report_the_total(env):
    listing = env.listing()
    for _ in range(3):
        env.api.post("/api/public/site-visits", json=visit(listing["_id"]))
    response = env.api.get("/api/admin/site-visits?pageSize=2", token=env.admin)
    assert response.headers["X-Total-Count"] == "3" and len(response.json()) == 2


@pytest.mark.parametrize("method,path,body", [
    ("PATCH", "/api/admin/leads/not-an-id", {"status": "NEW"}),
    ("PATCH", "/api/admin/site-visits/not-an-id", {"status": "CONFIRMED"}),
    ("GET", "/api/admin/site-visits?leadId=not-an-id", None),
])
def test_bad_ids_in_admin_lists_are_client_errors(env, method, path, body):
    response = env.api.request(method, path, token=env.admin, json=body)
    assert response.status_code == 422, response.text


def test_admin_lead_values_used_by_the_portal_are_still_accepted(env):
    seed_leads(env, 1)
    lead_id = env.db.leads.find_one()["_id"]
    response = env.api.patch(f"/api/admin/leads/{lead_id}", token=env.admin,
                             json={"status": "IN_PROGRESS", "priority": "HIGH"})
    assert response.status_code == 200 and response.json()["status"] == "IN_PROGRESS"
