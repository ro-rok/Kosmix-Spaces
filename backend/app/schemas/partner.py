"""Partner schemas."""
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional

from app.core.security import BCRYPT_MAX_BYTES, PASSWORD_TOO_LONG
from app.schemas.lead import Name, Phone


class PartnerRegisterRequest(BaseModel):
    """Partner registration request."""
    workspaceBrandName: Name
    contactName: Name
    phone: Phone
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)

    @field_validator("password")
    @classmethod
    def password_is_not_cut_short(cls, value):
        if len(value.encode("utf-8")) > BCRYPT_MAX_BYTES:
            raise ValueError(PASSWORD_TOO_LONG)
        return value


class PartnerResponse(BaseModel):
    """Partner response."""
    partnerId: str
    workspaceBrandName: str
    contactName: str
    phone: str
    email: str
    status: str


class PartnerMeResponse(BaseModel):
    """Current partner info."""
    partnerId: str
    workspaceBrandName: str
    contactName: str
    phone: str
    email: str
    status: str
