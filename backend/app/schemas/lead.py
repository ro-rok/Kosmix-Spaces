"""Lead schemas."""
from typing import List, Optional
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator
from typing_extensions import Annotated

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
ShortText = Annotated[str, StringConstraints(max_length=200)]


class EnquiryLeadCreate(BaseModel):
    """Create enquiry lead request."""
    name: Name
    phone: Phone
    email: Optional[EmailStr] = None
    company: Optional[ShortText] = None
    teamSizeBand: Optional[ShortText] = None
    preferredLocalities: List[ShortText] = Field(default=[], max_length=50)
    budgetBandId: Optional[ShortText] = None
    spaceType: Optional[ShortText] = None
    moveInTimeframe: Optional[ShortText] = None
    meetingRoomsAddon: bool = False
    gstInvoiceRequired: bool = False
    parkingNeeded: bool = False
    powerBackupRequired: bool = False
    nearMetroPreferred: bool = False
    notes: Optional[str] = Field(None, max_length=5000)
    source: ShortText = "website"
    listingSlug: Optional[str] = Field(None, max_length=400)

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_is_no_email(cls, value):
        return None if value == "" else value


class EnquiryLeadResponse(BaseModel):
    """Enquiry lead response."""
    leadId: str
    name: str
    phone: str
    email: Optional[str]
    company: Optional[str]
    teamSizeBand: Optional[str]
    preferredLocalities: List[str]
    budgetBandId: Optional[str]
    spaceType: Optional[str]
    moveInTimeframe: Optional[str]
    meetingRoomsAddon: bool
    gstInvoiceRequired: bool
    parkingNeeded: bool
    powerBackupRequired: bool
    nearMetroPreferred: bool
    notes: Optional[str]
    source: str
    listingSlug: Optional[str]
    status: str
    assignedTo: Optional[str]
    priority: str
    createdAt: datetime
    updatedAt: datetime


class EnquiryLeadUpdate(BaseModel):
    """Update enquiry lead request."""
    status: Optional[str] = None
    assignedTo: Optional[str] = None
    priority: Optional[str] = None


class LeadCreateResponse(BaseModel):
    """Lead creation response."""
    leadId: str
    message: str
    whatsappDeepLink: str
