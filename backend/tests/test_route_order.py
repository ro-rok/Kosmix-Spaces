"""The detail route's {slug:path} must not swallow the /related sub-route."""
from conftest import SLUG


def test_related_route_is_reachable(client):
    response = client.get(f"/api/public/listings/{SLUG}/related")
    assert response.status_code == 200
    assert set(response.json()) == {"items", "total"}
