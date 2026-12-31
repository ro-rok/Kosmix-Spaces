"""Admin site visits routes."""
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response
from app.core.security import require_admin
from app.core.pagination import MAX_PAGE, set_paging_headers
from app.db.mongodb import get_database
from app.schemas.visit import (
    SiteVisitResponse, SiteVisitUpdate, VisitContact, VisitListing
)
from app.services.visit_service import list_visits, update_visit_request
from app.core.errors import NotFoundError
from bson import ObjectId

router = APIRouter()


async def _responses(visits: List[dict]) -> List[SiteVisitResponse]:
    """Visit requests with the person and offices they name, read in two queries."""
    db = get_database()
    lead_ids = [v["leadId"] for v in visits if v.get("leadId")]
    listing_ids = [lid for v in visits for lid in v.get("listingIds", [])]
    leads = {
        lead["_id"]: lead
        for lead in await db.leads.find(
            {"_id": {"$in": lead_ids}}, {"name": 1, "phone": 1, "email": 1}
        ).to_list(length=None)
    }
    listings = {
        listing["_id"]: listing
        for listing in await db.premium_listings.find(
            {"_id": {"$in": listing_ids}},
            {"displayName": 1, "location.locality": 1, "location.city": 1},
        ).to_list(length=None)
    }

    def contact(visit):
        lead = leads.get(visit.get("leadId"))
        if not lead:
            return None
        return VisitContact(name=lead.get("name") or "", phone=lead.get("phone") or "",
                            email=lead.get("email"))

    def offices(visit):
        found = []
        for lid in visit.get("listingIds", []):
            # A deleted office keeps its place, with no name, so the request still shows it asked
            listing = listings.get(lid) or {}
            location = listing.get("location") or {}
            found.append(VisitListing(
                listingId=str(lid), displayName=listing.get("displayName") or "",
                locality=location.get("locality") or "", city=location.get("city") or ""))
        return found

    return [
        SiteVisitResponse(
            visitRequestId=str(v["_id"]),
            leadId=str(v["leadId"]),
            listingIds=[str(lid) for lid in v.get("listingIds", [])],
            contact=contact(v),
            listings=offices(v),
            preferredSlots=v.get("preferredSlots", []),
            visitorCount=v.get("visitorCount", 1),
            status=v.get("status", "REQUESTED"),
            confirmedSlot=v.get("confirmedSlot"),
            opsOwner=v.get("opsOwner"),
            partnerNotes=v.get("partnerNotes"),
            customerNotes=v.get("customerNotes"),
            createdAt=v["createdAt"],
            updatedAt=v["updatedAt"]
        )
        for v in visits
    ]


@router.get("/site-visits", response_model=List[SiteVisitResponse])
async def get_admin_visits(
    status: Optional[str] = Query(None),
    leadId: Optional[str] = Query(None),
    page: int = Query(1, ge=1, le=MAX_PAGE),
    pageSize: int = Query(50, ge=1, le=100),
    current_user: dict = Depends(require_admin),
    response: Response = None
):
    """Get site visits with filters."""
    visits, total = await list_visits(
        status=status,
        lead_id=leadId,
        page=page,
        page_size=pageSize
    )
    set_paging_headers(response, total, page, pageSize)
    
    return await _responses(visits)


@router.patch("/site-visits/{visit_id}", response_model=SiteVisitResponse)
async def update_admin_visit(
    visit_id: str,
    updates: SiteVisitUpdate,
    current_user: dict = Depends(require_admin)
):
    """Update visit status + confirmedSlot."""
    update_dict = {}
    if updates.status is not None:
        update_dict["status"] = updates.status
    if updates.confirmedSlot is not None:
        update_dict["confirmedSlot"] = updates.confirmedSlot
    if updates.opsOwner is not None:
        update_dict["opsOwner"] = updates.opsOwner
    if updates.partnerNotes is not None:
        update_dict["partnerNotes"] = updates.partnerNotes
    if updates.customerNotes is not None:
        update_dict["customerNotes"] = updates.customerNotes
    
    updated_visit = await update_visit_request(visit_id, update_dict)
    
    return (await _responses([updated_visit]))[0]
