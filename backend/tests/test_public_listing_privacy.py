"""Public listing routes must only return allow-listed fields.

Every private value in the sample listing (see conftest.py) contains 'SECRET'.
"""
import pytest

from conftest import LISTING_ID, SESSION, SLUG

LISTING_FIELDS = {
    "listingId", "slug", "displayName", "overview", "locality", "city", "exactAddress",
    "approximateCoordinates", "nearMetro", "metroNote", "metroDetails", "accessHours",
    "weekendAccess", "twentyFourSevenAccess", "parking", "parkingNotes", "powerBackup",
    "internetSpeedMbps", "houseRules", "amenities", "highlights", "offerings", "heroPhotos",
    "workspaceTypes", "budgetBand", "seatCapacityMin", "seatCapacityMax",
    "availabilityStatus", "dealTags", "pricingMode", "gstInvoiceAvailable",
    "meetingRoomsAddon", "verificationStatus", "status", "createdAt", "updatedAt",
    "seoMetadata",
}
OFFERING_FIELDS = {
    "type", "title", "description", "features", "enabled", "startingPrice", "unit",
    "budgetBand", "photos", "capacity", "availability",
}
PHOTO_FIELDS = {"url", "width", "height", "format", "order"}


def assert_public(listing):
    assert set(listing) <= LISTING_FIELDS
    for offering in listing["offerings"].values():
        assert set(offering) <= OFFERING_FIELDS
        assert set(offering["capacity"]) <= {"min", "max", "minSeats", "maxSeats", "seats", "capacity"}
        for photo in offering["photos"]:
            assert set(photo) == PHOTO_FIELDS
    for photo in listing["heroPhotos"]:
        assert set(photo) == PHOTO_FIELDS
    assert set(listing["seoMetadata"]) == {"metaTitle", "canonicalUrl"}


@pytest.mark.parametrize("path", [
    "/api/public/listings",
    "/api/public/listings?sort=budget_low",
    "/api/public/featured",
])
def test_public_collections_only_return_allowed_fields(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert "SECRET" not in response.text
    assert_public(response.json()["items"][0])


def test_public_detail_only_returns_allowed_fields(client):
    response = client.get(f"/api/public/listings/{SLUG}")
    assert response.status_code == 200
    assert "SECRET" not in response.text
    assert_public(response.json())


def test_public_page_still_gets_what_it_renders(client):
    listing = client.get(f"/api/public/listings/{SLUG}").json()
    assert listing["listingId"] == str(LISTING_ID)
    assert listing["slug"] == f"/listing/{SLUG}"
    assert listing["verificationStatus"] == "APPROVED_VERIFIED"
    assert listing["heroPhotos"][0]["url"] == "https://img.test/a.jpg"
    assert listing["offerings"]["private-offices"]["startingPrice"] == 12000
    assert listing["offerings"]["private-offices"]["features"] == ["Quiet"]
    assert listing["workspaceTypes"] == ["private-offices"]
    assert listing["seoMetadata"]["metaTitle"] == "Test Space"


def test_public_coordinates_are_rounded(client):
    expected = {"lat": 28.52, "lng": 77.21}
    page = client.get("/api/public/listings").json()
    detail = client.get(f"/api/public/listings/{SLUG}").json()
    assert page["items"][0]["approximateCoordinates"] == expected
    assert detail["approximateCoordinates"] == expected


def test_exact_address_needs_an_enquiry_from_the_same_session(client, db):
    path = f"/api/public/listings/{SLUG}"
    assert client.get(path, headers=SESSION).json()["exactAddress"] is None

    db.leads.docs.append({"listingSlug": SLUG, "sessionId": SESSION["X-Session-ID"]})
    assert client.get(path, headers={"X-Session-ID": "other"}).json()["exactAddress"] is None

    revealed = client.get(path, headers=SESSION)
    assert revealed.json()["exactAddress"] == "SECRET 12 Private Road"
    assert "admin note" not in revealed.text
    assert_public(revealed.json())


def test_untidy_records_do_not_break_the_public_list(client, db):
    db.premium_listings.doc.update(heroPhotos=["https://img.test/plain.jpg"], amenities=None)
    db.premium_listings.doc["location"]["approximateCoordinates"] = {"lat": None, "lng": "x"}
    db.premium_listings.doc["offerings"]["private-offices"]["capacity"] = "about ten"
    response = client.get("/api/public/listings")
    assert response.status_code == 200
    listing = response.json()["items"][0]
    assert listing["heroPhotos"] == ["https://img.test/plain.jpg"]
    assert listing["approximateCoordinates"] is None


@pytest.mark.parametrize("path, pick", [
    ("/api/partner/listings", lambda body: body["items"][0]),
    (f"/api/partner/listings/{LISTING_ID}", lambda body: body),
    ("/api/admin/premium-listings", lambda body: body[0]),
    (f"/api/admin/premium-listings/{LISTING_ID}", lambda body: body),
])
def test_partner_and_admin_keep_internal_fields(client, path, pick):
    response = client.get(path)
    assert response.status_code == 200
    listing = pick(response.json())
    assert listing["adminNotes"] == "SECRET admin note"
    assert listing["specialInstructions"] == "SECRET door code"
    assert listing["wifiDetails"] == "SECRET wifi password"
    assert listing["viewCount"] == 41
    assert listing["heroPhotos"][0]["publicId"] == "SECRET-public-id"
