"""The one-line budget shown in the admin listing table.

Only prices recorded on an enabled offering are used; nothing is estimated.
"""
from app.services.listing_search import NON_MONTHLY_UNITS, SEAT_OFFERINGS

NOT_PROVIDED = "Not provided"


def budget_display_text(offerings) -> str:
    priced = []
    for name, offering in (offerings or {}).items():
        if not isinstance(offering, dict) or not offering.get("enabled"):
            continue
        price = offering.get("startingPrice")
        if isinstance(price, bool) or not isinstance(price, (int, float)) or not price > 0:
            continue
        unit = offering.get("unit")
        if not isinstance(unit, str) or unit.strip().upper() in ("", "NA", "N/A"):
            unit = None
        priced.append((name, price, unit))
    if not priced:
        return NOT_PROVIDED

    # A desk or office by the month says the most about a space, so it comes first
    desks = [item for item in priced if item[0] in SEAT_OFFERINGS]
    monthly = [item for item in desks if item[2] not in NON_MONTHLY_UNITS]
    _, price, unit = min(monthly or desks or priced, key=lambda item: item[1])
    text = f"₹{_indian_grouping(price)}"
    return f"{text}/{unit}" if unit else text


def _indian_grouping(amount) -> str:
    """12,50,000 rather than 1,250,000."""
    whole, _, fraction = f"{amount:.2f}".partition(".")
    head, tail = whole[:-3], whole[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    text = ",".join(groups + [tail])
    return text if fraction == "00" else f"{text}.{fraction}"
