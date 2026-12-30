"""JWT authentication and password hashing."""
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from bson import ObjectId
from jose import JWTError, jwt
import bcrypt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.config import get_settings
from app.core.errors import UnauthorizedError, ForbiddenError
from app.db.mongodb import get_database

settings = get_settings()


class _Bearer(HTTPBearer):
    """A missing or non-bearer header has always been 403 here; newer FastAPI says 401."""

    def make_not_authenticated_error(self) -> HTTPException:
        return HTTPException(status_code=403, detail="Not authenticated")


security = _Bearer(scheme_name="HTTPBearer")


# bcrypt reads only the first 72 bytes of a password
BCRYPT_MAX_BYTES = 72
PASSWORD_TOO_LONG = (
    "Password is too long: use at most 72 bytes "
    "(accented letters and emoji count as more than one).")


def hash_password(password: str) -> str:
    """Hash a new password. One that bcrypt would cut short is refused."""
    password_bytes = password.encode('utf-8')
    if len(password_bytes) > BCRYPT_MAX_BYTES:
        raise ValueError(PASSWORD_TOO_LONG)
    return bcrypt.hashpw(password_bytes, bcrypt.gensalt()).decode('utf-8')


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against a hash.

    Accounts created before long passwords were refused were hashed from the first
    72 bytes, so the same cut is made here and they can still sign in.
    """
    try:
        password_bytes = plain_password.encode('utf-8')[:BCRYPT_MAX_BYTES]
        return bcrypt.checkpw(password_bytes, hashed_password.encode('utf-8'))
    except Exception:
        return False


def create_access_token(
    data: Dict[str, Any],
    expires_delta: Optional[timedelta] = None
) -> str:
    """Create a JWT access token."""
    to_encode = data.copy()
    
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=settings.JWT_ACCESS_TTL_MIN)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(
        to_encode,
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALG
    )
    return encoded_jwt


def decode_token(token: str) -> Dict[str, Any]:
    """Decode and validate a JWT token."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALG]
        )
        return payload
    except JWTError:
        raise UnauthorizedError("Invalid token")


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> Dict[str, Any]:
    """Get current user from JWT token."""
    token = credentials.credentials
    payload = decode_token(token)
    if payload.get("role") == "PARTNER":
        payload["partnerStatus"] = await _usable_partner_status(payload.get("partnerId"))
    return payload


async def _usable_partner_status(partner_id: Optional[str]) -> str:
    """The account's status now: a token must not outlive a suspension or deletion."""
    partner = None
    if partner_id and ObjectId.is_valid(partner_id):
        partner = await get_database().partners.find_one(
            {"_id": ObjectId(partner_id)}, {"status": 1})
    if not partner or partner.get("status") == "SUSPENDED":
        raise ForbiddenError("This account can no longer be used. Please contact support.")
    return partner.get("status")


async def require_partner(
    current_user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    """Require partner role."""
    if current_user.get("role") != "PARTNER":
        raise ForbiddenError("Partner access required")
    if not current_user.get("partnerId"):
        raise ForbiddenError("Invalid partner token")
    return current_user


async def require_active_partner(
    current_user: Dict[str, Any] = Depends(require_partner)
) -> Dict[str, Any]:
    """Require an approved partner, for anything that changes data."""
    if current_user.get("partnerStatus") != "ACTIVE":
        raise ForbiddenError(
            "Your account is waiting for approval. You can submit once it is approved.")
    return current_user


async def require_admin(
    current_user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    """Require admin role."""
    if current_user.get("role") != "ADMIN":
        raise ForbiddenError("Admin access required")
    if not current_user.get("adminId"):
        raise ForbiddenError("Invalid admin token")
    return current_user


# Alias functions for backward compatibility
async def verify_admin_token(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> Dict[str, Any]:
    """Verify admin token (alias for require_admin)."""
    current_user = await get_current_user(credentials)
    return await require_admin(current_user)


async def verify_partner_token(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> Dict[str, Any]:
    """Verify partner token (alias for require_partner)."""
    current_user = await get_current_user(credentials)
    return await require_partner(current_user)


async def get_current_partner(
    current_user: Dict[str, Any] = Depends(require_partner)
) -> Dict[str, Any]:
    """Get current partner (alias for require_partner)."""
    return current_user


async def get_current_admin(
    current_user: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    """Get current admin (alias for require_admin)."""
    return current_user


# Alias for backward compatibility
def get_password_hash(password: str) -> str:
    """Alias for hash_password function."""
    return hash_password(password)
