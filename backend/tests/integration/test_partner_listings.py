"""The partner's submit and edit workflow, with the shapes the site sends."""
import pytest


def photo(env, partner_id, name):
    return env.photo(f"kosmixspaces/kosmixspaces/partners/{partner_id}/hot-desks/{name}")


def submission(env, partner_id, **overrides):
    offering = {"type": "hot-desks", "title": "Hot Desks", "description": "Open seating",
                "features": [], "enabled": True, "startingPrice": 8000, "unit": "month",
                "capacity": {"min": 1, "max": 40}, "uploadProgress": {},
                "photos": [photo(env, partner_id, "a")]}
    offering.update(overrides.pop("offering", {}))
    body = {"displayName": "New Space", "overview": "A calm office for small teams.",
            "locality": "Saket", "city": "Delhi", "amenities": ["Parking"],
            "parking": "AVAILABLE", "powerBackup": True,
            "offerings": {"hot-desks": offering,
                          "meeting-rooms": {"type": "meeting-rooms", "enabled": False,
                                            "photos": [], "uploadProgress": {}}}}
    body.update(overrides)
    return body


def submit(env, token, body):
    return env.api.post("/api/partner/listings/submit", token=token, json=body)


def test_a_submission_is_stored_for_review(env):
    partner_id, token = env.partner()
    response = submit(env, token, submission(env, partner_id))
    assert response.status_code == 200, response.text
    stored = env.db.premium_listings.find_one()
    assert stored["verificationStatus"] == "PENDING_REVIEW" and not stored["isPublished"]
    assert stored["location"]["parking"] == "AVAILABLE" and stored["location"]["powerBackup"]
    assert len(stored["offerings"]["hot-desks"]["photos"]) == 1
    assert stored["offerings"]["hot-desks"]["startingPrice"] == 8000


def test_chosen_cover_photos_are_kept(env):
    partner_id, token = env.partner()
    cover = photo(env, partner_id, "cover")
    submit(env, token, submission(env, partner_id, heroPhotos=[cover]))
    stored = env.db.premium_listings.find_one()
    assert [p["publicId"] for p in stored["heroPhotos"]] == [cover["publicId"]]


@pytest.mark.parametrize("change", [
    {"overview": "short"}, {"displayName": "  "}, {"locality": ""}, {"offerings": {}},
    {"offering": {"photos": []}}, {"offering": {"enabled": False}},
    {"offering": {"photos": [{"url": "https://img.test/a.jpg"}]}},
    {"offering": {"startingPrice": "8000 onwards"}},
    {"offering": {"startingPrice": -1}}, {"offering": {"capacity": "forty"}},
    {"offerings": {"hot-desks.photos": {"enabled": True}}},
    {"offerings": {"hot-desks": "yes"}},
])
def test_an_incomplete_submission_is_refused_and_leaves_nothing(env, change):
    partner_id, token = env.partner()
    response = submit(env, token, submission(env, partner_id, **change))
    assert response.status_code == 422, response.text
    assert env.db.premium_listings.count_documents({}) == 0


def test_a_failed_write_leaves_no_half_made_listing(env, monkeypatch):
    from app.routers import premium_listings

    async def fail(**_):
        raise RuntimeError("database went away: secret-host:27017")

    monkeypatch.setattr(premium_listings, "update_offering", fail)
    partner_id, token = env.partner()
    response = submit(env, token, submission(env, partner_id))
    assert response.status_code == 500 and "secret-host" not in response.text
    assert env.db.premium_listings.count_documents({}) == 0


def submitted(env):
    partner_id, token = env.partner()
    listing_id = submit(env, token, submission(env, partner_id)).json()["listingId"]
    env.api.post(f"/api/admin/premium-listings/{listing_id}/approve", token=env.admin)
    return partner_id, token, listing_id


def edit_form(env, token, listing_id):
    """What the listing builder sends back when an existing listing is saved."""
    current = env.api.get(f"/api/partner/listings/{listing_id}", token=token).json()
    offerings = {name: {**value, "uploadProgress": {}}
                 for name, value in current["offerings"].items()}
    return {"displayName": current["displayName"], "locality": current["locality"],
            "city": current["city"], "overview": current["overview"],
            "amenities": current["amenities"], "offerings": offerings,
            "location": {"locality": current["locality"]}, "status": "pending",
            "parking": "AVAILABLE", "powerBackup": True, "internetSpeedMbps": None}


def put(env, token, listing_id, body):
    return env.api.put(f"/api/partner/listings/{listing_id}", token=token, json=body)


def test_saving_an_edit_keeps_the_listing_address(env):
    _, token, listing_id = submitted(env)
    before = env.db.premium_listings.find_one()["slugData"]["slug"]
    for _ in range(2):
        assert put(env, token, listing_id, edit_form(env, token, listing_id)).status_code == 200
        assert env.db.premium_listings.find_one()["slugData"]["slug"] == before


def test_renaming_gives_a_new_address_once(env):
    _, token, listing_id = submitted(env)
    assert put(env, token, listing_id, {"displayName": "Renamed Space"}).status_code == 200
    assert env.db.premium_listings.find_one()["slugData"]["slug"] == \
        "/listing/test-brand/saket/renamed-space"


def test_saving_an_edit_keeps_offering_changes_and_new_photos(env):
    partner_id, token, listing_id = submitted(env)
    form = edit_form(env, token, listing_id)
    form["offerings"]["hot-desks"]["startingPrice"] = 9500
    form["offerings"]["hot-desks"]["capacity"] = {"min": 1, "max": 60}
    form["offerings"]["hot-desks"]["photos"].append(photo(env, partner_id, "b"))
    response = put(env, token, listing_id, form)
    assert response.status_code == 200, response.text
    stored = env.db.premium_listings.find_one()
    desks = stored["offerings"]["hot-desks"]
    assert desks["startingPrice"] == 9500 and desks["capacity"]["max"] == 60
    assert [p["publicId"].rsplit("/", 1)[1] for p in desks["photos"]] == ["a", "b"]
    assert [p["order"] for p in desks["photos"]] == [0, 1]
    assert all(p["offeringType"] == "hot-desks" for p in desks["photos"])
    assert stored["verificationStatus"] == "PENDING" and not stored["isPublished"]


def test_an_edit_leaves_offerings_it_does_not_mention(env):
    _, token, listing_id = submitted(env)
    before = env.db.premium_listings.find_one()["offerings"]["hot-desks"]
    put(env, token, listing_id, {"offerings": {"meeting-rooms": {"enabled": True}}})
    put(env, token, listing_id, {"offerings": {"hot-desks": {"description": "Quieter"}}})
    offerings = env.db.premium_listings.find_one()["offerings"]
    assert offerings["meeting-rooms"]["enabled"] is True
    assert offerings["hot-desks"]["photos"] == before["photos"]
    assert offerings["hot-desks"]["startingPrice"] == before["startingPrice"]
    assert offerings["hot-desks"]["description"] == "Quieter"


@pytest.mark.parametrize("body", [
    {"offerings": {"saunas": {"enabled": True}}},
    {"offerings": {"hot-desks": {"startingPrice": "a lot"}}},
    {"offerings": {"hot-desks": {"photos": [{"url": "x"}]}}},
])
def test_a_bad_edit_changes_nothing(env, body):
    _, token, listing_id = submitted(env)
    response = put(env, token, listing_id, body)
    assert response.status_code == 422, response.text
    stored = env.db.premium_listings.find_one()
    assert stored["isPublished"] and stored["verificationStatus"] == "APPROVED_VERIFIED"


def test_empty_values_do_not_blank_required_fields(env):
    _, token, listing_id = submitted(env)
    response = put(env, token, listing_id, {"displayName": None, "overview": None,
                                            "locality": None, "city": None})
    assert response.status_code == 200, response.text
    stored = env.db.premium_listings.find_one()
    assert stored["displayName"] == "New Space" and stored["location"]["locality"] == "Saket"


def test_changing_photos_needs_approval_again(env, monkeypatch):
    from app.routers import premium_listings

    async def delete(_):
        return True

    monkeypatch.setattr(premium_listings, "delete_image", delete)
    partner_id, token, listing_id = submitted(env)
    public_id = "single-segment"
    env.db.premium_listings.update_one({}, {"$set": {
        "offerings.hot-desks.photos": [env.photo(public_id)]}})
    response = env.api.delete(
        f"/api/partner/listings/{listing_id}/offerings/hot-desks/photos/{public_id}",
        token=token)
    assert response.status_code == 200
    after = env.db.premium_listings.find_one()
    assert after["verificationStatus"] == "PENDING" and not after["isPublished"]


def test_resubmitting_takes_the_listing_off_the_site(env):
    _, token, listing_id = submitted(env)
    assert env.api.post(f"/api/partner/listings/{listing_id}/submit",
                        token=token).status_code == 200
    after = env.db.premium_listings.find_one()
    assert after["verificationStatus"] == "PENDING_REVIEW" and not after["isPublished"]


def test_availability_does_not_need_approval(env):
    _, token, listing_id = submitted(env)
    env.api.put(f"/api/partner/listings/{listing_id}/availability", token=token,
                json={"availability_status": "unavailable"})
    assert env.db.premium_listings.find_one()["isPublished"]


@pytest.mark.parametrize("method,suffix,body", [
    ("PUT", "", {"overview": "x"}), ("GET", "/compression-stats", None),
    ("PUT", "/availability", {"availability_status": "available"}),
    ("POST", "/submit", None), ("POST", "/save", None), ("POST", "/validate", None),
    ("PUT", "/basic-info", {}), ("PUT", "/location", {}),
    ("PUT", "/offerings/hot-desks", {}),
])
def test_a_bad_listing_id_is_a_client_error(env, method, suffix, body):
    _, token = env.partner()
    response = env.api.request(method, f"/api/partner/listings/not-an-id{suffix}",
                               token=token, json=body)
    assert response.status_code == 422, response.text


def test_reading_an_unknown_listing_is_not_found(env):
    _, token = env.partner()
    for listing_id in ("not-an-id", "(", ".*"):
        assert env.api.get(f"/api/partner/listings/{listing_id}",
                           token=token).status_code == 404


@pytest.mark.parametrize("query", ["page=0", "page=-1", "pageSize=0"])
def test_listing_paging_is_bounded(env, query):
    _, token = env.partner()
    assert env.api.get(f"/api/partner/listings?{query}", token=token).status_code == 422


def test_a_large_page_size_is_still_capped_not_refused(env):
    _, token = env.partner()
    assert env.api.get("/api/partner/listings?pageSize=500", token=token).status_code == 200


def test_health_does_not_describe_database_errors(env, monkeypatch):
    from app.db import mongodb

    class Broken:
        async def command(self, *_):
            raise RuntimeError("auth failed for secret-host:27017")

    monkeypatch.setattr(mongodb, "database", Broken())
    env.api.client = ("203.0.113.5", 50000)  # outside callers get the database check
    response = env.api.get("/health")
    assert response.json()["status"] == "degraded"
    assert "secret-host" not in response.text


def test_public_paging_is_bounded(env):
    for query in ("page=100000000000000000000", "pageSize=101", "page=0"):
        assert env.api.get(f"/api/public/listings?{query}").status_code == 422, query


def test_a_partner_cannot_attach_another_partners_photo(env):
    partner_id, token = env.partner()
    theirs = env.photo("kosmixspaces/kosmixspaces/partners/000000000000000000000000/hero/a")
    response = submit(env, token, submission(env, partner_id, offering={"photos": [theirs]}))
    assert response.status_code == 422 and env.db.premium_listings.count_documents({}) == 0
    _, token, listing_id = submitted(env)
    response = put(env, token, listing_id, {"offerings": {"hot-desks": {"photos": [theirs]}}})
    assert response.status_code == 422


def test_removing_a_photo_that_is_not_there_deletes_nothing(env, monkeypatch):
    from app.routers import premium_listings
    deleted = []

    async def delete(public_id):
        deleted.append(public_id)
        return True

    monkeypatch.setattr(premium_listings, "delete_image", delete)
    partner_id, token, listing_id = submitted(env)
    url = f"/api/partner/listings/{listing_id}/offerings/hot-desks/photos/"
    missing = f"temp/{partner_id}/never-added"
    assert env.api.delete(url + missing, token=token).status_code == 404
    assert deleted == []
    assert env.db.premium_listings.find_one()["isPublished"]


def test_a_cover_photo_survives_removal_from_its_offering(env, monkeypatch):
    from app.routers import premium_listings
    deleted = []

    async def delete(public_id):
        deleted.append(public_id)
        return True

    monkeypatch.setattr(premium_listings, "delete_image", delete)
    partner_id, token, listing_id = submitted(env)
    shared = photo(env, partner_id, "a")["publicId"]  # first photo doubles as the cover
    url = f"/api/partner/listings/{listing_id}/offerings/hot-desks/photos/{shared}"
    assert env.api.delete(url, token=token).status_code == 200
    stored = env.db.premium_listings.find_one()
    assert stored["offerings"]["hot-desks"]["photos"] == [] and stored["heroPhotos"]
    assert deleted == []


def test_reordering_some_photos_keeps_the_rest(env):
    partner_id, token, listing_id = submitted(env)
    put(env, token, listing_id, {"offerings": {"hot-desks": {"photos": [
        photo(env, partner_id, name) for name in "abc"]}}})
    response = env.api.put(
        f"/api/partner/listings/{listing_id}/offerings/hot-desks/photos/reorder",
        token=token, json=[photo(env, partner_id, "c")["publicId"]])
    assert response.status_code == 200, response.text
    stored = env.db.premium_listings.find_one()["offerings"]["hot-desks"]["photos"]
    assert [p["publicId"].rsplit("/", 1)[1] for p in stored] == ["c", "a", "b"]


@pytest.mark.parametrize("suffix,body,check", [
    ("/basic-info", {"overview": "A quieter, brighter office."},
     lambda doc: doc["overview"] == "A quieter, brighter office."),
    ("/location", {"parkingNotes": "Basement"},
     lambda doc: doc["location"]["parkingNotes"] == "Basement"),
    ("/offerings/hot-desks", {"startingPrice": 9100},
     lambda doc: doc["offerings"]["hot-desks"]["startingPrice"] == 9100),
])
def test_step_by_step_edits_save_and_need_approval(env, suffix, body, check):
    _, token, listing_id = submitted(env)
    response = env.api.put(f"/api/partner/listings/{listing_id}{suffix}", token=token, json=body)
    assert response.status_code == 200, response.text
    after = env.db.premium_listings.find_one()
    assert check(after) and after["verificationStatus"] == "PENDING" and not after["isPublished"]


@pytest.mark.parametrize("suffix,body", [
    ("/basic-info", {"displayName": 5}), ("/location", {"parking": {"$ne": 1}}),
])
def test_step_by_step_edits_reject_wrong_types(env, suffix, body):
    _, token, listing_id = submitted(env)
    response = env.api.put(f"/api/partner/listings/{listing_id}{suffix}", token=token, json=body)
    assert response.status_code == 422, response.text
    assert env.db.premium_listings.find_one()["isPublished"]


def test_validate_save_and_compression_stats_still_answer(env, monkeypatch):
    from app.routers import premium_listings

    async def stats(public_ids):
        return {"total_images": len(public_ids)}

    monkeypatch.setattr(premium_listings, "get_compression_stats", stats)
    _, token, listing_id = submitted(env)
    base = f"/api/partner/listings/{listing_id}"
    assert env.api.post(f"{base}/validate", token=token).json()["isValid"]
    assert env.api.get(f"{base}/compression-stats", token=token).status_code == 200
    assert env.api.post(f"{base}/save", token=token).json()["wasApproved"]
    assert not env.db.premium_listings.find_one()["isPublished"]


def test_uploads_accept_only_known_offering_types(env, monkeypatch):
    from app.routers import premium_listings
    folders = []

    async def upload(file, folder, tags=None):
        folders.append(folder)
        return env.photo(f"{folder}/x")

    monkeypatch.setattr(premium_listings, "upload_image", upload)
    partner_id, token = env.partner()

    def send(offering_type):
        return env.api.post("/api/partner/upload-photo", token=token,
                            data={"offering_type": offering_type},
                            files={"file": ("a.jpg", b"x", "image/jpeg")})

    assert send("hot-desks").status_code == 200 and send("hero").status_code == 200
    assert send("../../blogs").status_code == 422
    assert folders == [f"kosmixspaces/partners/{partner_id}/{kind}"
                       for kind in ("hot-desks", "hero")]


def test_admin_availability_and_delete(env):
    listing = env.listing()
    url = f"/api/admin/premium-listings/{listing['_id']}"
    response = env.api.put(f"{url}/availability", token=env.admin,
                           json={"availability_status": "unavailable"})
    assert response.status_code == 200, response.text
    assert env.db.premium_listings.find_one()["availabilityStatus"] == "unavailable"
    assert env.api.delete(url, token=env.admin).status_code == 200
    assert env.db.premium_listings.count_documents({}) == 0
    assert env.api.delete(url, token=env.admin).status_code == 404


def test_admin_finds_a_listing_by_its_slug(env):
    listing = env.listing()
    slug = listing["slugData"]["slug"]
    response = env.api.get(f"/api/admin/premium-listings/{listing['_id']}", token=env.admin)
    assert response.json()["slug"] == slug


def test_a_new_submission_is_counted_as_pending_review(env):
    _, token = env.partner()
    partner_id = str(env.db.partners.find_one()["_id"])
    assert submit(env, token, submission(env, partner_id)).status_code == 200
    stats = env.api.get("/api/partner/listings/stats", token=token).json()
    assert stats["totalListings"] == 1 and stats["pendingReview"] == 1


def test_a_huge_partner_page_number_is_a_client_error(env):
    response = env.api.get("/api/admin/partners?page=100000000000000000000", token=env.admin)
    assert response.status_code == 422
