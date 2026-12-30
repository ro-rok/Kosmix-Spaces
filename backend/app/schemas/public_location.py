"""What the unauthenticated locality routes may say about a locality.

Who added, approved or rejected a locality, and why, stays with admin.
"""
from datetime import datetime
from typing import Dict, List, Optional

from app.models.location import City, LocalityStatus
from app.schemas.public_listing import PublicSchema


class PublicLocality(PublicSchema):
    id: str
    name: str
    displayName: str
    cityId: str
    cityName: str
    status: LocalityStatus
    popular: bool = False
    metroConnected: bool = False
    metroNote: Optional[str] = None
    listingCount: int = 0
    createdAt: datetime
    updatedAt: datetime


class PublicLocalitiesByCity(PublicSchema):
    by_city: Dict[str, List[PublicLocality]]
    flat: List[PublicLocality]
    cities: List[City]


class PublicLocalitySearch(PublicSchema):
    localities: List[PublicLocality]
    totalCount: int
    approvedCount: int
    pendingCount: int = 0
    rejectedCount: int = 0
