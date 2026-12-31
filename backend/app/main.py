"""FastAPI main application."""
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import http_exception_handler
from starlette.exceptions import HTTPException as StarletteHTTPException
import logging
from contextlib import asynccontextmanager
from bson.errors import InvalidId

from app.core.config import get_settings
from app.core.errors import AppError, ValidationError
from app.core.pagination import PAGING_HEADERS
from app.core.logging_config import setup_logging
from app.db.mongodb import connect_to_mongo, close_mongo_connection
from app.db.indexes import create_indexes
from app.middleware.error_tracking import ErrorTrackingMiddleware, SecurityHeadersMiddleware

# Import routers
from app.routers import (
    premium_public,
    auth_partner, 
    auth_admin, 
    premium_listings,
    admin_premium_listings,
    admin_partners,
    admin_locations,
    leads, 
    visits, 
    analytics,
    design_system,
    performance,
    locations,
    keep_alive,
    sitemap,
    health,
    blogs
)
settings = get_settings()

# Setup logging filters to suppress health check spam
setup_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan events: startup and shutdown."""
    # Startup
    await connect_to_mongo()
    await create_indexes()
    
    # Initialize performance monitoring
    from app.services.performance_service import cleanup_cache_task, DatabaseOptimizer
    from app.services.keep_alive_service import start_keep_alive_service, stop_keep_alive_service
    import asyncio
    
    # Start background cache cleanup task
    cleanup_task = asyncio.create_task(cleanup_cache_task())
    
    # Start keep-alive service if enabled
    if settings.KEEP_ALIVE_ENABLED:
        try:
            import logging
            keep_alive_logger = logging.getLogger(__name__)
            await start_keep_alive_service()
            keep_alive_logger.info("Keep-alive service started successfully")
        except Exception as e:
            import logging
            keep_alive_logger = logging.getLogger(__name__)
            keep_alive_logger.error(f"Failed to start keep-alive service: {e}", exc_info=True)
            # Don't fail startup if keep-alive fails
    
    # Initialize database optimization
    try:
        from app.db.mongodb import get_database
        db = get_database()  # Remove await - get_database() is not async
        optimizer = DatabaseOptimizer(db)
        await optimizer.create_indexes()
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.warning(f"Failed to initialize database optimization: {e}")
    
    yield
    
    # Shutdown
    cleanup_task.cancel()
    if settings.KEEP_ALIVE_ENABLED:
        await stop_keep_alive_service()
    await close_mongo_connection()


app = FastAPI(
    title="Kosmix Spaces API",
    description="Backend API for Kosmix Spaces premium workspace marketplace",
    version="2.0.0",
    lifespan=lifespan,
    # Bodies sent without a Content-Type are still read as JSON, as before
    strict_content_type=False
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", *PAGING_HEADERS],
)

# Add custom middleware
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(ErrorTrackingMiddleware)

# Exception handlers
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Handle Pydantic validation errors with enhanced formatting."""
    # Convert errors to JSON-serializable format with better structure
    errors = []
    for error in exc.errors():
        # Extract field path
        field_path = ".".join(str(loc) for loc in error.get("loc", []))
        
        # Never echo a password back, on its own or inside the whole body
        value = error.get("input")
        if "password" in field_path.lower() or (isinstance(value, dict) and "password" in value):
            value = None
        
        # Create structured error
        error_dict = {
            "loc": list(error.get("loc", [])),
            "msg": error.get("msg"),
            "field": field_path,
            "type": error.get("type"),
            "message": error.get("msg"),
            "input": str(value)[:200] if value is not None else None,
            # A custom validator puts its exception here, which is not JSON
            "context": {key: str(item) for key, item in error.get("ctx", {}).items()}
        }
        errors.append(error_dict)
    
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Request validation failed",
                "details": {
                    "errors": errors,
                    "error_count": len(errors)
                }
            }
        }
    )


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    """Handle application errors."""
    return JSONResponse(
        status_code=exc.status_code,
        content=exc.to_dict(),
        headers=getattr(exc, "headers", None)
    )


@app.exception_handler(StarletteHTTPException)
async def server_error_without_details(request: Request, exc: StarletteHTTPException):
    """Routes put exception text in 500 responses; log it here and keep it here."""
    if exc.status_code >= 500:
        logging.getLogger(__name__).error(
            "%s %s failed: %s", request.method, request.url.path, exc.detail)
        exc = StarletteHTTPException(
            exc.status_code, "An internal error occurred. Please try again later.",
            headers=exc.headers)
    return await http_exception_handler(request, exc)


@app.exception_handler(InvalidId)
async def invalid_id_handler(request: Request, exc: InvalidId):
    """A malformed database ID in a URL or body is the caller's mistake."""
    error = ValidationError("Invalid ID")
    return JSONResponse(status_code=error.status_code, content=error.to_dict())


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    """Handle general exceptions with enhanced logging and error details."""
    import traceback
    import logging
    
    # Log the full exception for debugging
    logger = logging.getLogger(__name__)
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    
    # Don't expose internal details in production
    error_details = {}
    if settings.debug:
        error_details = {
            "exception_type": type(exc).__name__,
            "traceback": traceback.format_exc()
        }
    
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An internal error occurred. Please try again later.",
                "details": error_details
            }
        }
    )


# Include routers
# Public routes (premium only)
app.include_router(premium_public.router, prefix="/api/public", tags=["Public Premium"])

# Public blog routes
app.include_router(blogs.public_router, prefix="/api/public", tags=["Blog Public"])

# Location management routes
app.include_router(locations.router, tags=["Locations"])

# Authentication routes
app.include_router(auth_partner.router, prefix="/api/partner/auth", tags=["Partner Auth"])
app.include_router(auth_admin.router, prefix="/api/admin/auth", tags=["Admin Auth"])

# Partner routes (premium only)
app.include_router(premium_listings.router, prefix="/api/partner", tags=["Partner Premium"])

# Admin routes (premium only)
app.include_router(admin_premium_listings.router, prefix="/api/admin", tags=["Admin Premium Listings"])
app.include_router(admin_partners.router, prefix="/api/admin", tags=["Admin Partners"])
app.include_router(admin_locations.router, prefix="/api/admin", tags=["Admin Locations"])
app.include_router(leads.router, prefix="/api/admin", tags=["Admin Leads"])
app.include_router(visits.router, prefix="/api/admin", tags=["Admin Visits"])
app.include_router(blogs.router, prefix="/api/admin", tags=["Blog Management"])

# Analytics routes
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])
app.include_router(analytics.admin_router, prefix="/api/admin", tags=["Admin Analytics"])
app.include_router(analytics.partner_router, prefix="/api/partner", tags=["Partner Analytics"])

# Design system routes
app.include_router(design_system.router, prefix="/api/design-system", tags=["Design System"])

# Performance monitoring routes
app.include_router(performance.router, prefix="/api/performance", tags=["Performance"])

# Keep-alive service routes
app.include_router(keep_alive.router, prefix="/api", tags=["Keep Alive"])

# Health check routes (both /health and /api/health for compatibility)
app.include_router(health.router, tags=["Health"])
app.include_router(health.router, prefix="/api", tags=["Health"])

# Sitemap routes (no prefix for /sitemap.xml, but admin routes have prefix)
app.include_router(sitemap.router, tags=["Sitemap"])


@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "message": "Kosmix Spaces Premium API",
        "version": "2.0.0",
        "features": [
            "Premium listing management",
            "Enhanced slug-based routing",
            "Premium offering management",
            "Advanced photo management",
            "Enhanced authentication",
            "Comprehensive analytics",
            "Keep-alive service"
        ],
        "docs": "/docs"
    }
