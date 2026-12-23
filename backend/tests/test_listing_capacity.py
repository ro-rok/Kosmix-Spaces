"""Seat capacity shown on listings, and the team size filter that relies on it."""
import pytest

from app.services.listing_search import parse_team_size
from app.services.premium_listing_service import get_seat_range


def offering(capacity, enabled=True):
    return {"enabled": enabled, "capacity": capacity}


@pytest.mark.parametrize("offerings, expected", [
    # Saved by the listing builder
    ({"private-offices": offering({"min": 4, "max": 250})}, (4, 250)),
    # Migrated from the old listing format
    ({"private-offices": offering({"minSeats": 2, "maxSeats": 10})}, (2, 10)),
    # Widest range across desks and offices
    ({"private-offices": offering({"min": 6, "max": 23}),
      "dedicated-desks": offering({"min": 1, "max": 12})}, (1, 23)),
    # Meeting rooms and event spaces are not seats...
    ({"private-offices": offering({"min": 10, "max": 40}),
      "meeting-rooms": offering({"min": 1, "max": 8}),
      "event-spaces": offering({"min": 40, "max": 200})}, (10, 40)),
    # ...unless that is all the venue offers
    ({"event-spaces": offering({"min": 40, "max": 200})}, (40, 200)),
    ({"private-offices": offering({"min": 1, "max": 90}, enabled=False),
      "hot-desks": offering({"min": 1, "max": 5})}, (1, 5)),
    ({"private-offices": offering("about ten"), "hot-desks": offering({"min": "x"})}, (None, None)),
    ({}, (None, None)),
])
def test_seat_range(offerings, expected):
    assert get_seat_range(offerings) == expected


@pytest.mark.parametrize("value, expected", [
    ("6-15", (6, 15)), ("50+", (50, None)), ("12", (12, 12)),
])
def test_parse_team_size(value, expected):
    assert parse_team_size(value) == expected


@pytest.mark.parametrize("value", ["", "many", "6-", "1-2-3", "+"])
def test_parse_team_size_rejects_other_formats(value):
    with pytest.raises(ValueError):
        parse_team_size(value)


def test_listing_shows_its_stored_capacity(client, db):
    db.premium_listings.doc["offerings"]["private-offices"]["capacity"] = {"min": 4, "max": 70}
    for path in ("/api/public/listings", "/api/partner/listings"):
        listing = client.get(path).json()["items"][0]
        assert (listing["seatCapacityMin"], listing["seatCapacityMax"]) == (4, 70)


@pytest.mark.parametrize("capacity, team_size, found", [
    ({"min": 6, "max": 23}, "1-5", False),
    ({"min": 6, "max": 23}, "6-15", True),
    ({"min": 6, "max": 23}, "16-30", True),
    ({"min": 6, "max": 23}, "31-50", False),
    ({"min": 6, "max": 23}, "50%2B", False),
    ({"min": 6, "max": 80}, "50%2B", True),
    ({"minSeats": 2, "maxSeats": 10}, "6-15", True),
    ({"min": 6, "max": 23}, "not-a-size", True),
])
@pytest.mark.parametrize("parameter", ["teamSize", "teamSizeBand"])
def test_team_size_filter(client, db, parameter, capacity, team_size, found):
    db.premium_listings.doc["offerings"]["private-offices"]["capacity"] = capacity
    items = client.get(f"/api/public/listings?{parameter}={team_size}").json()["items"]
    assert bool(items) is found


def test_event_space_does_not_match_a_large_team_when_desks_are_small(client, db):
    offerings = db.premium_listings.doc["offerings"]
    offerings["event-spaces"] = offering({"min": 1, "max": 200})
    assert client.get("/api/public/listings?teamSize=50%2B").json()["items"] == []

    offerings["private-offices"]["enabled"] = False
    assert len(client.get("/api/public/listings?teamSize=50%2B").json()["items"]) == 1
