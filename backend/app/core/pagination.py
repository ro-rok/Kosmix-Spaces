"""Page totals for admin lists whose body is a plain array.

Headers keep the response shape the admin portal already reads.
"""
from fastapi import Response

PAGING_HEADERS = ["X-Total-Count", "X-Page", "X-Page-Size", "X-Total-Pages"]
MAX_PAGE = 100_000


def set_paging_headers(response: Response, total: int, page: int, page_size: int) -> None:
    values = (total, page, page_size, (total + page_size - 1) // page_size)
    for name, value in zip(PAGING_HEADERS, values):
        response.headers[name] = str(value)
