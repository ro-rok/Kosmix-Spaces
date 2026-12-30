"""Premium listing management routes."""
import logging
import re
from typing import Dict, List, Optional, get_args
from datetime import datetime
from bson import ObjectId
from pydantic import BaseModel, Field, ValidationError as PydanticValidationError
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from app.core.security import require_partner, require_active_partner
from app.db.mongodb import get_database
from app.models.premium_listing import (
    PremiumListingCreate,
    PremiumListingUpdate,
    OfferingInput,
    PhotoInput,
    Overview,
    PlaceName,
    Title,
    OfferingUpdateRequest,
    OfferingType,
    PhotoUploadResponse,
    TempPhotoUploadResponse,
    MoveTempPhotosRequest
)
from app.services.premium_listing_service import (
    create_premium_listing,
    get_premium_listing,
    get_premium_listing_by_slug,
    update_premium_listing,
    update_offering,
    add_offering_photo,
    add_hero_photo,
    remove_offering_photo,
    reorder_offering_photos,
    validate_listing_for_submission,
    submit_listing_for_review,
    get_partner_listings,
    increment_listing_view,
    listing_to_internal_response,
    all_photos
)
from app.services.photo_ownership import is_own_asset, is_another_partners_asset
from app.services.sitemap_service import invalidate_sitemap_cache
from app.services.cloudinary_service import (
    upload_image, 
    delete_image, 
    validate_image_file,
    get_compression_stats
)
from app.core.errors import ValidationError, NotFoundError

router = APIRouter()


logger = logging.getLogger(__name__)

UPLOAD_TYPES = set(get_args(OfferingType)) | {"hero"}


class SubmitListingRequest(BaseModel):
    """Request model for submitting listing with all data including photos."""
    displayName: Title
    overview: Overview = Field(min_length=10)
    locality: PlaceName
    city: PlaceName = "Delhi"
    amenities: List[str] = Field(default=[], max_length=100)
    accessHours: Optional[str] = "9 AM - 9 PM"
    weekendAccess: bool = False
    nearMetro: bool = False
    metroNote: Optional[str] = None
    parking: Optional[str] = "NONE"
    powerBackup: bool = False
    # Hero photos
    heroPhotos: List[PhotoInput] = Field(default=[], max_length=30)
    # Offerings with their photos
    offerings: Dict[OfferingType, OfferingInput] = {}


def _check_upload_type(offering_type: Optional[str]) -> None:
    """The type becomes part of the storage folder, so only known ones are taken."""
    if offering_type and offering_type not in UPLOAD_TYPES:
        raise ValidationError("Unknown offering type")


def _reject_foreign_photos(partner_id: str, public_ids: List[str], already_stored=()) -> None:
    if any(is_another_partners_asset(public_id, partner_id) and public_id not in already_stored
           for public_id in public_ids):
        raise ValidationError("A photo does not belong to this account")


def _validated_update(data: dict) -> dict:
    """Apply the listing rules to the routes that take a loose JSON object."""
    try:
        return PremiumListingUpdate.model_validate(data).model_dump(exclude_unset=True)
    except PydanticValidationError as error:
        errors = [{"field": ".".join(map(str, item["loc"])), "loc": list(item["loc"]),
                   "msg": item["msg"], "message": item["msg"]} for item in error.errors()]
        raise ValidationError("Request validation failed", {"errors": errors})


async def _require_reapproval(db, listing: dict) -> bool:
    """An approved listing that changes goes back to admin and off the site."""
    if listing.get("verificationStatus") not in ["APPROVED", "APPROVED_VERIFIED"]:
        return False
    await db.premium_listings.update_one(
        {"_id": listing["_id"]},
        {
            "$set": {
                "verificationStatus": "PENDING",
                "isPublished": False,
                "wasReEdited": True,  # Flag to indicate this was re-edited after approval
                "reEditedAt": datetime.utcnow(),
                "adminNotes": f"Listing edited by partner on {datetime.now().isoformat()} - Requires re-approval"
            }
        }
    )
    invalidate_sitemap_cache()
    return True


@router.post("/upload-photo")
async def upload_photo_to_cloudinary(
    file: UploadFile = File(...),
    offering_type: str = Form("hero"),
    current_user: dict = Depends(require_active_partner)
):
    """
    Upload photo directly to Cloudinary and return URL.
    Photo is NOT saved to database - just uploaded to cloud storage.
    Frontend keeps the URL in form state until listing is submitted.
    """
    partner_id = current_user["partnerId"]
    
    _check_upload_type(offering_type)
    
    # Validate file
    is_valid, error_message = validate_image_file(file)
    if not is_valid:
        raise HTTPException(status_code=400, detail=error_message)
    
    try:
        # Upload to Cloudinary
        result = await upload_image(
            file=file,
            folder=f"kosmixspaces/partners/{partner_id}/{offering_type}",
            tags=[f"partner:{partner_id}", f"offering:{offering_type}"]
        )
        
        # Check if the result contains the expected fields
        if not isinstance(result, dict):
            raise HTTPException(status_code=500, detail=f"Unexpected Cloudinary response type: {type(result)}")
        
        if "url" not in result:
            raise HTTPException(status_code=500, detail=f"Cloudinary response missing url. Response: {result}")
        
        return {
            "ok": True,
            "photo": {
                "url": result["url"],
                "publicId": result["publicId"],
                "width": result["width"],
                "height": result["height"],
                "bytes": result["bytes"],
                "format": result["format"]
            }
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Photo upload failed: {str(e)}")


@router.delete("/delete-photo/{public_id:path}")
async def delete_photo_from_cloudinary(
    public_id: str,
    current_user: dict = Depends(require_active_partner)
):
    """Delete photo from Cloudinary (before listing is submitted)."""
    partner_id = current_user["partnerId"]
    
    # Verify the photo belongs to this partner
    if not is_own_asset(public_id, partner_id):
        raise HTTPException(status_code=403, detail="Not authorized to delete this photo")
    
    try:
        success = await delete_image(public_id)
        if not success:
            raise HTTPException(status_code=404, detail="Photo not found")
        
        return {"ok": True, "message": "Photo deleted"}
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete photo: {str(e)}")


@router.post("/listings/submit")
async def submit_listing_with_photos(
    request: SubmitListingRequest,
    current_user: dict = Depends(require_active_partner)
):
    """
    Submit complete listing with all data including photos.
    This creates the listing and saves all photos to database in one operation.
    Either all of it is saved or none of it is.
    """
    partner_id = current_user["partnerId"]
    enabled = {name: offering for name, offering in request.offerings.items() if offering.enabled}
    
    # Check everything before anything is written
    problems = []
    if not enabled:
        problems.append((["offerings"], "At least one offering must be enabled"))
    for name, offering in enabled.items():
        if not offering.photos:
            problems.append((["offerings", name, "photos"], "Add at least 1 photo"))
    if problems:
        raise ValidationError("Listing validation failed", {"errors": [
            {"field": ".".join(loc), "loc": loc, "msg": message, "message": message}
            for loc, message in problems]})
    _reject_foreign_photos(partner_id, [photo.publicId for photo in request.heroPhotos] + [
        photo.publicId for offering in request.offerings.values() for photo in offering.photos or []])
    
    # Use the first offering photo as hero photo if none was chosen
    hero_photos = request.heroPhotos or [next(iter(enabled.values())).photos[0]]
    
    listing_data = request.model_dump(exclude={"heroPhotos", "offerings"})
    listing = await create_premium_listing(partner_id, listing_data)
    listing_id = str(listing["_id"])
    
    try:
        for photo in hero_photos:
            await add_hero_photo(
                listing_id=listing_id, partner_id=partner_id, photo_data=photo.model_dump())
        
        for offering_type, offering in enabled.items():
            await update_offering(
                listing_id=listing_id,
                partner_id=partner_id,
                offering_type=offering_type,
                offering_data=offering.model_dump(
                    exclude={"photos"}, exclude_unset=True, exclude_none=True)
            )
            for photo in offering.photos:
                await add_offering_photo(
                    listing_id=listing_id, partner_id=partner_id,
                    offering_type=offering_type, photo_data=photo.model_dump())
        
        # Generate SEO metadata for the listing
        from app.services.seo_service import update_listing_seo
        try:
            await update_listing_seo(listing_id)
        except Exception:
            # Don't fail the whole submission if SEO generation fails
            logger.warning("Failed to generate SEO metadata", exc_info=True)
        
        # Submit for review
        await submit_listing_for_review(listing_id, partner_id)
    except Exception:
        # A half-saved listing would be left behind on every retry
        await get_database().premium_listings.delete_one({"_id": listing["_id"]})
        raise
    
    # Get final listing data
    final_listing = await get_premium_listing(listing_id, partner_id)
    
    return {
        "ok": True,
        "listingId": listing_id,
        "message": "Listing submitted successfully",
        "listing": listing_to_internal_response(final_listing)
    }


@router.get("/listings/stats", response_model=dict)
async def get_partner_listings_stats(
    current_user: dict = Depends(require_partner)
):
    """Get partner listings statistics."""
    partner_id = current_user["partnerId"]
    db = get_database()
    
    # Get all listings for this partner
    listings = await db.premium_listings.find({"partnerId": ObjectId(partner_id)}).to_list(length=None)
    
    # Count by status
    total_listings = len(listings)
    pending_review = len([l for l in listings if l.get("verificationStatus")
                          in ["PENDING", "PENDING_REVIEW", "NEEDS_INFO"]])
    approved = len([l for l in listings if l.get("verificationStatus") in ["APPROVED", "APPROVED_VERIFIED"]])
    rejected = len([l for l in listings if l.get("verificationStatus") == "REJECTED"])
    
    # Get analytics data
    total_views = sum(l.get("viewCount", 0) for l in listings)
    total_enquiries = sum(l.get("enquiryCount", 0) for l in listings)
    
    return {
        "totalListings": total_listings,
        "pendingReview": pending_review,
        "approved": approved,
        "rejected": rejected,
        "totalViews": total_views,
        "totalEnquiries": total_enquiries
    }


@router.get("/listings", response_model=dict)
async def get_partner_listings_endpoint(
    page: int = Query(1, ge=1, le=10000),
    pageSize: int = Query(20, ge=1),
    current_user: dict = Depends(require_partner)
):
    """Get all listings for current partner."""
    partner_id = current_user["partnerId"]
    
    listings, total = await get_partner_listings(
        partner_id=partner_id,
        page=page,
        page_size=min(pageSize, 100)  # Cap at 100
    )
    
    return {
        "items": [listing_to_internal_response(listing) for listing in listings],
        "total": total,
        "page": page,
        "pageSize": pageSize
    }


@router.get("/listings/{listing_id}", response_model=dict)
async def get_listing(
    listing_id: str,
    current_user: dict = Depends(require_partner)
):
    """Get listing by ID or slug (partner's own listings only)."""
    partner_id = current_user["partnerId"]
    db = get_database()
    
    # Try to find by ObjectId first, then by slug
    listing = None
    try:
        listing = await db.premium_listings.find_one({
            "_id": ObjectId(listing_id),
            "partnerId": ObjectId(partner_id)
        })
    except Exception as e:
        # ObjectId lookup failed, will try slug
        pass
    
    # If not found by ID, try by slug
    if not listing:
        listing = await db.premium_listings.find_one({
            "slugData.slug": listing_id,
            "partnerId": ObjectId(partner_id)
        })
    
    # Also try partial slug match
    if not listing:
        listing = await db.premium_listings.find_one({
            "slugData.slug": {"$regex": re.escape(listing_id), "$options": "i"},
            "partnerId": ObjectId(partner_id)
        })
    
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    return listing_to_internal_response(listing)


@router.put("/listings/{listing_id}", response_model=dict)
async def update_listing(
    listing_id: str,
    update_data: PremiumListingUpdate,
    current_user: dict = Depends(require_active_partner)
):
    """Update listing - reverts to PENDING if approved listing is edited."""
    partner_id = current_user["partnerId"]
    db = get_database()
    current_listing = await db.premium_listings.find_one({
        "_id": ObjectId(listing_id),
        "partnerId": ObjectId(partner_id)
    })
    
    if not current_listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    changes = update_data.model_dump(exclude_unset=True)
    _reject_foreign_photos(partner_id, [
        photo["publicId"] for offering in (changes.get("offerings") or {}).values()
        for photo in offering.get("photos") or []
    ], already_stored=all_photos(current_listing))
    
    # Update the listing (SEO will be regenerated inside update_premium_listing if needed)
    listing = await update_premium_listing(
        listing_id=listing_id,
        partner_id=partner_id,
        update_data=changes
    )
    
    # If it was approved, revert to PENDING and unpublish
    if await _require_reapproval(db, current_listing):
        listing = await get_premium_listing(listing_id, partner_id)
    
    return listing_to_internal_response(listing)


@router.put("/listings/{listing_id}/offerings/{offering_type}", response_model=dict)
async def update_listing_offering(
    listing_id: str,
    offering_type: OfferingType,
    offering_data: OfferingUpdateRequest,
    current_user: dict = Depends(require_active_partner)
):
    """Update a specific offering - reverts to PENDING if approved."""
    partner_id = current_user["partnerId"]
    
    # Get current listing status
    db = get_database()
    current_listing = await db.premium_listings.find_one({
        "_id": ObjectId(listing_id),
        "partnerId": ObjectId(partner_id)
    })
    
    if not current_listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    listing = await update_offering(
        listing_id=listing_id,
        partner_id=partner_id,
        offering_type=offering_type,
        offering_data={
            key: value for key, value in offering_data.model_dump(exclude_unset=True).items()
            if not (value is None and key in ("title", "description", "features", "enabled"))
        }
    )
    
    # If it was approved, revert to PENDING
    if await _require_reapproval(db, current_listing):
        listing = await get_premium_listing(listing_id, partner_id)
    
    return listing_to_internal_response(listing)


@router.post("/listings/{listing_id}/offerings/{offering_type}/photos", response_model=PhotoUploadResponse)
async def upload_offering_photo(
    listing_id: str,
    offering_type: OfferingType,
    file: UploadFile = File(...),
    enable_compression: bool = True,
    current_user: dict = Depends(require_active_partner)
):
    """Upload photo for specific offering with advanced compression."""
    partner_id = current_user["partnerId"]
    
    # Enhanced file validation
    is_valid, error_message = validate_image_file(file)
    if not is_valid:
        error_msg = error_message or "File validation failed"
        raise ValidationError(error_msg)
    
    try:
        # Upload with offering-specific compression
        upload_result = await upload_offering_photo(
            file=file,
            listing_id=listing_id,
            offering_type=offering_type,
            tags=["premium-listing", f"partner:{partner_id}"]
        )
        
        # Add photo to listing with compression metadata
        photo = await add_offering_photo(
            listing_id=listing_id,
            partner_id=partner_id,
            offering_type=offering_type,
            photo_data=upload_result
        )
        
        return PhotoUploadResponse(**photo)
        
    except ValidationError:
        # Re-raise validation errors as-is
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Photo upload failed: {str(e)}")


@router.post("/listings/{listing_id}/hero-photos", response_model=PhotoUploadResponse)
async def upload_hero_photo(
    listing_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_active_partner)
):
    """Upload hero photo with highest quality compression."""
    partner_id = current_user["partnerId"]
    
    # Enhanced file validation
    is_valid, error_message = validate_image_file(file)
    if not is_valid:
        error_msg = error_message or "File validation failed"
        raise ValidationError(error_msg)
    
    try:
        # Upload with hero-specific compression (higher quality)
        upload_result = await upload_hero_photo(
            file=file,
            listing_id=listing_id,
            tags=["premium-listing", f"partner:{partner_id}", "hero"]
        )
        
        # Add hero photo to listing
        photo = await add_hero_photo(
            listing_id=listing_id,
            partner_id=partner_id,
            photo_data=upload_result
        )
        
        return PhotoUploadResponse(**photo)
        
    except ValidationError:
        # Re-raise validation errors as-is
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Hero photo upload failed: {str(e)}")


@router.get("/listings/{listing_id}/compression-stats")
async def get_listing_compression_stats(
    listing_id: str,
    current_user: dict = Depends(require_partner)
):
    """Get compression statistics for all photos in a listing."""
    partner_id = current_user["partnerId"]
    
    # Get listing to verify ownership
    listing = await get_premium_listing(listing_id, partner_id)
    
    try:
        # Collect all photo public IDs
        public_ids = []
        
        # Hero photos
        for photo in listing.get("heroPhotos", []):
            if isinstance(photo, dict) and "publicId" in photo:
                public_ids.append(photo["publicId"])
        
        # Offering photos
        for offering_type, offering in listing.get("offerings", {}).items():
            for photo in offering.get("photos", []):
                if isinstance(photo, dict) and "publicId" in photo:
                    public_ids.append(photo["publicId"])
        
        # Get compression stats
        stats = await get_compression_stats(public_ids)
        
        return {
            "listing_id": listing_id,
            "stats": stats
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get compression stats: {str(e)}")


@router.delete("/listings/{listing_id}/offerings/{offering_type}/photos/{public_id:path}")
async def delete_offering_photo(
    listing_id: str,
    offering_type: OfferingType,
    public_id: str,
    current_user: dict = Depends(require_active_partner)
):
    """Delete photo from specific offering."""
    partner_id = current_user["partnerId"]
    db = get_database()
    current_listing = await get_premium_listing(listing_id, partner_id)
    
    # Remove from listing
    success = await remove_offering_photo(
        listing_id=listing_id,
        partner_id=partner_id,
        offering_type=offering_type,
        public_id=public_id
    )
    
    if not success:
        raise NotFoundError("Photo", public_id)
    
    await _require_reapproval(db, current_listing)
    
    # Delete the file only if it is this partner's and nothing else on the listing shows it
    still_shown = all_photos(await get_premium_listing(listing_id, partner_id))
    if is_own_asset(public_id, partner_id, listing_id) and public_id not in still_shown:
        try:
            await delete_image(public_id)
        except Exception:
            # Log error but don't fail the request
            logger.warning("Failed to delete image from Cloudinary", exc_info=True)
    
    return {"ok": True}


@router.put("/listings/{listing_id}/basic-info")
async def update_listing_basic_info(
    listing_id: str,
    basic_info: dict,
    current_user: dict = Depends(require_active_partner)
):
    """Update listing basic information (step 1 of wizard) - reverts to PENDING if approved."""
    partner_id = current_user["partnerId"]
    
    # Get current listing status
    db = get_database()
    current_listing = await db.premium_listings.find_one({
        "_id": ObjectId(listing_id),
        "partnerId": ObjectId(partner_id)
    })
    
    if not current_listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    # Extract basic info fields
    update_data = {
        "displayName": basic_info.get("displayName"),
        "overview": basic_info.get("overview"),
        "locality": basic_info.get("locality"),
        "city": basic_info.get("city"),
        "amenities": basic_info.get("amenities"),
        "accessHours": basic_info.get("accessHours"),
        "weekendAccess": basic_info.get("weekendAccess")
    }
    
    # Remove None values
    update_data = _validated_update(
        {k: v for k, v in update_data.items() if v is not None})
    
    listing = await update_premium_listing(
        listing_id=listing_id,
        partner_id=partner_id,
        update_data=update_data
    )
    
    # If it was approved, revert to PENDING
    if await _require_reapproval(db, current_listing):
        listing = await get_premium_listing(listing_id, partner_id)
    
    return listing_to_internal_response(listing)


@router.put("/listings/{listing_id}/location")
async def update_listing_location(
    listing_id: str,
    location_data: dict,
    current_user: dict = Depends(require_active_partner)
):
    """Update listing location information (step 3 of wizard) - reverts to PENDING if approved."""
    partner_id = current_user["partnerId"]
    
    # Get current listing status
    db = get_database()
    current_listing = await db.premium_listings.find_one({
        "_id": ObjectId(listing_id),
        "partnerId": ObjectId(partner_id)
    })
    
    if not current_listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    # Extract location fields
    update_data = {
        "locality": location_data.get("locality"),
        "city": location_data.get("city"),
        "approximateCoordinates": location_data.get("approximateCoordinates"),
        "accessHours": location_data.get("accessHours"),
        "customAccessHours": location_data.get("customAccessHours"),
        "weekendAccess": location_data.get("weekendAccess"),
        "twentyFourSevenAccess": location_data.get("twentyFourSevenAccess"),
        "nearMetro": location_data.get("nearMetro"),
        "metroDetails": location_data.get("metroDetails"),
        "parking": location_data.get("parking"),
        "parkingNotes": location_data.get("parkingNotes"),
        "powerBackup": location_data.get("powerBackup"),
        "internetSpeedMbps": location_data.get("internetSpeedMbps"),
        "wifiDetails": location_data.get("wifiDetails"),
        "houseRules": location_data.get("houseRules"),
        "specialInstructions": location_data.get("specialInstructions")
    }
    
    # Remove None values
    update_data = _validated_update(
        {k: v for k, v in update_data.items() if v is not None})
    
    listing = await update_premium_listing(
        listing_id=listing_id,
        partner_id=partner_id,
        update_data=update_data
    )
    
    # If it was approved, revert to PENDING
    if await _require_reapproval(db, current_listing):
        listing = await get_premium_listing(listing_id, partner_id)
    
    return listing_to_internal_response(listing)


@router.post("/listings/{listing_id}/validate")
async def validate_listing(
    listing_id: str,
    current_user: dict = Depends(require_partner)
):
    """Validate listing for submission."""
    partner_id = current_user["partnerId"]
    
    validation = await validate_listing_for_submission(listing_id, partner_id)
    
    return {
        "isValid": validation.isValid,
        "errors": validation.errors,
        "warnings": validation.warnings
    }


@router.post("/listings/{listing_id}/submit")
async def submit_listing(
    listing_id: str,
    current_user: dict = Depends(require_active_partner)
):
    """Submit listing for admin review."""
    partner_id = current_user["partnerId"]
    
    listing = await submit_listing_for_review(listing_id, partner_id)
    
    return {
        "ok": True,
        "message": "Listing submitted for review",
        "listing": listing_to_internal_response(listing)
    }


@router.put("/listings/{listing_id}/offerings/{offering_type}/photos/reorder")
async def reorder_photos(
    listing_id: str,
    offering_type: OfferingType,
    photo_order: List[str],
    current_user: dict = Depends(require_active_partner)
):
    """Reorder photos within an offering."""
    partner_id = current_user["partnerId"]
    
    listing = await reorder_offering_photos(
        listing_id=listing_id,
        partner_id=partner_id,
        offering_type=offering_type,
        photo_order=photo_order
    )
    
    return listing_to_internal_response(listing)


@router.post("/listings/{listing_id}/save")
async def save_listing(
    listing_id: str,
    current_user: dict = Depends(require_active_partner)
):
    """Save listing (sets status to pending, even for approved listings being re-edited)."""
    partner_id = current_user["partnerId"]
    
    # Get listing to verify ownership
    listing = await get_premium_listing(listing_id, partner_id)
    
    # Always update status to PENDING and unpublish when saving edits
    # This ensures that any edits require admin re-approval
    db = get_database()
    
    # If listing was approved, mark it as PENDING and unpublish
    was_approved = listing.get("verificationStatus") in ["APPROVED", "APPROVED_VERIFIED"]
    
    update_data = {
        "verificationStatus": "PENDING",
        "updatedAt": datetime.utcnow()
    }
    
    # If it was approved, also unpublish it until admin re-approves
    if was_approved:
        update_data["isPublished"] = False
        update_data["adminNotes"] = f"Listing edited by partner on {datetime.now().isoformat()} - Requires re-approval"
    
    await db.premium_listings.update_one(
        {"_id": ObjectId(listing_id)},
        {"$set": update_data}
    )
    
    return {
        "ok": True,
        "message": "Listing saved successfully. Status changed to pending for admin re-approval." if was_approved else "Listing saved successfully",
        "wasApproved": was_approved
    }


@router.post("/temp-photos", response_model=TempPhotoUploadResponse)
async def upload_temporary_photo(
    file: UploadFile = File(...),
    offering_type: Optional[str] = Form(None),
    current_user: dict = Depends(require_active_partner)
):
    """Upload photo to temporary storage without requiring listing ID."""
    partner_id = current_user["partnerId"]
    _check_upload_type(offering_type)
    
    # Enhanced file validation
    is_valid, error_message = validate_image_file(file)
    
    if not is_valid:
        error_msg = error_message or "File validation failed"
        raise ValidationError(error_msg)
    
    try:
        from app.services.cloudinary_service import upload_temporary_photo
        
        # Upload to temporary folder
        upload_result = await upload_temporary_photo(
            file=file,
            partner_id=partner_id,
            offering_type=offering_type,
            tags=["temp-upload", f"partner:{partner_id}"]
        )
        
        return TempPhotoUploadResponse(**upload_result)
        
    except ValidationError:
        # Re-raise validation errors as-is
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Temporary photo upload failed: {str(e)}")


@router.post("/listings/{listing_id}/move-temp-photos")
async def move_temporary_photos(
    listing_id: str,
    request: MoveTempPhotosRequest,
    current_user: dict = Depends(require_active_partner)
):
    """Move temporary photos to permanent listing folder."""
    partner_id = current_user["partnerId"]
    
    # Verify listing ownership
    listing = await get_premium_listing(listing_id, partner_id)
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    
    _check_upload_type(request.offering_type)
    if not all(is_own_asset(public_id, partner_id) for public_id in request.temp_photos):
        raise HTTPException(status_code=403, detail="Not authorized to move these photos")
    
    try:
        from app.services.cloudinary_service import move_temporary_photos_to_listing
        
        # Move photos to permanent location
        moved_photos = await move_temporary_photos_to_listing(
            partner_id=partner_id,
            listing_id=listing_id,
            temp_public_ids=request.temp_photos,
            offering_type=request.offering_type
        )
        
        # Add photos to listing in database
        if moved_photos:
            if request.offering_type and request.offering_type != "hero":
                # Add to specific offering
                for photo_data in moved_photos:
                    await add_offering_photo(
                        listing_id=listing_id,
                        partner_id=partner_id,
                        offering_type=request.offering_type,
                        photo_data=photo_data
                    )
            else:
                # Add as hero photos (when offering_type is None or "hero")
                for photo_data in moved_photos:
                    await add_hero_photo(
                        listing_id=listing_id,
                        partner_id=partner_id,
                        photo_data=photo_data
                    )
        
        if moved_photos:
            await _require_reapproval(get_database(), listing)
        
        return {
            "ok": True,
            "moved_photos": moved_photos,
            "message": f"Moved {len(moved_photos)} photos to listing"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to move photos: {str(e)}")


@router.delete("/temp-photos/{public_id:path}")
async def delete_temporary_photo(
    public_id: str,
    current_user: dict = Depends(require_active_partner)
):
    """Delete temporary photo."""
    partner_id = current_user["partnerId"]
    
    # Verify the photo belongs to this partner
    if not is_own_asset(public_id, partner_id):
        raise HTTPException(status_code=403, detail="Not authorized to delete this photo")
    
    try:
        success = await delete_image(public_id)
        if not success:
            raise HTTPException(status_code=404, detail="Photo not found")
        
        return {"ok": True, "message": "Temporary photo deleted"}
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete photo: {str(e)}")


@router.post("/cleanup-temp-photos")
async def cleanup_old_temporary_photos(
    max_age_hours: int = 24,
    current_user: dict = Depends(require_active_partner)
):
    """Clean up old temporary photos for current partner."""
    partner_id = current_user["partnerId"]
    
    try:
        from app.services.cloudinary_service import cleanup_temporary_photos
        
        success = await cleanup_temporary_photos(partner_id, max_age_hours)
        
        return {
            "ok": success,
            "message": f"Cleaned up temporary photos older than {max_age_hours} hours"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Cleanup failed: {str(e)}")


@router.put("/listings/{listing_id}/availability")
async def update_listing_availability(
    listing_id: str,
    request: dict,
    current_user: dict = Depends(require_active_partner)
):
    """Update listing availability status (available/unavailable)."""
    partner_id = current_user["partnerId"]
    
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
    
    listing_object_id = ObjectId(listing_id)
    
    try:
        db = get_database()
        
        # Update the listing's availability status
        result = await db.premium_listings.update_one(
            {
                "_id": listing_object_id,
                "partnerId": ObjectId(partner_id)
            },
            {
                "$set": {
                    "availabilityStatus": availability_status,
                    "updatedAt": datetime.utcnow()
                }
            }
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Listing not found")
        
        # Get updated listing
        listing = await get_premium_listing(listing_id, partner_id)
        
        return {
            "ok": True,
            "message": f"Availability status updated to {availability_status}",
            "listing": listing_to_internal_response(listing)
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update availability: {str(e)}")