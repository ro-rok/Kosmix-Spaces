"""Facilities sent with a new listing must be stored, not replaced by defaults."""
import asyncio

from bson import ObjectId

from app.services import premium_listing_service as service


def test_new_listing_keeps_parking_and_power_backup(monkeypatch):
    stored = []

    class Collection:
        async def find_one(self, *_):
            return {"workspaceBrandName": "Brand"}

        async def insert_one(self, doc):
            stored.append(doc)
            return type("Result", (), {"inserted_id": doc["_id"]})

    class Database:
        partners = premium_listings = Collection()

    async def unique_slug(*_):
        return {"slug": "/listing/brand/saket/space"}

    monkeypatch.setattr(service, "get_database", lambda: Database())
    monkeypatch.setattr(service, "ensure_unique_slug", unique_slug)

    asyncio.run(service.create_premium_listing(str(ObjectId()), {
        "displayName": "Space", "overview": "A calm office.", "locality": "Saket",
        "parking": "AVAILABLE", "powerBackup": True,
    }))

    assert stored[0]["location"]["parking"] == "AVAILABLE"
    assert stored[0]["location"]["powerBackup"] is True
