"""MongoDB conditions for the public listing search filters."""
import re
from typing import Dict, List, Optional, Tuple

from app.db.mongodb import get_database
from app.models.location import LocalityStatus
from app.services.premium_listing_service import ROOM_OFFERINGS, SEAT_OFFERINGS

SEARCH_FIELDS = ("displayName", "location.locality", "location.city", "overview", "amenities")
MAX_SEARCH_WORDS = 10

# Monthly rupees: from (inclusive) and below (exclusive, None if open-ended)
BUDGET_BANDS: Dict[str, Tuple[int, Optional[int]]] = {
    "5k-10k": (5000, 10000),
    "10k-20k": (10000, 20000),
    "20k-40k": (20000, 40000),
    "40k-80k": (40000, 80000),
    "80k+": (80000, None),
}

# Prices in these units are not comparable with monthly ones
NON_MONTHLY_UNITS = ["hr", "day"]

# Sorts listings without a monthly price after every priced one
NO_PRICE = 999_999_999

# Sent by the site for "Other (Not Listed)"
OTHER_LOCALITY = "other-locality"


def split_values(values: Optional[List[str]]) -> List[str]:
    """Flatten repeated and comma-separated query values. Not for localities: names contain commas."""
    return [part.strip() for value in values or [] for part in value.split(",") if part.strip()]


def build_text_filter(query: str) -> List[dict]:
    """Build one condition per word: each word must appear somewhere in the listing.

    Matches parts of words, because the site searches while the visitor types.
    """
    return [
        {"$or": [{field: {"$regex": re.escape(word), "$options": "i"}} for field in SEARCH_FIELDS]}
        for word in query.split()[:MAX_SEARCH_WORDS]
    ]


def build_budget_filter(bands: List[str]) -> List[dict]:
    """Build $or clauses matching listings with a desk or office priced in one of the bands.

    Hourly and daily prices are left out because the bands are monthly.
    """
    clauses = []
    for smallest, below in (BUDGET_BANDS[band] for band in bands if band in BUDGET_BANDS):
        price = {"$gte": smallest} if below is None else {"$gte": smallest, "$lt": below}
        clauses.extend({
            f"offerings.{offering_type}.enabled": True,
            f"offerings.{offering_type}.unit": {"$nin": NON_MONTHLY_UNITS},
            f"offerings.{offering_type}.startingPrice": price,
        } for offering_type in SEAT_OFFERINGS)
    return clauses


def lowest_monthly_price() -> dict:
    """Build an aggregation expression for a listing's cheapest monthly desk or office.

    Counts the same prices as build_budget_filter, so sorting and filtering agree.
    """
    def monthly_price(offering_type: str) -> dict:
        offering = f"$offerings.{offering_type}"
        return {"$cond": [
            {"$and": [
                {"$eq": [f"{offering}.enabled", True]},
                {"$gt": [f"{offering}.startingPrice", 0]},
                *({"$ne": [f"{offering}.unit", unit]} for unit in NON_MONTHLY_UNITS),
            ]},
            f"{offering}.startingPrice",
            NO_PRICE,
        ]}
    
    return {"$min": [monthly_price(offering_type) for offering_type in SEAT_OFFERINGS]}


async def build_locality_filter(values: List[str]) -> List[dict]:
    """Build $or clauses for localities given as IDs, names or "other-locality".

    The site sends locality IDs, but listings store the locality's name.
    """
    approved = await get_database().localities.find(
        {"status": LocalityStatus.APPROVED.value}
    ).to_list(length=None)
    by_id = {locality["id"]: locality for locality in approved}
    clauses = []
    for value in values:
        if value == OTHER_LOCALITY:
            clauses.append({"location.locality": {"$nin": [locality["name"] for locality in approved]}})
        elif value in by_id:
            clauses.append({
                "location.locality": by_id[value]["name"],
                "location.city": by_id[value]["cityName"],
            })
        else:
            clauses.append({"location.locality": value})
    return clauses


def parse_team_size(value: str) -> Tuple[int, Optional[int]]:
    """Parse "12", "6-15" or "50+" into (smallest, largest); largest is None if open-ended."""
    value = value.strip()
    if value.endswith("+"):
        return int(value[:-1]), None
    if "-" in value:
        smallest, largest = value.split("-")
        return int(smallest), int(largest)
    return int(value), int(value)


def build_team_size_filter(smallest: int, largest: Optional[int]) -> List[dict]:
    """Build MongoDB $or clauses matching listings that can seat a team.

    Counts the same offerings as get_seat_range, so results agree with the
    capacity shown on each listing.
    """
    def at_most_largest(path: str) -> dict:
        return {} if largest is None else {path: {"$lte": largest}}
    
    def single_value(path: str) -> dict:
        return {path: {"$gte": smallest} if largest is None else {"$gte": smallest, "$lte": largest}}
    
    no_seat_offerings = {f"offerings.{t}.enabled": {"$ne": True} for t in SEAT_OFFERINGS}
    clauses = []
    for offering_type in SEAT_OFFERINGS + ROOM_OFFERINGS:
        capacity = f"offerings.{offering_type}.capacity"
        clauses.append({
            f"offerings.{offering_type}.enabled": True,
            **(no_seat_offerings if offering_type in ROOM_OFFERINGS else {}),
            "$or": [
                {**at_most_largest(f"{capacity}.min"), f"{capacity}.max": {"$gte": smallest}},
                {**at_most_largest(f"{capacity}.minSeats"), f"{capacity}.maxSeats": {"$gte": smallest}},
                single_value(f"{capacity}.seats"),
                single_value(f"{capacity}.capacity"),
            ]
        })
    return clauses
