"""Every filter on the Explore page must narrow the public listings.

The sample listing (see conftest.py) is "Test Space" in Saket, Delhi: a private
office at 12,000 a month, with WiFi and no meeting rooms.
"""
import pytest


def found(client, query):
    response = client.get(f"/api/public/listings?{query}")
    assert response.status_code == 200
    return bool(response.json()["items"])


@pytest.mark.parametrize("query, expected", [
    ("", True),
    # Search text: every word, anywhere, including part-typed words
    ("query=test", True),
    ("query=sak", True),
    ("query=delhi%20space", True),
    ("query=space%20noida", False),
    ("query=.*", False),
    ("query=%28", False),
    # City
    ("city=Delhi", True),
    ("city=Noida&city=Delhi", True),
    ("city=Noida", False),
    # Locality, by ID or name
    ("locality=saket", True),
    ("locality=Saket", True),
    ("locality=nehru-place&locality=saket", True),
    ("locality=nehru-place", False),
    ("locality=unknown", False),
    ("locality=other-locality", False),
    # Budget
    ("budgetBand=10k-20k", True),
    ("budgetBand=5k-10k&budgetBand=10k-20k", True),
    ("budgetBandId=5k-10k,10k-20k", True),
    ("budgetBand=5k-10k", False),
    ("budgetBand=80k%2B", False),
    # Offerings and amenities
    ("privateOffice=true", True),
    ("meetingRooms=true", False),
    ("amenities=WiFi", True),
    ("amenities=WiFi&amenities=Parking", False),
    ("amenities=WiFi,Parking", False),
    ("verifiedOnly=true", True),
    # Together
    ("query=test&city=Delhi&locality=saket&budgetBand=10k-20k&teamSize=6-15&privateOffice=true&amenities=WiFi", True),
    ("query=test&city=Delhi&locality=saket&budgetBand=5k-10k&teamSize=6-15", False),
])
def test_filters(client, query, expected):
    assert found(client, query) is expected


def test_same_locality_name_in_another_city_is_not_matched(client, db):
    db.premium_listings.doc["location"].update(locality="Sector 62", city="Gurugram")
    assert not found(client, "locality=sector-62")
    db.premium_listings.doc["location"]["city"] = "Noida"
    assert found(client, "locality=sector-62")


def test_other_locality_finds_unlisted_areas(client, db):
    db.premium_listings.doc["location"]["locality"] = "Mohan Estate"
    assert found(client, "locality=other-locality")


@pytest.mark.parametrize("unit, expected", [("month", True), (None, True), ("day", False), ("hr", False)])
def test_budget_ignores_hourly_and_daily_prices(client, db, unit, expected):
    db.premium_listings.doc["offerings"]["private-offices"]["unit"] = unit
    assert found(client, "budgetBand=10k-20k") is expected


def test_budget_ignores_meeting_room_and_disabled_prices(client, db):
    offerings = db.premium_listings.doc["offerings"]
    offerings["meeting-rooms"] = {"enabled": True, "startingPrice": 6000, "unit": "month"}
    offerings["hot-desks"] = {"enabled": False, "startingPrice": 6000, "unit": "month"}
    assert not found(client, "budgetBand=5k-10k")
