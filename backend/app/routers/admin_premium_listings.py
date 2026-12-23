"""Admin premium listings routes."""
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, HTTPException
from app.core.security import require_admin
from app.db.mongodb import get_database
from app.services.premium_listing_service import listing_to_internal_response
from bson import ObjectId
import datetime

router = APIRouter()


@router.get("/premium-listings")
async def get_admin_premium_listings(
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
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
    
    cursor = db.premium_listings.find(query).sort("createdAt", -1).skip(skip).limit(pageSize)
    listings = await cursor.to_list(length=pageSize)
    
    # Format listings using the proper response formatter
    result = []
    for listing in listings:
        try:
            formatted_listing = listing_to_internal_response(listing)
            result.append(formatted_listing)
        except Exception as e:
            print(f"Error formatting listing {listing.get('_id')}: {e}")
            # Fallback for listings that might not have all required fields
            listing["_id"] = str(listing["_id"])
            listing["partnerId"] = str(listing["partnerId"])
            result.append(listing)
    
    return result


@router.get("/premium-listings/{listing_id}")
async def get_admin_premium_listing(
    listing_id: str,
    current_user: dict = Depends(require_admin)
):
    """Get premium listing detail (admin view) - supports both ID and slug."""
    db = get_database()
    
    # Try to find by ObjectId first, then by slug
    listing = None
    try:
        # Try as ObjectId first
        listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
    except:
        # If ObjectId fails, try as slug
        listing = await db.premium_listings.find_one({"slugData.slug": listing_id})
    
    if not listing:
        raise HTTPException(status_code=404, detail="Premium listing not found")
    
    # Format using the proper response formatter
    try:
        return listing_to_internal_response(listing)
    except Exception as e:
        # Fallback for listings that might not have all required fields
        listing["_id"] = str(listing["_id"])
        listing["partnerId"] = str(listing["partnerId"])
        return listing


@router.post("/premium-listings/{listing_id}/approve")
async def approve_premium_listing(
    listing_id: str,
    notes: Optional[str] = None,
    current_user: dict = Depends(require_admin)
):
    """Approve premium listing - supports both ID and slug."""
    db = get_database()
    
    try:
        # Find the listing first (by ID or slug)
        listing = None
        try:
            listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
        except:
            listing = await db.premium_listings.find_one({"slug": listing_id})
        
        if not listing:
            raise HTTPException(status_code=404, detail="Premium listing not found")
        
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
            except Exception as e:
                # Don't fail the approval if locality stats update fails
                print(f"Warning: Failed to update locality stats: {e}")
        
        # Regenerate SEO metadata and invalidate sitemap cache
        if result.modified_count > 0:
            try:
                from app.services.seo_service import update_listing_seo
                from app.services.sitemap_service import invalidate_sitemap_cache
                
                # Update SEO metadata for the approved listing
                await update_listing_seo(str(listing["_id"]))
                
                # Invalidate sitemap cache to include the new approved listing
                invalidate_sitemap_cache()
            except Exception as e:
                # Don't fail the approval if SEO/sitemap update fails
                print(f"Warning: Failed to update SEO/sitemap: {e}")
        
        return {"ok": True, "message": "Premium listing approved successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to approve premium listing: {str(e)}")


@router.post("/premium-listings/{listing_id}/needs-info")
async def needs_info_premium_listing(
    listing_id: str,
    notes: str,
    current_user: dict = Depends(require_admin)
):
    """Mark premium listing as needs info - supports both ID and slug."""
    db = get_database()
    
    try:
        # Find the listing first (by ID or slug)
        listing = None
        try:
            listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
        except:
            listing = await db.premium_listings.find_one({"slug": listing_id})
        
        if not listing:
            raise HTTPException(status_code=404, detail="Premium listing not found")
        
        # Update using the actual ObjectId
        result = await db.premium_listings.update_one(
            {"_id": listing["_id"]},
            {
                "$set": {
                    "verificationStatus": "NEEDS_INFO",
                    "status": "pending",
                    "adminNotes": notes
                }
            }
        )
        
        return {"ok": True, "message": "Premium listing marked as needs info"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update premium listing: {str(e)}")


@router.post("/premium-listings/{listing_id}/reject")
async def reject_premium_listing(
    listing_id: str,
    reason: str,
    current_user: dict = Depends(require_admin)
):
    """Reject premium listing - supports both ID and slug."""
    db = get_database()
    
    try:
        # Find the listing first (by ID or slug)
        listing = None
        try:
            listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
        except:
            listing = await db.premium_listings.find_one({"slug": listing_id})
        
        if not listing:
            raise HTTPException(status_code=404, detail="Premium listing not found")
        
        # Update using the actual ObjectId
        result = await db.premium_listings.update_one(
            {"_id": listing["_id"]},
            {
                "$set": {
                    "verificationStatus": "REJECTED",
                    "status": "rejected",
                    "adminNotes": reason
                }
            }
        )
        
        return {"ok": True, "message": "Premium listing rejected"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to reject premium listing: {str(e)}")


@router.delete("/premium-listings/{listing_id}")
async def delete_premium_listing(
    listing_id: str,
    current_user: dict = Depends(require_admin)
):
    """Permanently delete a premium listing (admin only)."""
    db = get_database()
    
    try:
        listing = None
        try:
            listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
        except:
            listing = await db.premium_listings.find_one({"slug": listing_id})
        
        if not listing:
            raise HTTPException(status_code=404, detail="Premium listing not found")
        
        await db.premium_listings.delete_one({"_id": listing["_id"]})
        
        return {"ok": True, "message": "Listing deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete listing: {str(e)}")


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
    
    try:
        # Find the listing first (by ID or slug)
        listing = None
        try:
            listing = await db.premium_listings.find_one({"_id": ObjectId(listing_id)})
        except:
            listing = await db.premium_listings.find_one({"slug": listing_id})
        
        if not listing:
            raise HTTPException(status_code=404, detail="Premium listing not found")
        
        # Update using the actual ObjectId
        result = await db.premium_listings.update_one(
            {"_id": listing["_id"]},
            {
                "$set": {
                    "availabilityStatus": availability_status,
                    "updatedAt": datetime.datetime.utcnow()
                }
            }
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Listing not found")
        
        # Get updated listing
        updated_listing = await db.premium_listings.find_one({"_id": listing["_id"]})
        
        return {
            "ok": True,
            "message": f"Availability status updated to {availability_status}",
            "listing": listing_to_internal_response(updated_listing)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update availability: {str(e)}")