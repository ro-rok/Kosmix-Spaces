"""Allow-list schemas for the unauthenticated listings API.

Only fields declared here can leave a public route. Anything else on a listing
(admin notes, partner identity, view counts, upload metadata) is dropped, so a
new internal field stays private until someone adds it here on purpose.

Listing documents are written loosely, so most values are typed `Any`: these
schemas decide which fields are public, not whether stored data is well formed.
"""
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, ConfigDict, field_validator


class PublicSchema(BaseModel):
    """Base for public schemas: undeclared fields are silently dropped."""
    model_config = ConfigDict(extra="ignore")


class PublicPhoto(PublicSchema):
    url: Any = None
    width: Any = None
    height: Any = None
    format: Any = None
    order: Any = None


class PublicCapacity(PublicSchema):
    min: Any = None
    max: Any = None
    minSeats: Any = None
    maxSeats: Any = None
    seats: Any = None
    capacity: Any = None


class PublicOffering(PublicSchema):
    type: Any = None
    title: Any = None
    description: Any = None
    features: Any = None
    enabled: Any = None
    startingPrice: Any = None
    unit: Any = None
    budgetBand: Any = None
    photos: Optional[List[Union[PublicPhoto, str]]] = None
    capacity: Optional[PublicCapacity] = None
    availability: Any = None

    @field_validator("capacity", mode="before")
    @classmethod
    def ignore_malformed_capacity(cls, value):
        return value if isinstance(value, dict) else None


class PublicCoordinates(PublicSchema):
    lat: float
    lng: float


class PublicSEOMetadata(PublicSchema):
    metaTitle: Any = None
    metaDescription: Any = None
    keywords: Any = None
    ogTitle: Any = None
    ogDescription: Any = None
    ogImage: Any = None
    twitterCard: Any = None
    twitterTitle: Any = None
    twitterDescription: Any = None
    twitterImage: Any = None
    canonicalUrl: Any = None


class PublicListing(PublicSchema):
    listingId: str
    slug: str
    displayName: Any = None
    overview: Any = None

    # Location. exactAddress is only populated after the visitor has enquired.
    locality: Any = None
    city: Any = None
    exactAddress: Any = None
    approximateCoordinates: Optional[PublicCoordinates] = None
    nearMetro: Any = None
    metroNote: Any = None
    metroDetails: Any = None

    # Access and facilities
    accessHours: Any = None
    weekendAccess: Any = None
    twentyFourSevenAccess: Any = None
    parking: Any = None
    parkingNotes: Any = None
    powerBackup: Any = None
    internetSpeedMbps: Any = None
    houseRules: Any = None
    amenities: Any = None
    highlights: Any = None

    # Offerings and photos
    offerings: Dict[str, PublicOffering] = {}
    heroPhotos: Optional[List[Union[PublicPhoto, str]]] = None
    workspaceTypes: Any = None
    budgetBand: Any = None
    seatCapacityMin: Any = None
    seatCapacityMax: Any = None
    availabilityStatus: Any = None
    dealTags: Any = None
    pricingMode: Any = None
    gstInvoiceAvailable: Any = None
    meetingRoomsAddon: Any = None

    # Public status and page metadata
    verificationStatus: Any = None
    status: Any = None
    createdAt: Any = None
    updatedAt: Any = None
    seoMetadata: Optional[PublicSEOMetadata] = None

    @field_validator("approximateCoordinates", mode="before")
    @classmethod
    def round_coordinates(cls, value):
        """Round to 2 decimals (about 1 km); partner edits store raw values."""
        try:
            return {"lat": round(float(value["lat"]), 2), "lng": round(float(value["lng"]), 2)}
        except (KeyError, TypeError, ValueError):
            return None


class PublicListingItems(PublicSchema):
    items: List[PublicListing]


class PublicRelatedListings(PublicListingItems):
    total: int


class PublicListingPage(PublicListingItems):
    total: int
    page: int
    pageSize: int
    sort: str
