"""Generated blog URLs and canonical links."""
import asyncio

from bson import ObjectId

from app.core.config import get_settings
from app.models.blog import BlogCreateRequest, BlogSEOUpdateRequest
from app.routers import blogs


class Collection:
    def __init__(self):
        self.doc = None

    async def find_one(self, query):
        return self.doc if "_id" in query else None

    async def insert_one(self, doc):
        self.doc = {**doc, "_id": ObjectId()}
        return type("Result", (), {"inserted_id": self.doc["_id"]})


class Database:
    def __init__(self):
        self.blogs = Collection()


def test_slug_ignores_spaces_around_the_title(monkeypatch):
    async def no_workspaces(*_):
        return []

    monkeypatch.setattr(blogs, "_resolve_workspaces", no_workspaces)
    db = Database()

    request = BlogCreateRequest(title="      Desks & Cabins  ")
    asyncio.run(blogs.create_blog(request, db=db, current_admin={}))

    assert db.blogs.doc["slug"] == "/blog/desks-cabins"


def test_default_canonical_url_uses_the_site_domain(monkeypatch):
    saved = {}

    class Existing:
        async def find_one(self, *_):
            return {"_id": ObjectId(), "title": "Desks", "slug": "/blog/desks"}

        async def update_one(self, _, update):
            saved.update(update["$set"]["seoMetadata"])

    db = type("Db", (), {"blogs": Existing()})()
    request = BlogSEOUpdateRequest()
    asyncio.run(blogs.update_blog_seo(str(ObjectId()), request, db=db, current_admin={}))

    assert saved["canonicalUrl"] == f"{get_settings().SITE_URL}/blog/desks"
