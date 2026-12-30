"""Whose an image is, judged by the folder in its public ID.

Uploads go to `.../partners/<partner>/...`, `temp/<partner>/...` or, once
moved, `listings/<listing>/...`, with or without a root folder in front.
"""
from typing import Optional

PARTNER_FOLDERS = ("partners", "temp")


def _folders(public_id: str):
    """(folder, owner) pairs that have at least a file name after them."""
    parts = public_id.split("/")
    return [(parts[i], parts[i + 1]) for i in range(len(parts) - 2)]


def is_own_asset(public_id: str, partner_id: str, listing_id: Optional[str] = None) -> bool:
    """True only if the image sits in this partner's or this listing's folder."""
    return any(
        (folder in PARTNER_FOLDERS and owner == partner_id)
        or (folder == "listings" and listing_id is not None and owner == listing_id)
        for folder, owner in _folders(public_id)
    )


def is_another_partners_asset(public_id: str, partner_id: str) -> bool:
    return any(folder in PARTNER_FOLDERS and owner != partner_id
               for folder, owner in _folders(public_id))
