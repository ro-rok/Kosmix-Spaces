"""The admin visit list names the person and the offices."""
from datetime import date, timedelta

from app.core.config import get_settings
from app.core.security import create_access_token


def admin_token():
    return create_access_token({"sub": get_settings().ADMIN_EMAIL, "role": "ADMIN", "adminId": "admin"})


def request_a_visit(env, listing):
    response = env.api.post("/api/public/site-visits", json={
        "name": "Test Visitor", "phone": "9000000000", "email": "visitor@example.com",
        "listingIds": [str(listing["_id"])],
        "preferredSlots": [{"date": (date.today() + timedelta(days=2)).isoformat(), "timeWindow": "Morning"}],
    })
    assert response.status_code == 200, response.text


def test_the_list_and_an_update_say_who_asked_and_for_which_office(env):
    listing = env.listing()
    request_a_visit(env, listing)
    visit = env.api.get("/api/admin/site-visits", token=admin_token()).json()[0]
    assert visit["contact"] == {"name": "Test Visitor", "phone": "9000000000", "email": "visitor@example.com"}
    assert visit["listings"] == [{
        "listingId": str(listing["_id"]), "displayName": listing["displayName"],
        "locality": listing["location"]["locality"], "city": listing["location"]["city"]}]
    updated = env.api.patch(f"/api/admin/site-visits/{visit['visitRequestId']}",
                            json={"status": "CONFIRMED"}, token=admin_token()).json()
    assert updated["contact"] == visit["contact"] and updated["listings"] == visit["listings"]


def test_a_removed_office_or_lead_does_not_break_the_list(env):
    listing = env.listing()
    request_a_visit(env, listing)
    env.db.premium_listings.delete_many({})
    env.db.leads.delete_many({})
    visit = env.api.get("/api/admin/site-visits", token=admin_token()).json()[0]
    assert visit["contact"] is None
    assert visit["listings"] == [{"listingId": str(listing["_id"]), "displayName": "", "locality": "", "city": ""}]
