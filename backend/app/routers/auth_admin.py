"""Admin authentication routes."""
from fastapi import APIRouter, Depends, Request
from app.core.security import (
    verify_password,
    create_access_token,
    require_admin
)
from app.core.config import get_settings
from app.core.rate_limit import limit, refund
from app.schemas.auth import AdminLoginRequest, TokenResponse
from app.core.errors import UnauthorizedError
from app.db.mongodb import get_database

router = APIRouter()
settings = get_settings()


@router.post("/login", response_model=TokenResponse,
             dependencies=[Depends(limit("admin-sign-in", 10, 900))])
async def login_admin(credentials: AdminLoginRequest, request: Request):
    """Admin login."""
    # For MVP, use env vars for single admin user
    if credentials.email != settings.ADMIN_EMAIL:
        raise UnauthorizedError("Invalid email address")
    
    if not verify_password(credentials.password, settings.ADMIN_PASSWORD_HASH):
        raise UnauthorizedError("Wrong password")
    
    # Create JWT token
    token_data = {
        "sub": settings.ADMIN_EMAIL,
        "role": "ADMIN",
        "adminId": "admin"  # Single admin for MVP
    }
    access_token = create_access_token(token_data)
    refund("admin-sign-in", request)
    
    return TokenResponse(accessToken=access_token)


@router.get("/me")
async def get_admin_me(current_user: dict = Depends(require_admin)):
    """Get current admin info."""
    return {
        "adminId": current_user["adminId"],
        "email": current_user["sub"],
        "role": "ADMIN"
    }
