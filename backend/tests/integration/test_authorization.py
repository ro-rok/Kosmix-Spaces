"""Who may call what, and whose data they may touch."""
from datetime import datetime, timedelta

import pytest
from bson import ObjectId
from jose import jwt

from app.core.security import create_access_token
from integration.conftest import PASSWORD

ADMIN_ROUTES = [
    ("GET", "/api/admin/partners"), ("GET", "/api/admin/premium-listings"),
    ("GET", "/api/admin/leads"), ("GET", "/api/admin/site-visits"),
    ("GET", "/api/admin/blogs/"), ("GET", "/api/admin/localities"),
    ("GET", "/api/admin/analytics/overview"), ("GET", "/api/analytics/export"),
    ("GET", "/api/admin/sitemap/stats"), ("GET", "/api/performance/performance/cache/stats"),
    ("PUT", "/api/design-system/config"), ("GET", "/api/design-system/export"),
    ("POST", "/api/design-system/import"), ("POST", "/api/design-system/reset"),
    ("GET", "/api/design-system/metrics"),
]


@pytest.mark.parametrize("method,path", ADMIN_ROUTES)
def test_admin_routes_refuse_visitors_and_partners(env, method, path):
    _, partner = env.partner()
    body = {} if method != "GET" else None
    assert env.api.request(method, path, json=body).status_code in (401, 403)
    assert env.api.request(method, path, token=partner, json=body).status_code == 403


def test_bad_tokens_are_refused(env):
    partner_id, _ = env.partner()
    claims = {"sub": "a@example.com", "role": "ADMIN", "adminId": "admin"}
    expired = create_access_token(claims, expires_delta=timedelta(minutes=-1))
    forged = jwt.encode({**claims, "exp": datetime.utcnow() + timedelta(hours=1)},
                        "another-secret", algorithm="HS256")
    unsigned = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJyb2xlIjoiQURNSU4iLCJhZG1pbklkIjoiYWRtaW4ifQ."
    for token in (expired, forged, unsigned, "not-a-token"):
        assert env.api.get("/api/admin/leads", token=token).status_code == 401


def submission(env, name="New Space"):
    photo = env.photo("kosmixspaces/kosmixspaces/partners/x/hot-desks/a")
    return {
        "displayName": name, "overview": "A calm office for small teams.",
        "locality": "Saket", "city": "Delhi", "amenities": ["WiFi"],
        "offerings": {"hot-desks": {"type": "hot-desks", "title": "Hot Desks",
                                    "description": "Open seating", "features": [],
                                    "enabled": True, "startingPrice": 8000, "unit": "month",
                                    "capacity": {"min": 1, "max": 40}, "photos": [photo],
                                    "uploadProgress": {}}},
    }


@pytest.mark.parametrize("status", ["PENDING", "SUSPENDED"])
def test_only_active_partners_can_change_listings(env, status):
    partner_id, token = env.partner(status=status)
    listing = env.listing(partner_id, published=False)
    base = f"/api/partner/listings/{listing['_id']}"
    attempts = [
        env.api.post("/api/partner/listings/submit", token=token, json=submission(env)),
        env.api.put(base, token=token, json={"overview": "Changed by the partner."}),
        env.api.put(f"{base}/offerings/private-offices", token=token, json={"enabled": False}),
        env.api.put(f"{base}/basic-info", token=token, json={"overview": "Changed."}),
        env.api.put(f"{base}/location", token=token, json={"parking": "FREE"}),
        env.api.put(f"{base}/availability", token=token,
                    json={"availability_status": "unavailable"}),
        env.api.post(f"{base}/submit", token=token),
        env.api.post(f"{base}/save", token=token),
        env.api.post("/api/partner/upload-photo", token=token,
                     files={"file": ("a.jpg", b"x", "image/jpeg")}),
        env.api.post("/api/locations/localities", token=token,
                     json={"name": "New Area", "cityId": "delhi"}),
    ]
    assert [r.status_code for r in attempts] == [403] * len(attempts)
    assert env.db.premium_listings.count_documents({}) == 1
    assert env.db.premium_listings.find_one()["overview"] == "A calm office for small teams."


def test_pending_partner_can_still_read_their_account(env):
    _, token = env.partner(status="PENDING")
    assert env.api.get("/api/partner/auth/me", token=token).status_code == 200
    assert env.api.get("/api/partner/listings", token=token).status_code == 200


@pytest.mark.parametrize("gone", ["SUSPENDED", "DELETED"])
def test_a_token_stops_working_when_the_account_is_suspended_or_deleted(env, gone):
    partner_id, token = env.partner()
    env.listing(partner_id)
    if gone == "DELETED":
        env.db.partners.delete_one({"_id": ObjectId(partner_id)})
    else:
        env.db.partners.update_one({"_id": ObjectId(partner_id)}, {"$set": {"status": gone}})
    for path in ("/api/partner/auth/me", "/api/partner/listings", "/api/partner/listings/stats",
                 "/api/partner/analytics/overview"):
        assert env.api.get(path, token=token).status_code == 403, path


def test_partners_cannot_touch_each_others_listings(env):
    owner_id, _ = env.partner()
    _, intruder = env.partner(brand="Other Brand")
    listing = env.listing(owner_id)
    base = f"/api/partner/listings/{listing['_id']}"
    offering = f"{base}/offerings/private-offices"
    attempts = [
        env.api.get(base, token=intruder),
        env.api.put(base, token=intruder, json={"overview": "Taken over."}),
        env.api.put(offering, token=intruder, json={"enabled": False}),
        env.api.put(f"{base}/basic-info", token=intruder, json={"overview": "Taken over."}),
        env.api.put(f"{base}/location", token=intruder, json={"parking": "FREE"}),
        env.api.put(f"{base}/availability", token=intruder,
                    json={"availability_status": "unavailable"}),
        env.api.post(f"{base}/submit", token=intruder),
        env.api.post(f"{base}/save", token=intruder),
        env.api.delete(f"{offering}/photos/seed", token=intruder),
        env.api.put(f"{offering}/photos/reorder", token=intruder, json=[]),
    ]
    assert [r.status_code for r in attempts] == [404] * len(attempts)
    after = env.db.premium_listings.find_one({"_id": listing["_id"]})
    assert after["overview"] == listing["overview"] and after["isPublished"]


def test_a_partner_cannot_approve_or_reassign_a_listing(env):
    partner_id, token = env.partner()
    listing = env.listing(partner_id, published=False)
    response = env.api.put(
        f"/api/partner/listings/{listing['_id']}", token=token,
        json={"verificationStatus": "APPROVED_VERIFIED", "isPublished": True,
              "partnerId": str(ObjectId()), "adminNotes": "self approved",
              "overview": "A calm office, updated."})
    assert response.status_code == 200
    after = env.db.premium_listings.find_one()
    assert after["verificationStatus"] == "PENDING" and not after["isPublished"]
    assert str(after["partnerId"]) == partner_id and "adminNotes" not in after


@pytest.fixture
def cloud(monkeypatch):
    """Record what would have been deleted or moved in the image store."""
    from app.routers import premium_listings
    from app.services import cloudinary_service

    calls = {"deleted": [], "moved": []}

    async def delete(public_id):
        calls["deleted"].append(public_id)
        return True

    async def move(partner_id, listing_id, temp_public_ids, offering_type=None):
        calls["moved"].extend(temp_public_ids)
        return []

    monkeypatch.setattr(premium_listings, "delete_image", delete)
    monkeypatch.setattr(cloudinary_service, "move_temporary_photos_to_listing", move)
    return calls


def test_removing_a_photo_never_deletes_another_partners_image(env, cloud):
    partner_id, token = env.partner()
    victim = "kosmixspaces/kosmixspaces/partners/000000000000000000000000/hero/victim"
    listing = env.listing(partner_id, offerings={"private-offices": {
        "enabled": True, "photos": [env.photo(victim.replace("/", "_"))]}})
    public_id = victim.replace("/", "_")
    response = env.api.delete(
        f"/api/partner/listings/{listing['_id']}/offerings/private-offices/photos/{public_id}",
        token=token)
    assert response.status_code == 200
    assert cloud["deleted"] == []


def test_removing_your_own_photo_still_deletes_it(env, cloud):
    partner_id, token = env.partner()
    own = f"temp/{partner_id}/own"
    listing = env.listing(partner_id)
    for public_id in ("kosmixspaces/kosmixspaces/partners/{}/hero/a".format(partner_id), own):
        response = env.api.delete(f"/api/partner/delete-photo/{public_id}", token=token)
        assert response.status_code == 200
    assert len(cloud["deleted"]) == 2


def test_delete_photo_refuses_a_path_that_only_mentions_the_partner(env, cloud):
    partner_id, token = env.partner()
    response = env.api.delete(
        f"/api/partner/delete-photo/brand/blogs/x-partners/{partner_id}-copy", token=token)
    assert response.status_code == 403 and cloud["deleted"] == []


def test_temporary_photos_can_only_be_moved_by_their_owner(env, cloud):
    partner_id, token = env.partner()
    listing = env.listing(partner_id, published=False)
    url = f"/api/partner/listings/{listing['_id']}/move-temp-photos"
    other = "kosmixspaces/temp/000000000000000000000000/a"
    assert env.api.post(url, token=token, json={"temp_photos": [other]}).status_code == 403
    assert cloud["moved"] == []
    own = f"kosmixspaces/temp/{partner_id}/a"
    assert env.api.post(url, token=token, json={"temp_photos": [own]}).status_code == 200
    assert cloud["moved"] == [own]


def test_partners_see_only_their_own_conversion_figures(env):
    _, token = env.partner()
    assert env.api.get("/api/analytics/funnel", token=token).status_code == 403
    assert env.api.get("/api/analytics/funnel", token=env.admin).status_code == 200
    assert env.api.get("/api/partner/analytics/funnel", token=token).status_code == 200


def register(env, email, password="long-enough"):
    return env.api.post("/api/partner/auth/register", json={
        "workspaceBrandName": "Brand", "contactName": "Person", "phone": "9000000000",
        "email": email, "password": password})


def login(env, email, password):
    return env.api.post("/api/partner/auth/login", json={"email": email, "password": password})


def test_registration_waits_for_approval_and_ignores_a_chosen_status(env):
    response = env.api.post("/api/partner/auth/register", json={
        "workspaceBrandName": "Brand", "contactName": "Person", "phone": "9000000000",
        "email": "new@example.com", "password": "long-enough", "status": "ACTIVE"})
    assert response.status_code == 200 and response.json()["status"] == "PENDING"


def test_an_email_with_a_plus_sign_can_sign_in(env):
    env.partner(email="first+work@example.com")
    assert login(env, "first+work@example.com", PASSWORD).status_code == 200
    assert login(env, "First+Work@example.com", PASSWORD).status_code == 200


def test_an_email_is_never_matched_as_a_pattern(env):
    env.partner(email="abc@example.com")
    assert login(env, "a.c@example.com", PASSWORD).status_code == 401
    assert login(env, "a|z@example.com", PASSWORD).status_code == 401


def test_one_account_per_email_whatever_the_capitals(env):
    assert register(env, "owner@example.com").status_code == 200
    assert register(env, "Owner@example.com").status_code == 409
    assert env.db.partners.count_documents({}) == 1


def test_registration_requires_a_password_and_names(env):
    assert register(env, "a@example.com", password="12345").status_code == 422
    blank = env.api.post("/api/partner/auth/register", json={
        "workspaceBrandName": "  ", "contactName": "", "phone": "",
        "email": "b@example.com", "password": "long-enough"})
    assert blank.status_code == 422
    assert env.db.partners.count_documents({}) == 0


def test_server_errors_do_not_carry_exception_text(env, monkeypatch):
    from app.routers import premium_listings

    async def fail(_):
        raise RuntimeError("cloud-api-secret-host")

    monkeypatch.setattr(premium_listings, "delete_image", fail)
    partner_id, token = env.partner()
    response = env.api.delete(f"/api/partner/delete-photo/temp/{partner_id}/a", token=token)
    assert response.status_code == 500 and "secret" not in response.text


def test_a_password_is_never_echoed_back(env):
    response = register(env, "not-an-email", password="hunter2-secret")
    assert response.status_code == 422 and "hunter2" not in response.text
    missing = env.api.post("/api/partner/auth/register", json={"password": "hunter2-secret"})
    assert missing.status_code == 422 and "hunter2" not in missing.text
    short = register(env, "a@example.com", password="12345")
    assert short.status_code == 422 and '"12345"' not in short.text


def test_validation_errors_carry_the_keys_the_site_reads(env):
    error = register(env, "not-an-email").json()["error"]["details"]["errors"][0]
    assert error["loc"] == ["body", "email"] and error["msg"] and error["field"] == "body.email"
