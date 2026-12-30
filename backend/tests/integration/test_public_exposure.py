"""Nothing internal may reach a visitor who is not signed in."""
from datetime import datetime

from bson import ObjectId

SENTINEL = "SENTINEL-PRIVATE"


def private_listing(env):
    """A published listing where every private value contains the sentinel."""
    photo = {**env.photo("seed/a"), "publicId": f"{SENTINEL}-public-id",
             "variants": {"thumb": f"{SENTINEL}-variant"}, "tags": [f"{SENTINEL}-tag"]}
    return env.listing(
        adminNotes=f"{SENTINEL} admin note", rejectionReason=f"{SENTINEL} rejection",
        contactName=f"{SENTINEL} contact", phone=f"{SENTINEL} phone", viewCount=987654,
        heroPhotos=[photo],
        location={"locality": "Saket", "city": "Delhi", "exactAddress": f"{SENTINEL} address",
                  "wifiDetails": f"{SENTINEL} wifi", "specialInstructions": f"{SENTINEL} code"},
    )


def blog(env, **overrides):
    doc = {
        "_id": ObjectId(), "authorId": f"{SENTINEL}-author", "title": "A post",
        "slug": "/blog/a-post", "excerpt": "About offices", "status": "published",
        "contentBlocks": [{"type": "image", "content": "",
                           "image": {**env.photo("blog/a"), "publicId": f"{SENTINEL}-block-id",
                                     "tags": [f"{SENTINEL}-tag"], "altText": "A desk",
                                     "caption": "Desk"}}],
        "categories": ["Guides"], "tags": ["office"],
        "featuredImage": {**env.photo("blog/f"), "publicId": f"{SENTINEL}-featured-id",
                          "altText": "Hall", "caption": ""},
        "associatedWorkspaces": [{
            "workspaceId": str(ObjectId()), "slug": "/listing/a/b/c", "displayName": "Space",
            "locality": "Saket", "city": "Delhi", "customDescription": None,
            "workspaceImages": [{**env.photo("seed/w"), "publicId": f"{SENTINEL}-ws-id"}],
        }],
        "editorNotes": f"{SENTINEL} editor note",
        "analytics": {"viewCount": 987654},
        "seoMetadata": {"metaTitle": "A post", "metaDescription": "About offices",
                        "canonicalUrl": "https://kosmixspaces.in/blog/a-post",
                        "editor": f"{SENTINEL} seo editor"},
        "publishedAt": datetime(2026, 1, 2), "createdAt": datetime(2026, 1, 1),
        "updatedAt": datetime(2026, 1, 3), "wordCount": 400, "isFeatured": False,
    }
    doc.update(overrides)
    env.db.blogs.insert_one(doc)
    return doc


def assert_clean(response):
    assert response.status_code == 200, response.text
    assert SENTINEL not in response.text, response.text
    assert "987654" not in response.text


def test_listing_routes_hide_private_fields(env):
    listing = private_listing(env)
    private_listing(env)  # a second one, so "related" has something to return
    slug = listing["slugData"]["slug"].removeprefix("/listing/")
    for path in ("/api/public/listings", "/api/public/listings?sort=budget_low",
                 "/api/public/listings?query=Test", "/api/public/featured",
                 f"/api/public/listings/{slug}", f"/api/public/listings/{slug}/related"):
        assert_clean(env.api.get(path))


def test_related_listings_do_not_reveal_an_unpublished_listing(env):
    hidden = env.listing(published=False)
    env.listing()
    slug = hidden["slugData"]["slug"].removeprefix("/listing/")
    assert env.api.get(f"/api/public/listings/{slug}/related").status_code == 404


def test_blog_detail_and_list_hide_internal_fields(env):
    blog(env)
    for path in ("/api/public/blogs", "/api/public/blogs/a-post", "/api/public/blogs/categories"):
        assert_clean(env.api.get(path))


def test_blog_detail_keeps_what_the_site_renders(env):
    blog(env)
    body = env.api.get("/api/public/blogs/a-post").json()
    assert body["blogId"] and body["title"] == "A post" and body["slug"] == "/blog/a-post"
    assert body["wordCount"] == 400 and body["publishedAt"]
    assert body["categories"] == ["Guides"] and body["tags"] == ["office"]
    assert body["featuredImage"]["url"] and body["featuredImage"]["altText"] == "Hall"
    block = body["contentBlocks"][0]
    assert block["type"] == "image" and block["image"]["altText"] == "A desk"
    workspace = body["associatedWorkspaces"][0]
    assert workspace["displayName"] == "Space" and workspace["workspaceImages"][0]["url"]
    assert body["seoMetadata"]["canonicalUrl"] == "https://kosmixspaces.in/blog/a-post"


def test_blog_list_keeps_the_card_fields(env):
    blog(env)
    card = env.api.get("/api/public/blogs").json()["blogs"][0]
    assert card["blogId"] and card["title"] == "A post" and card["wordCount"] == 400
    assert card["featuredImage"]["url"] and card["associatedWorkspaces"][0]["slug"]


def test_unpublished_posts_stay_private(env):
    blog(env, status="draft")
    assert env.api.get("/api/public/blogs/a-post").status_code == 404
    assert env.api.get("/api/public/blogs").json()["blogs"] == []


def locality(env, status, name):
    env.db.localities.insert_one({
        "id": name.lower(), "name": name, "displayName": name, "cityId": "delhi",
        "cityName": "Delhi", "status": status, "popular": False, "metroConnected": False,
        "addedBy": f"{SENTINEL}-partner", "addedByType": "PARTNER",
        "approvedBy": f"{SENTINEL}-admin", "rejectedBy": f"{SENTINEL}-admin",
        "rejectionReason": f"{SENTINEL} reason", "listingCount": 0, "enquiryCount": 0,
        "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow(),
    })


def test_public_locality_routes_show_only_approved_without_internal_fields(env):
    env.db.cities.insert_one({"id": "delhi", "name": "Delhi", "displayName": "Delhi",
                              "isActive": True, "metroAvailable": True,
                              "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow()})
    locality(env, "APPROVED", "Saket")
    locality(env, "PENDING", "Unreviewed")
    locality(env, "REJECTED", "Refused")
    for path in ("/api/locations/localities", "/api/locations/localities?status=PENDING",
                 "/api/locations/localities?status=REJECTED", "/api/locations/localities/search",
                 "/api/locations/localities/search?status=REJECTED", "/api/public/localities",
                 "/api/locations/localities-legacy"):
        response = env.api.get(path)
        assert_clean(response)
        assert "Unreviewed" not in response.text and "Refused" not in response.text, path
    assert "Saket" in env.api.get("/api/locations/localities").text


def test_admin_still_sees_every_locality_in_full(env):
    locality(env, "PENDING", "Unreviewed")
    body = env.api.get("/api/admin/localities/search", token=env.admin).json()
    assert body["localities"][0]["addedBy"] == f"{SENTINEL}-partner"


def test_search_suggestions_work(env):
    env.db.localities.insert_one({
        "id": "saket", "name": "Saket", "displayName": "Saket", "cityId": "delhi", "cityName": "Delhi",
        "status": "APPROVED", "popular": True, "metroConnected": True,
        "addedByType": "SYSTEM", "listingCount": 0, "enquiryCount": 0,
        "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow()})
    env.db.cities.insert_one({"id": "delhi", "name": "Delhi", "displayName": "Delhi",
                              "isActive": True, "metroAvailable": True,
                              "createdAt": datetime.utcnow(), "updatedAt": datetime.utcnow()})
    env.listing(displayName="Saket Studio")
    env.listing(displayName="Saket Hidden", published=False)
    response = env.api.get("/api/public/search/suggestions?query=sak")
    assert response.status_code == 200, response.text
    texts = [item["text"] for item in response.json()["suggestions"]]
    assert "Saket" in texts and "Saket Hidden" not in texts
    by_name = env.api.get("/api/public/search/suggestions?query=Studio")
    assert [item["text"] for item in by_name.json()["suggestions"]] == ["Saket Studio"]


def test_a_scheduled_post_waits_for_its_time(env):
    blog(env, scheduledFor=datetime(2099, 1, 1))
    assert env.api.get("/api/public/blogs/a-post").status_code == 404
    assert env.api.get("/api/public/blogs").json()["blogs"] == []
    assert env.api.get("/api/public/blogs/categories").json() == []
    assert "/blog/a-post" not in env.api.get("/sitemap.xml").text
    env.db.blogs.update_one({}, {"$set": {"scheduledFor": datetime(2020, 1, 1)}})
    assert env.api.get("/api/public/blogs/a-post").status_code == 200
    assert env.api.get("/api/public/blogs?search=post").json()["total"] == 1
