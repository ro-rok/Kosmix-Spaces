"""Partner schemas."""
from pydantic import BaseModel, EmailStr, Field
from typing import Optional

from app.schemas.lead import Name, Phone


class PartnerRegisterRequest(BaseModel):
    """Partner registration request."""
    workspaceBrandName: Name
    contactName: Name
    phone: Phone
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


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
