"""The sitemap lists the blog index and published articles alongside listings."""
import asyncio
from datetime import datetime

from app.services import sitemap_service


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, length=None):
        return self.docs


class Collection:
    def __init__(self, docs):
        self.docs = docs
        self.query = None

    def find(self, query, *_):
        self.query = query
        return Cursor(self.docs)


def test_sitemap_includes_blog_urls(monkeypatch):
    blogs = Collection([{"slug": "/blog/a-desk:-story", "updatedAt": datetime(2026, 1, 2)}])

    class Database:
        premium_listings = Collection([])

    Database.blogs = blogs
    monkeypatch.setattr(sitemap_service, "get_database", lambda: Database())

    xml = asyncio.run(sitemap_service.generate_sitemap_xml())

    site = sitemap_service.settings.SITE_URL
    assert f"<loc>{site}/blog</loc>" in xml
    assert f"<loc>{site}/blog/a-desk:-story</loc>" in xml
    assert blogs.query == {"status": "published"}
