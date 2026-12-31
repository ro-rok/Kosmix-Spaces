"""Per-visitor limits on the public forms and the sign-ins.

The counts live in this process: the service runs as one, and a restart forgets them.
"""
import math
import time
from collections import deque

from fastapi import Request

from app.core.config import get_settings
from app.core.errors import AppError

# Stops a flood of different addresses from filling memory
MAX_TRACKED = 10_000

_hits: dict = {}


class TooManyRequestsError(AppError):
    def __init__(self, retry_after: int):
        minutes = math.ceil(retry_after / 60)
        super().__init__(
            code="RATE_LIMIT_EXCEEDED",
            message=f"Too many attempts. Try again in {minutes} minute{'s' if minutes > 1 else ''}.",
            details={"retryAfterSeconds": retry_after},
            status_code=429,
        )
        self.headers = {"Retry-After": str(retry_after)}


def client_address(request: Request) -> str:
    """The visitor's address.

    Cloudflare sits in front of the service and sets CF-Connecting-IP itself, replacing
    anything a visitor sends. Without it, request.client is the hosting proxy, which
    every visitor shares.
    """
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return (request.headers.get("cf-connecting-ip") or forwarded
            or (request.client.host if request.client else "unknown"))


def limit(rule: str, attempts: int, seconds: int):
    """A route dependency allowing `attempts` calls per address in any `seconds`."""

    async def check(request: Request):
        if not get_settings().RATE_LIMIT_ENABLED:
            return
        now = time.monotonic()
        key = (rule, client_address(request))
        hits = _hits.get(key)
        if hits is None:
            if len(_hits) >= MAX_TRACKED:
                _hits.pop(next(iter(_hits)))
            hits = _hits[key] = deque()
        while hits and hits[0] <= now - seconds:
            hits.popleft()
        if len(hits) >= attempts:
            raise TooManyRequestsError(max(1, math.ceil(hits[0] + seconds - now)))
        hits.append(now)

    return check


def refund(rule: str, request: Request) -> None:
    """Give one attempt back, so that a successful sign-in does not use up the allowance."""
    hits = _hits.get((rule, client_address(request)))
    if hits:
        hits.pop()


def reset() -> None:
    _hits.clear()
