"""Admin premium listings routes."""
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel, Field
from app.core.security import require_admin
from app.db.mongodb import get_database
from app.services.premium_listing_service import listing_to_internal_response
from app.services.budget_display import budget_display_text
from app.services.sitemap_service import invalidate_sitemap_cache
from app.core.errors import ValidationError
from bson import ObjectId
import datetime

router = APIRouter()
logger = logging.getLogger(__name__)


class ReviewNote(BaseModel):
    """The note the admin portal sends with a review decision."""
    notes: Optional[str] = Field(None, max_length=2000)
    reason: Optional[str] = Field(None, max_length=2000)


async def _find_listing(db, listing_id: str) -> dict:
    """Find a listing by ID or slug, or raise 404."""
    if ObjectId.is_valid(listing_id):
        listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
    else:
        listing = await db.premium_listings.find_one({"slugData.slug": listing_id})
    if not listing:
        raise HTTPException(status_code=404, detail="Premium listing not found")
    return listing


def _required_note(*candidates: Optional[str]) -> str:
    for value in candidates:
        if value and value.strip():
            return value.strip()
    raise ValidationError("Please give a reason")


def _admin_view(listing: dict) -> dict:
    budget = budget_display_text(listing.get("offerings"))
    try:
        formatted = listing_to_internal_response(listing)
    except Exception:
        # Fallback for listings that might not have all required fields
        logger.warning("Could not format listing %s", listing.get("_id"), exc_info=True)
        formatted = {**listing, "_id": str(listing["_id"]),
                     "listingId": str(listing["_id"]),
                     "partnerId": str(listing.get("partnerId", ""))}
    formatted["budgetDisplayText"] = budget
    return formatted


@router.get("/premium-listings")
async def get_admin_premium_listings(
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1, le=10000),
    pageSize: int = Query(50, ge=1, le=100),
    current_user: dict = Depends(require_admin)
):
    """Get premium listings with filters (admin view)."""
    db = get_database()
    
    query = {}
    if status:
        query["verificationStatus"] = status
    
    total = await db.premium_listings.count_documents(query)
    
    skip = (page - 1) * pageSize
    
    cursor = db.premium_listings.find(query).sort(
        [("createdAt", -1), ("_id", -1)]
    ).skip(skip).limit(pageSize)
    listings = await cursor.to_list(length=pageSize)
    
    return [_admin_view(listing) for listing in listings]


@router.get("/premium-listings/{listing_id}")
async def get_admin_premium_listing(
    listing_id: str,
    current_user: dict = Depends(require_admin)
):
    """Get premium listing detail (admin view) - supports both ID and slug."""
    return _admin_view(await _find_listing(get_database(), listing_id))


@router.post("/premium-listings/{listing_id}/approve")
async def approve_premium_listing(
    listing_id: str,
    notes: Optional[str] = None,
    body: Optional[ReviewNote] = None,
    current_user: dict = Depends(require_admin)
):
    """Approve premium listing - supports both ID and slug."""
    db = get_database()
    listing = await _find_listing(db, listing_id)
    notes = notes or (body.notes if body else None)
    
    # Update using the actual ObjectId
    result = await db.premium_listings.update_one(
        {"_id": listing["_id"]},
        {
            "$set": {
                "verificationStatus": "APPROVED_VERIFIED",
                "status": "published",
                "isPublished": True,  # This is crucial for public visibility
                "publishedAt": datetime.datetime.utcnow(),  # Add published timestamp
                "adminNotes": notes or f"Approved by admin on {datetime.datetime.now().isoformat()}"
            }
        }
    )
    
    # Update locality statistics when listing is approved
    if result.modified_count > 0 and listing.get("location"):
        try:
            from app.services.location_service import LocationService
            location_service = LocationService(db)
            
            locality_name = listing["location"].get("locality")
            city_name = listing["location"].get("city", "Delhi")
            
            if locality_name:
                await location_service.update_locality_stats(
                    locality_name=locality_name,
                    city_name=city_name,
                    increment_listings=1
                )
        except Exception:
            # Don't fail the approval if locality stats update fails
            logger.warning("Failed to update locality stats", exc_info=True)
    
    # Regenerate SEO metadata and invalidate sitemap cache
    if result.modified_count > 0:
        invalidate_sitemap_cache()
        try:
            from app.services.seo_service import update_listing_seo
            await update_listing_seo(str(listing["_id"]))
        except Exception:
            # Don't fail the approval if the SEO update fails
            logger.warning("Failed to update SEO metadata", exc_info=True)
    
    return {"ok": True, "message": "Premium listing approved successfully"}


async def _take_down(listing_id: str, verification_status: str, status: str, note: str) -> None:
    db = get_database()
    listing = await _find_listing(db, listing_id)
    await db.premium_listings.update_one(
        {"_id": listing["_id"]},
        {
            "$set": {
                "verificationStatus": verification_status,
                "status": status,
                "isPublished": False,
                "adminNotes": note,
                "updatedAt": datetime.datetime.utcnow()
            }
        }
    )
    invalidate_sitemap_cache()


@router.post("/premium-listings/{listing_id}/needs-info")
async def needs_info_premium_listing(
    listing_id: str,
    notes: Optional[str] = None,
    body: Optional[ReviewNote] = None,
    current_user: dict = Depends(require_admin)
):
    """Mark premium listing as needs info - supports both ID and slug."""
    note = _required_note(notes, body.notes if body else None)
    await _take_down(listing_id, "NEEDS_INFO", "pending", note)
    return {"ok": True, "message": "Premium listing marked as needs info"}


@router.post("/premium-listings/{listing_id}/reject")
async def reject_premium_listing(
    listing_id: str,
    reason: Optional[str] = None,
    body: Optional[ReviewNote] = None,
    current_user: dict = Depends(require_admin)
):
    """Reject premium listing - supports both ID and slug."""
    note = _required_note(reason, body.reason if body else None)
    await _take_down(listing_id, "REJECTED", "rejected", note)
    return {"ok": True, "message": "Premium listing rejected"}


@router.delete("/premium-listings/{listing_id}")
async def delete_premium_listing(
    listing_id: str,
    current_user: dict = Depends(require_admin)
):
    """Permanently delete a premium listing (admin only)."""
    db = get_database()
    listing = await _find_listing(db, listing_id)
    await db.premium_listings.delete_one({"_id": listing["_id"]})
    invalidate_sitemap_cache()
    return {"ok": True, "message": "Listing deleted successfully"}


@router.put("/premium-listings/{listing_id}/availability")
async def update_listing_availability_admin(
    listing_id: str,
    request: dict,
    current_user: dict = Depends(require_admin)
):
    """Update listing availability status (admin only)."""
    db = get_database()
    
    availability_status = request.get("availability_status")
    if not availability_status:
        raise HTTPException(status_code=400, detail="availability_status is required")
    
    # Validate availability status
    valid_statuses = ["available", "unavailable"]
    if availability_status not in valid_statuses:
        raise HTTPException(
            status_code=400, 
            detail=f"Invalid availability status. Must be one of: {', '.join(valid_statuses)}"
        )
    
    listing = await _find_listing(db, listing_id)
    await db.premium_listings.update_one(
        {"_id": listing["_id"]},
        {
            "$set": {
                "availabilityStatus": availability_status,
                "updatedAt": datetime.datetime.utcnow()
            }
        }
    )
    updated_listing = await db.premium_listings.find_one({"_id": listing["_id"]})
    
    return {
        "ok": True,
        "message": f"Availability status updated to {availability_status}",
        "listing": listing_to_internal_response(updated_listing)
    }
