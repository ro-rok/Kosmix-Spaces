"""Site visit schemas."""
from typing import List, Optional
from datetime import datetime, timedelta
from bson import ObjectId
from pydantic import BaseModel, Field, StringConstraints, field_validator
from typing_extensions import Annotated

from app.schemas.lead import Name, Phone


class PreferredSlotCreate(BaseModel):
    """Preferred slot for visit request."""
    date: str  # ISO date, YYYY-MM-DD
    # Free text: the site sends both "morning" and "11:00 AM - 12:00 PM"
    timeWindow: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]

    @field_validator("date")
    @classmethod
    def a_real_day_not_in_the_past(cls, value):
        try:
            day = datetime.strptime(value, "%Y-%m-%d").date()
        except ValueError:
            raise ValueError("Use a real date in the form YYYY-MM-DD")
        # One day of grace for the difference between the visitor's clock and UTC
        if day < datetime.utcnow().date() - timedelta(days=1):
            raise ValueError("The date is in the past")
        return value


class SiteVisitCreate(BaseModel):
    """Create site visit request."""
    name: Name
    phone: Phone
    email: Optional[str] = Field(None, max_length=254)
    listingIds: List[str] = Field(min_length=1, max_length=20)
    preferredSlots: List[PreferredSlotCreate] = Field(min_length=1, max_length=10)
    visitorCount: int = Field(1, ge=1, le=500)

    @field_validator("listingIds")
    @classmethod
    def every_id_is_a_listing_id(cls, values):
        if not all(ObjectId.is_valid(value) for value in values):
            raise ValueError("Each listing ID must be a listing's ID")
        return list(dict.fromkeys(values))


class VisitContact(BaseModel):
    """Who asked for the visit. Admin responses only."""
    name: str = ""
    phone: str = ""
    email: Optional[str] = None


class VisitListing(BaseModel):
    """An office named in a visit request."""
    listingId: str
    displayName: str = ""
    locality: str = ""
    city: str = ""


class SiteVisitResponse(BaseModel):
    """Site visit response."""
    visitRequestId: str
    leadId: str
    listingIds: List[str]
    contact: Optional[VisitContact] = None
    listings: List[VisitListing] = []
    preferredSlots: List[dict]
    visitorCount: int
    status: str
    confirmedSlot: Optional[dict] = None
    opsOwner: Optional[str] = None
    partnerNotes: Optional[str] = None
    customerNotes: Optional[str] = None
    createdAt: datetime
    updatedAt: datetime


class SiteVisitUpdate(BaseModel):
    """Update site visit request."""
    status: Optional[str] = None
    confirmedSlot: Optional[dict] = None
    opsOwner: Optional[str] = None
    partnerNotes: Optional[str] = None
    customerNotes: Optional[str] = None


class VisitCreateResponse(BaseModel):
    """Visit creation response."""
    visitRequestId: str
    message: str
