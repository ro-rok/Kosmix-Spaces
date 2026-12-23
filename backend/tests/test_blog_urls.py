"""Generated blog URLs and canonical links."""
import asyncio

from bson import ObjectId

from app.models.blog import BlogCreateRequest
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
