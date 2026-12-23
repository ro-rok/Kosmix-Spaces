"""The "Budget: Low to High" order: cheapest monthly desk or office first."""
import pytest

from app.services.listing_search import NO_PRICE, lowest_monthly_price


def evaluate(expression, doc):
    """Evaluate the few aggregation operators the price expression uses."""
    if isinstance(expression, str) and expression.startswith("$"):
        value = doc
        for key in expression[1:].split("."):
            value = value.get(key) if isinstance(value, dict) else None
        return value
    if not isinstance(expression, dict):
        return expression
    (operator, arguments), = expression.items()
    if operator == "$cond":
        condition, then, otherwise = arguments
        return evaluate(then if evaluate(condition, doc) else otherwise, doc)
    values = [evaluate(argument, doc) for argument in arguments]
    return {
        "$min": lambda: min(values),
        "$and": lambda: all(values),
        "$ne": lambda: values[0] != values[1],
        "$eq": lambda: values[0] == values[1],
        "$gt": lambda: values[0] is not None and values[0] > values[1],
    }[operator]()


def offering(price, unit="month", enabled=True):
    return {"startingPrice": price, "unit": unit, "enabled": enabled}


@pytest.mark.parametrize("offerings, expected", [
    ({"private-offices": offering(12000), "dedicated-desks": offering(8000)}, 8000),
    # Some listings have a price but no unit; those are treated as monthly
    ({"private-offices": offering(8500, None)}, 8500),
    # Hourly and daily prices, rooms and switched-off offerings do not count
    ({"private-offices": offering(32000), "dedicated-desks": offering(1000, "day"),
      "hot-desks": offering(100, "hr")}, 32000),
    ({"private-offices": offering(9000), "meeting-rooms": offering(500, "hr"),
      "event-spaces": offering(700)}, 9000),
    ({"private-offices": offering(9000), "hot-desks": offering(4000, enabled=False)}, 9000),
    # Unpriced listings go last
    ({"private-offices": offering(None)}, NO_PRICE),
    ({"private-offices": offering(0)}, NO_PRICE),
    ({"meeting-rooms": offering(500, "hr")}, NO_PRICE),
    ({}, NO_PRICE),
])
def test_lowest_monthly_price(offerings, expected):
    assert evaluate(lowest_monthly_price(), {"offerings": offerings}) == expected
