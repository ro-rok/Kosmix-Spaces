"""Enhanced public API routes for premium listings."""
import logging
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException, Request
from app.services.premium_listing_service import (
    get_premium_listing_by_slug,
    increment_listing_view,
    increment_listing_enquiry,
    listing_to_public_response
)
from app.services.listing_search import (
    build_budget_filter,
    build_locality_filter,
    build_team_size_filter,
    build_text_filter,
    lowest_monthly_price,
    parse_team_size,
    split_values
)
from app.services.slug_service import find_listing_by_slug
from app.services.lead_service import create_lead, build_whatsapp_link
from app.services.visit_service import create_visit_request
from app.schemas.lead import EnquiryLeadCreate, LeadCreateResponse
from app.schemas.public_listing import (
    PublicListing,
    PublicListingItems,
    PublicListingPage,
    PublicRelatedListings
)
from app.schemas.visit import SiteVisitCreate, VisitCreateResponse
from app.core.errors import NotFoundError
from app.core.rate_limit import limit
from app.db.mongodb import get_database
from bson import ObjectId

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/localities")
async def get_localities():
    """Get list of known localities with enhanced data grouped by city."""
    from app.services.location_service import LocationService
    from app.models.location import LocalityStatus
    
    db = get_database()
    location_service = LocationService(db)
    
    # Initialize default data if needed
    await location_service.initialize_default_data()
    
    # Get approved localities
    response = await location_service.get_localities_by_city(status=LocalityStatus.APPROVED)
    
    # Convert to legacy format for backward compatibility
    localities_by_city = {}
    flat_localities = []
    
    for city_id, localities in response.by_city.items():
        # Find city name
        city_name = city_id.title()
        for city in response.cities:
            if city.id == city_id:
                city_name = city.name
                break
        
        localities_by_city[city_name] = []
        
        for locality in localities:
            legacy_locality = {
                "id": locality.id,
                "name": locality.name,
                "popular": locality.popular,
                "metroConnected": locality.metroConnected
            }
            localities_by_city[city_name].append(legacy_locality)
            
            # Add to flat list with city
            flat_localities.append({
                **legacy_locality,
                "city": city_name
            })
    
    return {
        "by_city": localities_by_city,
        "localities": flat_localities  # Alternative key for backward compatibility
    }


@router.get("/listings", response_model=PublicListingPage, response_model_exclude_unset=True)
async def get_enhanced_listings(
    # Search and filtering
    query: Optional[str] = Query(None, description="Search query for listings"),
    city: Optional[List[str]] = Query(None, description="Filter by city name (repeatable)"),
    locality: Optional[List[str]] = Query(None, description="Filter by locality ID or name (repeatable)"),
    budgetBand: Optional[List[str]] = Query(None, description="Filter by monthly budget band, e.g. 10k-20k (repeatable or comma-separated)"),
    teamSize: Optional[str] = Query(None, description="Filter by team size"),
    
    # Amenity filters
    meetingRooms: Optional[bool] = Query(None, description="Filter by meeting rooms availability"),
    privateOffice: Optional[bool] = Query(None, description="Filter by private office availability"),
    verifiedOnly: Optional[bool] = Query(None, description="Show only verified listings"),
    amenities: Optional[List[str]] = Query(None, description="Listings must have all of these amenities (repeatable or comma-separated)"),
    
    # Legacy filters for backward compatibility
    budgetBandId: Optional[str] = Query(None, description="Legacy budget band filter"),
    teamSizeBand: Optional[str] = Query(None, description="Legacy team size filter"),
    spaceType: Optional[str] = Query(None, description="Legacy space type filter"),
    nearMetro: Optional[bool] = Query(None, description="Filter by metro proximity"),
    parking: Optional[str] = Query(None, description="Filter by parking availability"),
    powerBackup: Optional[bool] = Query(None, description="Filter by power backup"),
    gstInvoice: Optional[bool] = Query(None, description="Filter by GST invoice availability"),
    
    # Sorting and pagination
    sort: str = Query("best_match", description="Sort order: best_match, recommended, most_enquired, budget_low"),
    page: int = Query(1, ge=1, le=10000),
    pageSize: int = Query(20, ge=1, le=100)
):
    """Get enhanced listings with advanced filtering."""
    db = get_database()
    
    # Validate sort parameter
    valid_sorts = ["best_match", "recommended", "most_enquired", "budget_low"]
    if sort not in valid_sorts:
        sort = "best_match"
    
    # Build query for premium listings
    query_filter = {
        "isPublished": True,
        "verificationStatus": "APPROVED_VERIFIED"
        # Removed the requirement for enabled offerings - approved listings should be visible
    }
    
    # Each entry must match; a filter with several choices is one "$or" entry
    conditions = []
    
    if query:
        conditions.extend(build_text_filter(query))
    
    if city:
        conditions.append({"location.city": {"$in": city}})
    
    if locality:
        conditions.append({"$or": await build_locality_filter(locality)})
    
    budget_clauses = build_budget_filter(split_values(budgetBand) or split_values([budgetBandId or ""]))
    if budget_clauses:
        conditions.append({"$or": budget_clauses})
    
    team_size_filter = teamSize or teamSizeBand
    if team_size_filter:
        try:
            conditions.append({"$or": build_team_size_filter(*parse_team_size(team_size_filter))})
        except ValueError:
            # Invalid team size format, skip filtering
            pass
    
    # verifiedOnly needs no condition: only verified listings are ever public
    
    if nearMetro:
        conditions.append({"location.nearMetro": True})
    
    if meetingRooms:
        conditions.append({"offerings.meeting-rooms.enabled": True})
    
    if privateOffice:
        conditions.append({"offerings.private-offices.enabled": True})
    
    amenity_list = split_values(amenities)
    if amenity_list:
        conditions.append({"amenities": {"$all": amenity_list}})
    
    if conditions:
        query_filter["$and"] = conditions
    
    # Build sort criteria
    use_aggregation = False
    sort_criteria = []
    
    if sort == "recommended" or sort == "best_match":
        # Sort by view count and enquiry count
        sort_criteria = [("viewCount", -1), ("enquiryCount", -1), ("updatedAt", -1)]
    elif sort == "most_enquired":
        sort_criteria = [("enquiryCount", -1), ("viewCount", -1)]
    elif sort == "budget_low":
        # Sort by the cheapest monthly desk or office, computed in an aggregation pipeline
        use_aggregation = True
    else:
        sort_criteria = [("updatedAt", -1)]
    
    # Execute query with pagination
    skip = (page - 1) * pageSize
    
    if use_aggregation and sort == "budget_low":
        pipeline = [
            {"$match": query_filter},
            {"$addFields": {"monthlyPrice": lowest_monthly_price()}},
            {"$sort": {"monthlyPrice": 1, "updatedAt": -1, "_id": 1}},
            {"$skip": skip},
            {"$limit": pageSize}
        ]
        
        listings = await db.premium_listings.aggregate(pipeline).to_list(length=pageSize)
        # Get total count separately
        total = await db.premium_listings.count_documents(query_filter)
    else:
        # Standard query with sort
        cursor = db.premium_listings.find(query_filter).sort(sort_criteria).skip(skip).limit(pageSize)
        listings = await cursor.to_list(length=pageSize)
        # Get total count
        total = await db.premium_listings.count_documents(query_filter)
    
    # Convert premium listings to public format
    items = [listing_to_public_response(listing) for listing in listings]
    
    return {
        "items": items,
        "total": total,
        "page": page,
        "pageSize": pageSize,
        "sort": sort
    }


# Declared before the detail route, whose {slug:path} would otherwise swallow "/related"
@router.get("/listings/{slug:path}/related", response_model=PublicRelatedListings, response_model_exclude_unset=True)
async def get_related_listings(slug: str, limit: int = Query(6, ge=1, le=12)):
    """Get related listings from same locality."""
    db = get_database()
    
    # Find current listing
    listing = await find_listing_by_slug(slug)
    if (not listing or not listing.get("isPublished")
            or listing.get("verificationStatus") != "APPROVED_VERIFIED"):
        raise NotFoundError("Listing", slug)
    
    locality = listing.get("location", {}).get("locality")
    city = listing.get("location", {}).get("city", "Delhi")
    current_listing_id = listing["_id"]
    
    # Query same locality listings
    query_filter = {
        "isPublished": True,
        "verificationStatus": "APPROVED_VERIFIED",
        "location.locality": locality,
        "location.city": city,
        "_id": {"$ne": current_listing_id}
    }
    
    # Get listings sorted by popularity
    cursor = db.premium_listings.find(query_filter).sort([
        ("viewCount", -1),
        ("enquiryCount", -1)
    ]).limit(limit)
    
    listings = await cursor.to_list(length=limit)
    
    # If not enough results, expand to same city
    if len(listings) < limit:
        city_query = {
            "isPublished": True,
            "verificationStatus": "APPROVED_VERIFIED",
            "location.city": city,
            "_id": {"$nin": [current_listing_id] + [l["_id"] for l in listings]}
        }
        additional = await db.premium_listings.find(city_query).sort([
            ("viewCount", -1)
        ]).limit(limit - len(listings)).to_list(length=limit - len(listings))
        listings.extend(additional)
    
    return {
        "items": [listing_to_public_response(l) for l in listings],
        "total": len(listings)
    }


@router.get("/listings/{slug:path}", response_model=PublicListing, response_model_exclude_unset=True)
async def get_enhanced_listing_detail(slug: str, request: Request):
    """Get enhanced listing detail by slug with analytics tracking."""
    
    # Find premium listing by slug
    listing = await find_listing_by_slug(slug)
    
    if not listing:
        raise NotFoundError("Listing", slug)
    
    # Check if it's published and verified
    if not listing.get("isPublished") or listing.get("verificationStatus") != "APPROVED_VERIFIED":
        raise NotFoundError("Listing", slug)
    
    # Note: Removed the check for enabled offerings - approved listings should be accessible
    
    # Check if user has created an enquiry for this listing
    enquiry_created = False
    session_id = request.headers.get("X-Session-ID") or request.cookies.get("session_id")
    if session_id:
        # Check if enquiry exists for this listing and session
        db = get_database()
        lead = await db.leads.find_one({
            "listingSlug": slug,
            "sessionId": session_id
        })
        enquiry_created = bool(lead)
    
    # Increment view count
    await increment_listing_view(str(listing["_id"]))
    
    return listing_to_public_response(listing, enquiry_created=enquiry_created)


@router.post("/leads", response_model=LeadCreateResponse,
             dependencies=[Depends(limit("enquiry", 10, 600))])
async def create_enhanced_lead(lead: EnquiryLeadCreate, request: Request):
    """Create an enquiry lead with enhanced tracking."""
    # Get session ID from header or cookie
    session_id = request.headers.get("X-Session-ID") or request.cookies.get("session_id")
    
    lead_data = lead.model_dump()
    created_lead = await create_lead(lead_data, session_id=session_id)
    
    # If lead is for a specific listing, increment enquiry count and get listing details
    listing_name = None
    listing_locality = None
    if lead.listingSlug:
        listing = await find_listing_by_slug(lead.listingSlug)
        if listing and "slugData" in listing:  # Premium listing
            try:
                await increment_listing_enquiry(str(listing["_id"]))
            except Exception:
                # The enquiry is saved; a counter must not make the visitor send it again
                logger.warning("Could not count an enquiry", exc_info=True)
            # Extract listing details for WhatsApp message
            if "displayName" in listing:
                listing_name = listing["displayName"]
            if "locationData" in listing and listing["locationData"]:
                if "locality" in listing["locationData"]:
                    listing_locality = listing["locationData"]["locality"]
    
    whatsapp_link = build_whatsapp_link(
        name=lead.name,
        phone=lead.phone,
        preferred_localities=lead.preferredLocalities,
        budget_band=lead.budgetBandId,
        team_size=lead.teamSizeBand,
        space_type=lead.spaceType,
        listing_name=listing_name,
        listing_locality=listing_locality
    )
    
    return LeadCreateResponse(
        leadId=str(created_lead["_id"]),
        message="Thank you! We'll get back to you within 3 hours.",
        whatsappDeepLink=whatsapp_link
    )


@router.post("/site-visits", response_model=VisitCreateResponse,
             dependencies=[Depends(limit("visit", 10, 600))])
async def create_enhanced_site_visit(visit: SiteVisitCreate):
    """Create a site visit request with enhanced tracking."""
    db = get_database()
    listing_ids = [ObjectId(lid) for lid in visit.listingIds]

    # Check every listing before writing anything
    visitable = await db.premium_listings.count_documents({
        "_id": {"$in": listing_ids},
        "isPublished": True,
        "verificationStatus": "APPROVED_VERIFIED"
    })
    if visitable != len(listing_ids):
        raise NotFoundError("Listing", ", ".join(visit.listingIds))

    # First create a lead if needed
    lead_data = {
        "name": visit.name,
        "phone": visit.phone,
        "email": visit.email or None,
        "source": "site-visit",
        "status": "VISIT_REQUESTED"
    }
    created_lead = await create_lead(lead_data)
    
    # Create visit request
    visit_data = {
        "leadId": created_lead["_id"],
        "listingIds": listing_ids,
        "preferredSlots": [slot.model_dump() for slot in visit.preferredSlots],
        "visitorCount": visit.visitorCount
    }
    try:
        created_visit = await create_visit_request(visit_data)
    except Exception:
        # A lead without its visit request would be a request nobody can act on
        await db.leads.delete_one({"_id": created_lead["_id"]})
        raise
    
    # Increment enquiry count for premium listings
    for listing_id in visit.listingIds:
        try:
            await increment_listing_enquiry(listing_id)
        except Exception:
            logger.warning("Could not count a visit enquiry", exc_info=True)
    
    return VisitCreateResponse(
        visitRequestId=str(created_visit["_id"]),
        message="Visit request received! We'll confirm within 3 hours."
    )


@router.get("/search/suggestions")
async def get_search_suggestions(
    query: str = Query(..., min_length=2, description="Search query for suggestions")
):
    """Get search suggestions based on query."""
    db = get_database()
    
    # Get locality suggestions
    locality_suggestions = []
    localities = (await get_localities())["localities"]
    
    for locality in localities:
        if query.lower() in locality["name"].lower():
            locality_suggestions.append({
                "type": "locality",
                "text": locality["name"],
                "value": locality["id"]
            })
    
    # Get listing name suggestions
    listing_suggestions = []
    cursor = db.premium_listings.find(
        {
            "isPublished": True,
            "verificationStatus": "APPROVED_VERIFIED",
            "$text": {"$search": query}
        },
        {"displayName": 1, "location.locality": 1, "slugData.slug": 1}
    ).limit(5)
    
    async for listing in cursor:
        listing_suggestions.append({
            "type": "listing",
            "text": listing["displayName"],
            "subtitle": listing["location"]["locality"],
            "value": listing["slugData"]["slug"]
        })
    
    return {
        "suggestions": locality_suggestions + listing_suggestions
    }


@router.get("/featured", response_model=PublicListingItems, response_model_exclude_unset=True)
async def get_featured_listings(limit: int = Query(6, ge=1, le=20)):
    """Get featured listings for homepage."""
    db = get_database()
    
    # Get top listings by view count and enquiry count
    cursor = db.premium_listings.find(
        {
            "isPublished": True,
            "verificationStatus": "APPROVED_VERIFIED"
        }
    ).sort([("viewCount", -1), ("enquiryCount", -1)]).limit(limit)
    
    listings = await cursor.to_list(length=limit)
    
    return {
        "items": [listing_to_public_response(listing) for listing in listings]
    }
