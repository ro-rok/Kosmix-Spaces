"""Design preferences belong to their signed-in owner, debug is off unless asked for,
and a new password is never silently cut short."""
import bcrypt
import pytest

from app.core.config import Settings
from app.core.security import hash_password

PREFS = "/api/design-system/preferences"


def register(env, password, email="new@example.com"):
    return env.api.post("/api/partner/auth/register", json={
        "workspaceBrandName": "New Brand", "contactName": "Test Person",
        "phone": "9000000000", "email": email, "password": password})


def save(env, user_id, token=None, **query):
    return env.api.put(f"{PREFS}/{user_id}", token=token, params=query,
                       json={"preferences": {}})


# --- design preferences -------------------------------------------------------

def test_anonymous_cannot_read_or_write_preferences(env):
    partner_id, _ = env.partner()
    assert env.api.get(f"{PREFS}/{partner_id}").status_code in (401, 403)
    assert save(env, partner_id).status_code in (401, 403)
    assert env.db.user_design_preferences.count_documents({}) == 0


def test_an_account_reaches_only_its_own_preferences(env):
    first, first_token = env.partner()
    second, second_token = env.partner()
    assert save(env, first, first_token).status_code == 200
    assert env.api.get(f"{PREFS}/{first}", token=first_token).json()["data"]["userId"] == first
    for response in (env.api.get(f"{PREFS}/{first}", token=second_token),
                     save(env, first, second_token),
                     env.api.get(f"{PREFS}/{first}", token=env.admin),
                     save(env, first, env.admin)):
        assert response.status_code == 403
    assert env.db.user_design_preferences.count_documents({}) == 1


def test_the_account_type_comes_from_the_token_not_the_caller(env):
    partner_id, token = env.partner()
    assert save(env, partner_id, token, user_type="admin").status_code == 200
    assert env.db.user_design_preferences.find_one()["userType"] == "partner"


def test_suspended_partner_loses_preferences(env):
    partner_id, token = env.partner(status="SUSPENDED")
    assert save(env, partner_id, token).status_code == 403


def test_config_does_not_hand_out_another_accounts_preferences(env):
    first, first_token = env.partner()
    _, second_token = env.partner()
    assert save(env, first, first_token).status_code == 200
    query = {"user_id": first, "user_type": "partner"}
    for token in (None, second_token, "not-a-token"):
        response = env.api.get("/api/design-system/config", token=token, params=query)
        assert response.status_code == 200
        assert response.json()["data"]["userPreferences"] is None
    own = env.api.get("/api/design-system/config", token=first_token, params=query)
    assert own.json()["data"]["userPreferences"]["userId"] == first


# --- debug --------------------------------------------------------------------

def settings(monkeypatch, **variables):
    monkeypatch.delenv("DEBUG", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    for name, value in variables.items():
        monkeypatch.setenv(name, value)
    return Settings(_env_file=None)


def test_debug_is_off_when_nothing_is_set(monkeypatch):
    assert settings(monkeypatch).debug is False


@pytest.mark.parametrize("variables", [{"APP_ENV": "dev"}, {"DEBUG": "true"}])
def test_debug_can_be_switched_on_for_local_work(monkeypatch, variables):
    assert settings(monkeypatch, **variables).debug is True


@pytest.mark.parametrize("name", ["prod", "production"])
def test_debug_is_off_in_production(monkeypatch, name):
    assert settings(monkeypatch, APP_ENV=name).debug is False


# --- long passwords -----------------------------------------------------------

@pytest.mark.parametrize("password", ["a" * 73, "é" * 37, "🔑" * 19])
def test_a_new_password_over_72_bytes_is_refused(env, password):
    response = register(env, password)
    assert response.status_code == 422
    assert "72 bytes" in response.text
    assert env.db.partners.count_documents({}) == 0
    with pytest.raises(ValueError):
        hash_password(password)


@pytest.mark.parametrize("password", ["a" * 72, "é" * 36])
def test_a_password_of_exactly_72_bytes_works(env, password):
    assert register(env, password).status_code in (200, 201)
    login = env.api.post("/api/partner/auth/login",
                         json={"email": "new@example.com", "password": password})
    assert login.status_code == 200


def test_an_older_account_with_a_longer_password_still_signs_in(env):
    partner_id, _ = env.partner(email="old@example.com")
    password = "b" * 90
    older = bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()
    env.db.partners.update_one({"email": "old@example.com"}, {"$set": {"passwordHash": older}})
    login = env.api.post("/api/partner/auth/login",
                         json={"email": "old@example.com", "password": password})
    assert login.status_code == 200
    assert env.db.partners.find_one({"email": "old@example.com"})["passwordHash"] == older
