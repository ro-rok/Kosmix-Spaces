"""The real application over a disposable MongoDB.

A `mongod` is started on a free local port with an empty temporary directory and
is stopped when the tests end. Each test starts with an empty database. Nothing reads or
writes any other database, and every value below is made up.

`mongod` is taken from $MONGOD_BIN, then PATH, then the download cache used by
mongodb-memory-server. Without one, these tests are skipped with a message, or fail
when REQUIRE_MONGOD is set.
"""
import asyncio
import os
import re
import shutil
import socket
import subprocess
import time
import uuid
from datetime import datetime
from pathlib import Path

import httpx
import pytest
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import MongoClient

from app.core import rate_limit
from app.core.security import create_access_token, hash_password
from app.db import mongodb
from app.db.indexes import create_indexes
from app.main import app
from app.services import sitemap_service
from app.services.analytics_service import get_analytics_service

PASSWORD = "synthetic-password"


def _find_mongod():
    configured = os.environ.get("MONGOD_BIN") or shutil.which("mongod")
    if configured:
        return configured
    cached = sorted(
        (path for path in Path.home().glob(".cache/mongodb-binaries/mongod*")
         if path.is_file() and os.access(path, os.X_OK)),
        key=lambda path: [int(part) for part in re.findall(r"\d+", path.name)])
    return str(cached[-1]) if cached else None


def _free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@pytest.fixture(scope="session")
def mongo_url(tmp_path_factory):
    binary = _find_mongod()
    if not binary:
        # A release run sets REQUIRE_MONGOD so that a missing server fails instead of skipping
        stop = pytest.fail if os.environ.get("REQUIRE_MONGOD") else pytest.skip
        stop("No mongod found. Set MONGOD_BIN to run the integration tests.")
    port = _free_port()
    process = subprocess.Popen(
        [binary, "--dbpath", str(tmp_path_factory.mktemp("mongo")), "--port", str(port),
         "--bind_ip", "127.0.0.1", "--quiet"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    url = f"mongodb://127.0.0.1:{port}"
    try:
        deadline = time.time() + 30
        while True:
            try:
                MongoClient(url, serverSelectionTimeoutMS=200).admin.command("ping")
                break
            except Exception:
                if process.poll() is not None or time.time() > deadline:
                    raise RuntimeError("The disposable mongod did not start")
        yield url
    finally:
        process.terminate()
        process.wait(timeout=30)


class Api:
    """Sends requests to the app on one event loop, as Motor requires."""

    def __init__(self, loop):
        self.loop = loop
        self.client = ("127.0.0.1", 50000)

    def request(self, method, path, token=None, headers=None, **kwargs):
        headers = dict(headers or {})
        if token:
            headers["Authorization"] = f"Bearer {token}"

        async def send():
            transport = httpx.ASGITransport(app=app, raise_app_exceptions=False,
                                            client=self.client)
            async with httpx.AsyncClient(transport=transport, base_url="http://test",
                                         follow_redirects=True) as http:
                return await http.request(method, path, headers=headers, **kwargs)

        return self.loop.run_until_complete(send())

    def get(self, path, **kwargs):
        return self.request("GET", path, **kwargs)

    def post(self, path, **kwargs):
        return self.request("POST", path, **kwargs)

    def put(self, path, **kwargs):
        return self.request("PUT", path, **kwargs)

    def patch(self, path, **kwargs):
        return self.request("PATCH", path, **kwargs)

    def delete(self, path, **kwargs):
        return self.request("DELETE", path, **kwargs)


@pytest.fixture(scope="session")
def database_name(mongo_url):
    """One database with the app's real indexes, emptied before every test."""
    name = f"wp01_{uuid.uuid4().hex}"
    loop = asyncio.new_event_loop()
    motor = AsyncIOMotorClient(mongo_url, io_loop=loop)
    previous, mongodb.database = mongodb.database, motor[name]
    try:
        loop.run_until_complete(create_indexes())
    finally:
        mongodb.database = previous
        motor.close()
        loop.close()
    return name


@pytest.fixture
def env(mongo_url, database_name, monkeypatch):
    """An empty database and a client for the app."""
    sync = MongoClient(mongo_url)
    database = sync[database_name]
    for collection in database.list_collection_names():
        database[collection].delete_many({})
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    motor = AsyncIOMotorClient(mongo_url, io_loop=loop)
    monkeypatch.setattr(mongodb, "database", motor[database_name])
    monkeypatch.setattr(get_analytics_service(), "_db", None)
    sitemap_service.invalidate_sitemap_cache()
    rate_limit.reset()
    try:
        yield Env(Api(loop), database)
    finally:
        sync.close()
        motor.close()
        loop.close()
        sitemap_service.invalidate_sitemap_cache()


class Env:
    def __init__(self, api, db):
        self.api = api
        self.db = db

    def partner(self, status="ACTIVE", brand="Test Brand", email=None):
        """Add a partner and return (id, token)."""
        partner_id = ObjectId()
        email = email or f"{partner_id}@example.com"
        self.db.partners.insert_one({
            "_id": partner_id, "workspaceBrandName": brand, "contactName": "Test Person",
            "phone": "9000000000", "email": email, "passwordHash": hash_password(PASSWORD),
            "status": status, "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow(),
        })
        return str(partner_id), create_access_token(
            {"sub": email, "role": "PARTNER", "partnerId": str(partner_id)})

    @property
    def admin(self):
        return create_access_token({"sub": "admin@example.com", "role": "ADMIN", "adminId": "admin"})

    def listing(self, partner_id=None, published=True, **overrides):
        """Add a listing and return its document."""
        listing_id = ObjectId()
        offering = {
            "type": "private-offices", "title": "Private Offices", "description": "Cabins",
            "features": [], "enabled": True, "startingPrice": 12000, "unit": "month",
            "capacity": {"min": 2, "max": 8}, "photos": [self.photo(f"seed/{listing_id}")],
        }
        doc = {
            "_id": listing_id,
            "partnerId": ObjectId(partner_id) if partner_id else ObjectId(),
            "displayName": "Test Space",
            "overview": "A calm office for small teams.",
            "slugData": {"slug": f"/listing/test-brand/saket/space-{listing_id}"},
            "location": {"locality": "Saket", "city": "Delhi", "parking": "NONE",
                         "powerBackup": False},
            "offerings": {"private-offices": offering},
            "heroPhotos": [], "amenities": ["WiFi"], "highlights": [],
            "verificationStatus": "APPROVED_VERIFIED" if published else "PENDING",
            "isPublished": published, "viewCount": 0, "enquiryCount": 0,
            "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow(),
        }
        doc.update(overrides)
        self.db.premium_listings.insert_one(doc)
        return doc

    @staticmethod
    def photo(public_id):
        return {"url": f"https://img.test/{public_id}.jpg", "publicId": public_id,
                "width": 800, "height": 600, "bytes": 1000, "format": "jpg"}
