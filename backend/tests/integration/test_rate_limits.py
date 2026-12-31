"""Limits on the public forms and sign-ins."""
from app.core.config import get_settings

from .conftest import PASSWORD

ENQUIRY = {"name": "Test Visitor", "phone": "9000000000", "source": "website"}


def sent_from(address):
    return {"CF-Connecting-IP": address}


def test_an_address_is_held_after_ten_enquiries_and_others_are_not(env):
    for _ in range(10):
        assert env.api.post("/api/public/leads", json=ENQUIRY, headers=sent_from("203.0.113.1")).status_code == 200
    held = env.api.post("/api/public/leads", json=ENQUIRY, headers=sent_from("203.0.113.1"))
    assert held.status_code == 429
    assert 0 < int(held.headers["Retry-After"]) <= 600
    assert held.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert env.db.leads.count_documents({}) == 10
    assert env.api.post("/api/public/leads", json=ENQUIRY, headers=sent_from("203.0.113.2")).status_code == 200


def test_the_visit_form_is_limited(env):
    listing = env.listing()
    body = {"name": "Test Visitor", "phone": "9000000000", "listingIds": [str(listing["_id"])],
            "preferredSlots": [{"date": "2099-01-15", "timeWindow": "Morning"}]}
    codes = [env.api.post("/api/public/site-visits", json=body).status_code for _ in range(11)]
    assert codes == [200] * 10 + [429]


def test_wrong_passwords_are_limited_and_right_ones_are_not_counted(env):
    _, _ = env.partner(email="owner@example.com")

    def sign_in(password):
        return env.api.post("/api/partner/auth/login",
                            json={"email": "owner@example.com", "password": password}).status_code

    assert [sign_in(PASSWORD) for _ in range(15)] == [200] * 15
    assert [sign_in("wrong-password") for _ in range(10)] == [401] * 10
    # Held even with the right password, or guessing could carry on until one worked
    assert sign_in(PASSWORD) == 429


def test_admin_sign_in_is_limited(env):
    body = {"email": get_settings().ADMIN_EMAIL, "password": "wrong-password"}
    codes = [env.api.post("/api/admin/auth/login", json=body).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]


def test_registration_is_limited(env):
    def register(n):
        return env.api.post("/api/partner/auth/register", json={
            "workspaceBrandName": "Test Brand", "contactName": "Test Person", "phone": "9000000000",
            "email": f"new{n}@example.com", "password": "synthetic-password"}).status_code

    assert [register(n) for n in range(11)] == [200] * 10 + [429]


def test_the_site_can_read_why_it_was_held(env):
    origin = get_settings().cors_origins_list[0]
    for _ in range(10):
        env.api.post("/api/public/leads", json=ENQUIRY)
    held = env.api.post("/api/public/leads", json=ENQUIRY, headers={"Origin": origin})
    assert held.status_code == 429
    assert held.headers["access-control-allow-origin"] == origin
    assert held.json()["error"]["message"] == "Too many attempts. Try again in 10 minutes."


def test_rejected_sends_count_too(env):
    codes = [env.api.post("/api/public/leads", json={}).status_code for _ in range(11)]
    assert codes == [422] * 10 + [429]
    assert env.db.leads.count_documents({}) == 0
