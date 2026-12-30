import { Listing, PartnerStatus, LeadStatus, VisitStatus } from "@/types/models";
import { performanceCache } from "@/lib/performance";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

// Enhanced API Error class with structured error information
export class ApiError extends Error {
  constructor(
    public status: number, 
    message: string, 
    public code?: string,
    public details?: any
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Auth token management
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken || localStorage.getItem("kosmix_auth_token");
}

// Enhanced API client with automatic auth injection, error normalization, and caching
async function apiRequest<T>(
  endpoint: string, 
  options: RequestInit = {},
  cacheKey?: string,
  cacheTTL?: number,
  onResponse?: (response: Response) => void
): Promise<T> {
  // Check cache first for GET requests
  if (cacheKey && (!options.method || options.method === 'GET')) {
    const cached = performanceCache.get(cacheKey) as T | null;
    if (cached) {
      return cached;
    }
  }

  const url = `${API_BASE_URL}/api${endpoint}`;
  
  // Prepare headers with automatic auth injection
  const headers: Record<string, string> = {
    ...options.headers as Record<string, string>,
  };

  // Only set Content-Type if not explicitly overridden and not FormData
  if (!headers.hasOwnProperty("Content-Type") && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  // Auto-inject Bearer token for authenticated requests
  const token = getAuthToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  
  const requestOptions: RequestInit = {
    ...options,
    headers,
  };
  
  try {
    const response = await fetch(url, requestOptions);
    onResponse?.(response);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      
      // Normalize error response structure
      const error = errorData.error || errorData;
      let errorMessage = error?.message || `HTTP ${response.status}: ${response.statusText}`;
      let errorCode = error?.code;
      let errorDetails = error?.details;
      
      // Handle validation errors (422)
      if (response.status === 422 && error?.details?.errors) {
        console.error("Validation errors:", error.details.errors);
        errorMessage = `Validation failed: ${error.details.errors.map((e: any) => `${e.loc?.join('.')} - ${e.msg}`).join(', ')}`;
        errorCode = "VALIDATION_ERROR";
        errorDetails = error.details.errors;
      }
      
      // Handle authentication errors (401)
      if (response.status === 401) {
        errorCode = "UNAUTHORIZED";
        errorMessage = error?.message || errorData.detail || "Authentication required or session expired";
        // Clear invalid token
        localStorage.removeItem("kosmix_auth_token");
        setAuthToken(null);
      }
      
      // Handle authorization errors (403)
      if (response.status === 403) {
        errorCode = "FORBIDDEN";
        errorMessage = error?.message || errorData.detail || "Access denied - insufficient permissions";
      }
      
      // Handle not found errors (404)
      if (response.status === 404) {
        errorCode = "NOT_FOUND";
        errorMessage = error?.message || errorData.detail || "Resource not found";
      }
      
      throw new ApiError(response.status, errorMessage, errorCode, errorDetails);
    }

    // 204 has no body; reading it as JSON would report a success as a network error
    const data = response.status === 204 ? undefined : await response.json();
    
    // Cache successful GET responses
    if (cacheKey && (!options.method || options.method === 'GET')) {
      performanceCache.set(cacheKey, data);
    }
    
    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    // Network or other errors
    throw new ApiError(
      0,
      `Network error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      "NETWORK_ERROR"
    );
  }
}

// Enhanced API client with comprehensive endpoint mapping
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

/** A list endpoint that returns a plain array and puts its totals in X-Total-* headers. */
async function apiPage<T>(endpoint: string, params: Record<string, unknown>): Promise<Page<T>> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) query.append(key, String(value));
  });
  let headers: Headers | undefined;
  const items = await apiRequest<T[]>(`${endpoint}?${query}`, {}, undefined, undefined, r => { headers = r.headers; });
  const count = (name: string, fallback: number) => {
    const value = Number(headers?.get(name) ?? NaN);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    items,
    total: count("X-Total-Count", items.length),
    page: count("X-Page", 1),
    totalPages: count("X-Total-Pages", 1),
  };
}

export const api = {
  // Authentication endpoints
  auth: {
    // Partner authentication
    registerPartner: (data: {
      workspaceBrandName: string;
      contactName: string;
      phone: string;
      email: string;
      password: string;
    }) =>
      apiRequest<{
        partnerId: string;
        workspaceBrandName: string;
        contactName: string;
        phone: string;
        email: string;
        status: string;
      }>("/partner/auth/register", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    loginPartner: (data: { email: string; password: string }) =>
      apiRequest<{ accessToken: string; tokenType: string }>("/partner/auth/login", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    logoutPartner: () =>
      apiRequest<{ ok: boolean }>("/partner/auth/logout", {
        method: "POST",
      }),

    getPartnerMe: () =>
      apiRequest<{
        partnerId: string;
        workspaceBrandName: string;
        contactName: string;
        phone: string;
        email: string;
        status: PartnerStatus;
      }>("/partner/auth/me", {}, "partner-me", 60000),

    // Admin authentication
    loginAdmin: (data: { email: string; password: string }) =>
      apiRequest<{ accessToken: string; tokenType: string }>("/admin/auth/login", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    getAdminMe: () =>
      apiRequest<{
        adminId: string;
        email: string;
        role: string;
      }>("/admin/auth/me", {}, "admin-me", 60000),
  },

  // Public endpoints (premium only)
  public: {
    // Localities - cache for 10 minutes
    getLocalities: () => 
      apiRequest<{
        by_city: Record<string, Array<{ id: string; name: string; popular: boolean; metroConnected?: boolean }>>;
        localities: Array<{ id: string; name: string; city: string; popular: boolean; metroConnected?: boolean }>;
      }>("/public/localities", {}, "localities", 600000),

    // Cities - cache for 30 minutes
    getCities: () =>
      apiRequest<Array<{
        id: string;
        name: string;
        displayName: string;
        isActive: boolean;
        metroAvailable: boolean;
      }>>("/locations/cities", {}, "cities", 1800000),

    // Premium listings - cache based on params
    getListings: (params: {
      query?: string;
      city?: string[];
      locality?: string[];
      budgetBand?: string[];
      teamSize?: string;
      meetingRooms?: boolean;
      privateOffice?: boolean;
      verifiedOnly?: boolean;
      amenities?: string[];
      sort?: "best_match" | "recommended" | "most_enquired" | "budget_low";
      page?: number;
      pageSize?: number;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        // Lists are sent as repeated parameters
        (Array.isArray(value) ? value : [value]).forEach((item) => {
          if (item !== undefined && item !== null) {
            searchParams.append(key, String(item));
          }
        });
      });
      
      const cacheKey = `premium-listings-${searchParams.toString()}`;
      
      return apiRequest<{
        items: any[];
        total: number;
        page: number;
        pageSize: number;
      }>(`/public/listings?${searchParams}`, {}, cacheKey, 300000);
    },

    getListingBySlug: (slug: string) => {
      // Get or create session ID for location reveal
      let sessionId = sessionStorage.getItem('analytics_session_id');
      if (!sessionId) {
        sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        sessionStorage.setItem('analytics_session_id', sessionId);
      }
      
      return apiRequest<any>(`/public/listings/${slug}`, {
        headers: {
          "X-Session-ID": sessionId
        }
      }, `premium-listing-${slug}`, 300000);
    },

    // Leads (Enquiries)
    createLead: (lead: {
      name: string;
      phone: string;
      email?: string;
      company?: string;
      preferredLocalities: string[];
      teamSizeBand: string;
      budgetBandId: string;
      spaceType: string;
      moveInTimeframe?: string;
      meetingRoomsAddon?: boolean;
      gstInvoiceRequired?: boolean;
      parkingNeeded?: boolean;
      powerBackupRequired?: boolean;
      nearMetroPreferred?: boolean;
      notes?: string;
      source?: string;
      listingSlug?: string;
    }) => {
      // Get or create session ID
      let sessionId = sessionStorage.getItem('analytics_session_id');
      if (!sessionId) {
        sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        sessionStorage.setItem('analytics_session_id', sessionId);
      }
      
      return apiRequest<{ success: boolean; leadId: string; message: string; whatsappDeepLink?: string }>("/public/leads", {
        method: "POST",
        body: JSON.stringify(lead),
        headers: {
          "X-Session-ID": sessionId
        }
      });
    },
    
    // Get related listings
    getRelatedListings: (slug: string, limit: number = 6) =>
      apiRequest<{
        items: import("@/types/models").Listing[];
        total: number;
      }>(`/public/listings/${slug}/related?limit=${limit}`),

    // Site visits
    createSiteVisit: (visit: {
      name: string;
      phone: string;
      email?: string;
      listingIds: string[];
      preferredSlots: Array<{
        date: string;
        timeWindow: string;
      }>;
      visitorCount: number;
    }) =>
      apiRequest<{
        visitRequestId: string;
        message: string;
      }>("/public/site-visits", {
        method: "POST",
        body: JSON.stringify(visit),
      }),
  },

  // Public blog endpoints
  blog: {
    getBlogs: (params: { page?: number; limit?: number; category?: string; tag?: string; search?: string } = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== "") sp.append(k, String(v)); });
      return apiRequest<{ blogs: any[]; total: number; page: number; limit: number; totalPages: number }>(
        `/public/blogs/?${sp}`
      );
    },
    getCategories: () => apiRequest<{ name: string; count: number }[]>("/public/blogs/categories"),
    getPost: (slug: string) => apiRequest<any>(`/public/blogs/${slug}`),
  },

  // Partner endpoints
  partner: {
    // Listings management
    getListings: (params: {
      page?: number;
      pageSize?: number;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      });
      
      return apiRequest<Array<any>>(`/partner/listings?${searchParams}`);
    },

    getListing: (listingId: string) =>
      apiRequest<any>(`/partner/listings/${listingId}`),

    // Submit complete listing with all photos (new listing)
    submitListing: (data: {
      displayName: string;
      overview: string;
      locality: string;
      city: string;
      amenities: string[];
      accessHours?: string;
      weekendAccess: boolean;
      nearMetro: boolean;
      metroNote?: string;
      parking?: string;
      powerBackup: boolean;
      heroPhotos: Array<{
        url: string;
        publicId: string;
        width: number;
        height: number;
        bytes: number;
        format: string;
      }>;
      offerings: Record<string, any>;
    }) =>
      apiRequest<{
        ok: boolean;
        listingId: string;
        message: string;
        listing: any;
      }>("/partner/listings/submit", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    // Submit existing listing for review
    submitExistingListing: (listingId: string) =>
      apiRequest<{
        ok: boolean;
        message: string;
        listing: any;
      }>(`/partner/listings/${listingId}/submit`, {
        method: "POST",
      }),

    createListing: (data: any) =>
      apiRequest<any>("/partner/listings", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    updateListing: (listingId: string, data: any) =>
      apiRequest<any>(`/partner/listings/${listingId}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),

    // Simple photo upload - uploads to Cloudinary, returns URL
    // Photo is NOT saved to database until listing is submitted
    uploadPhoto: (file: File, offeringType: string = "hero") => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('offering_type', offeringType);
      
      return apiRequest<{
        ok: boolean;
        photo: {
          url: string;
          publicId: string;
          width: number;
          height: number;
          bytes: number;
          format: string;
        };
      }>(`/partner/upload-photo`, {
        method: "POST",
        body: formData,
      });
    },

    // Delete photo from Cloudinary (before listing is submitted)
    deletePhoto: (publicId: string) =>
      apiRequest<{ ok: boolean; message: string }>(`/partner/delete-photo/${encodeURIComponent(publicId)}`, {
        method: "DELETE",
      }),

    // Remove a saved photo from one offering of a listing
    deleteListingPhoto: (listingId: string, offeringType: string, publicId: string) =>
      apiRequest<{ ok: boolean }>(
        `/partner/listings/${listingId}/offerings/${offeringType}/photos/${encodeURIComponent(publicId)}`,
        { method: "DELETE" },
      ),

    // Add new locality
    addLocality: (data: {
      name: string;
      cityId: string;
      metroConnected?: boolean;
      metroNote?: string;
    }) =>
      apiRequest<{
        id: string;
        name: string;
        cityId: string;
        status: string;
        message?: string;
      }>("/locations/localities", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    // Get partner listings statistics
    getListingsStats: () =>
      apiRequest<{
        totalListings: number;
        pendingReview: number;
        approved: number;
        rejected: number;
        totalViews: number;
        totalEnquiries: number;
      }>("/partner/listings/stats"),

    // Update listing availability status
    updateAvailability: (listingId: string, availabilityStatus: string) =>
      apiRequest<{
        ok: boolean;
        message: string;
        listing: any;
      }>(`/partner/listings/${listingId}/availability`, {
        method: "PUT",
        body: JSON.stringify({ availability_status: availabilityStatus }),
      }),
  },

  // Admin endpoints
  admin: {
    // Partner management
    getPartners: (params: {
      status?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      });
      
      return apiRequest<{
        items: Array<{
          partnerId: string;
          workspaceBrandName: string;
          contactName: string;
          phone: string;
          email: string;
          status: PartnerStatus;
        }>;
        total: number;
        page: number;
        pageSize: number;
      }>(`/admin/partners?${searchParams}`);
    },

    getPartner: (partnerId: string) =>
      apiRequest<{
        partnerId: string;
        workspaceBrandName: string;
        contactName: string;
        phone: string;
        email: string;
        status: PartnerStatus;
      }>(`/admin/partners/${partnerId}`),

    updatePartnerStatus: (partnerId: string, data: {
      status: PartnerStatus;
      notes?: string;
    }) =>
      apiRequest<{
        partnerId: string;
        workspaceBrandName: string;
        contactName: string;
        phone: string;
        email: string;
        status: PartnerStatus;
      }>(`/admin/partners/${partnerId}/status`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    deletePartner: (partnerId: string) =>
      apiRequest<{ message: string }>(`/admin/partners/${partnerId}`, {
        method: "DELETE",
      }),

    // Premium listing moderation (only)
    getListings: (params: {
      status?: string;
      page?: number;
      pageSize?: number;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      });
      
      return apiRequest<Array<any>>(`/admin/premium-listings?${searchParams}`);
    },

    getListing: (listingId: string) =>
      apiRequest<any>(`/admin/premium-listings/${listingId}`),

    approveListing: (listingId: string, notes?: string) =>
      apiRequest<{ ok: boolean; message: string }>(`/admin/premium-listings/${listingId}/approve`, {
        method: "POST",
        body: JSON.stringify({ notes }),
      }),

    needsInfoListing: (listingId: string, notes: string) =>
      apiRequest<{ ok: boolean; message: string }>(`/admin/premium-listings/${listingId}/needs-info`, {
        method: "POST",
        body: JSON.stringify({ notes }),
      }),

    rejectListing: (listingId: string, reason: string) =>
      apiRequest<{ ok: boolean; message: string }>(`/admin/premium-listings/${listingId}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),

    updateListingAvailability: (listingId: string, availabilityStatus: string) =>
      apiRequest<{ ok: boolean; message: string; listing: any }>(`/admin/premium-listings/${listingId}/availability`, {
        method: "PUT",
        body: JSON.stringify({ availability_status: availabilityStatus }),
      }),

    deleteListing: (listingId: string) =>
      apiRequest<{ ok: boolean; message: string }>(`/admin/premium-listings/${listingId}`, {
        method: "DELETE",
      }),

    // Locality management
    getLocalities: (params: {
      query?: string;
      cityId?: string;
      status?: string;
      page?: number;
      pageSize?: number;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      });
      
      return apiRequest<{
        localities: Array<{
          id: string;
          name: string;
          cityId: string;
          cityName: string;
          status: string;
          popular: boolean;
          metroConnected: boolean;
          addedBy?: string;
          addedByType: string;
          listingCount: number;
          enquiryCount: number;
          createdAt: string;
        }>;
        totalCount: number;
        approvedCount: number;
        pendingCount: number;
        rejectedCount: number;
      }>(`/admin/localities/search?${searchParams}`);
    },

    approveLocality: (localityId: string, data: {
      action: "APPROVE" | "REJECT";
      rejectionReason?: string;
      popular?: boolean;
    }) =>
      apiRequest<{
        id: string;
        name: string;
        status: string;
        message?: string;
      }>(`/locations/localities/${localityId}/approve`, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    // Lead management
    getLeads: (params: {
      status?: LeadStatus;
      locality?: string;
      page?: number;
      pageSize?: number;
    } = {}) => apiPage<any>("/admin/leads", params),

    updateLead: (leadId: string, data: {
      status?: LeadStatus;
      assignedTo?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH';
    }) =>
      apiRequest<any>(`/admin/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    // Site visit management
    getSiteVisits: (params: {
      status?: VisitStatus;
      leadId?: string;
      page?: number;
      pageSize?: number;
    } = {}) => apiPage<any>("/admin/site-visits", params),

    updateSiteVisit: (visitId: string, data: {
      status?: VisitStatus;
      confirmedSlot?: {
        date: string;
        timeSlot: string;
      };
      opsOwner?: string;
      partnerNotes?: string;
      customerNotes?: string;
    }) =>
      apiRequest<any>(`/admin/site-visits/${visitId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    // Blog management
    getBlogs: (params: {
      page?: number;
      limit?: number;
      status_filter?: string;
      category?: string;
      tag?: string;
      search?: string;
    } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
          searchParams.append(key, String(value));
        }
      });
      return apiRequest<{
        blogs: any[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      }>(`/admin/blogs/?${searchParams}`);
    },

    getBlog: (blogId: string) =>
      apiRequest<any>(`/admin/blogs/${blogId}`),

    createBlog: (data: any) =>
      apiRequest<any>("/admin/blogs/", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    updateBlog: (blogId: string, data: any) =>
      apiRequest<any>(`/admin/blogs/${blogId}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),

    deleteBlog: (blogId: string) =>
      apiRequest<void>(`/admin/blogs/${blogId}`, { method: "DELETE" }),

    publishBlog: (blogId: string, data: { publishNow: boolean; scheduledFor?: string; sendNotifications?: boolean }) =>
      apiRequest<any>(`/admin/blogs/${blogId}/publish`, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    updateBlogSeo: (blogId: string, data: any) =>
      apiRequest<any>(`/admin/blogs/${blogId}/seo`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),

    uploadBlogImage: (formData: FormData) =>
      apiRequest<{ image: any; tempPublicId: string }>("/admin/blogs/upload-image", {
        method: "POST",
        body: formData,
      }),

    searchWorkspacesForBlog: (params: { query?: string; city?: string } = {}) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value) searchParams.append(key, String(value));
      });
      return apiRequest<any[]>(`/admin/blogs/workspaces/search?${searchParams}`);
    },
  },

  // Analytics endpoints
  analytics: {
    // Track events in batch
    trackEvents: (events: Array<{
      eventId: string;
      eventName: string;
      timestamp: number;
      sessionId: string;
      userRole: 'anon' | 'partner' | 'admin';
      listingId?: string;
      listingSlug?: string;
      partnerId?: string;
      referrer?: string;
      path: string;
      metadata?: Record<string, any>;
    }>) =>
      apiRequest<{ success: boolean; eventsTracked: number; message: string }>("/analytics/events", {
        method: "POST",
        body: JSON.stringify({ events }),
      }),

    // Get admin analytics dashboard data
    getAdminAnalytics: (params?: {
      startDate?: string;
      endDate?: string;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.startDate) searchParams.append('start_date', params.startDate);
      if (params?.endDate) searchParams.append('end_date', params.endDate);
      
      const queryString = searchParams.toString();
      return apiRequest<{
        totalViews: number;
        totalEnquiries: number;
        totalSearches: number;
        partnerSignups: number;
        conversionRate: number;
        topLocalities: Array<{ locality: string; searches: number; views: number }>;
        topListings: Array<{ listingId: string; displayName: string; views: number; enquiries: number }>;
      }>(`/analytics/admin${queryString ? `?${queryString}` : ''}`, {}, `admin-analytics-${queryString}`, 300000);
    },

    // Get time-series analytics
    getTimeSeries: (params?: {
      startDate?: string;
      endDate?: string;
      partnerId?: string;
      listingId?: string;
      granularity?: 'day' | 'week' | 'month';
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.startDate) searchParams.append('start_date', params.startDate);
      if (params?.endDate) searchParams.append('end_date', params.endDate);
      if (params?.partnerId) searchParams.append('partner_id', params.partnerId);
      if (params?.listingId) searchParams.append('listing_id', params.listingId);
      if (params?.granularity) searchParams.append('granularity', params.granularity);
      
      const queryString = searchParams.toString();
      return apiRequest<{
        dataPoints: Array<{
          date: string;
          views: number;
          enquiries: number;
          searches: number;
          clicks: number;
        }>;
        startDate: string;
        endDate: string;
      }>(`/analytics/time-series${queryString ? `?${queryString}` : ''}`, {}, `time-series-${queryString}`, 300000);
    },

    // Get conversion funnel
    getConversionFunnel: (params?: {
      startDate?: string;
      endDate?: string;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.startDate) searchParams.append('start_date', params.startDate);
      if (params?.endDate) searchParams.append('end_date', params.endDate);
      
      const queryString = searchParams.toString();
      return apiRequest<{
        page_views: number;
        listing_views: number;
        enquiries: number;
        whatsapp_clicks: number;
        call_clicks: number;
        email_clicks: number;
      }>(`/analytics/funnel${queryString ? `?${queryString}` : ''}`, {}, `funnel-${queryString}`, 300000);
    },

    // Get partner-specific analytics
    getPartnerAnalytics: (partnerId: string, params?: {
      startDate?: string;
      endDate?: string;
      listingId?: string;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.startDate) searchParams.append('start_date', params.startDate);
      if (params?.endDate) searchParams.append('end_date', params.endDate);
      if (params?.listingId) searchParams.append('listing_id', params.listingId);
      
      const queryString = searchParams.toString();
      return apiRequest<{
        views: number;
        enquiries: number;
        conversionRate: number;
        topListings: Array<{ listingId: string; displayName: string; views: number; enquiries: number }>;
      }>(`/analytics/partner/${partnerId}${queryString ? `?${queryString}` : ''}`, {}, `partner-analytics-${partnerId}-${queryString}`, 300000);
    },

    // Admin Analytics - New endpoints
    admin: {
      // Get admin analytics overview with period comparison
      getOverview: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          views: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          clicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          enquiries: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          whatsappClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          callClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          emailClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          clickToEnquiryRate: number;
          viewToEnquiryRate: number;
          whatsappShareRate: number;
          currentPeriodStart: string;
          currentPeriodEnd: string;
          previousPeriodStart: string;
          previousPeriodEnd: string;
        }>(`/admin/analytics/overview${queryString ? `?${queryString}` : ''}`, {}, `admin-analytics-overview-${queryString}`, 60000);
      },

      // Get admin analytics time series
      getTimeSeries: (params?: {
        start?: string;
        end?: string;
        metric?: 'views' | 'clicks' | 'enquiries' | 'whatsapp' | 'calls' | 'emails';
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        if (params?.metric) searchParams.append('metric', params.metric);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          dataPoints: Array<{
            date: string;
            views: number;
            enquiries: number;
            searches: number;
            clicks: number;
            whatsapp: number;
            calls: number;
            emails: number;
          }>;
          startDate: string;
          endDate: string;
        }>(`/admin/analytics/timeseries${queryString ? `?${queryString}` : ''}`, {}, `admin-analytics-timeseries-${queryString}`, 60000);
      },

      // Get top workspaces
      getTopWorkspaces: (params?: {
        start?: string;
        end?: string;
        limit?: number;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        if (params?.limit) searchParams.append('limit', params.limit.toString());
        
        const queryString = searchParams.toString();
        return apiRequest<Array<{
          partnerId: string;
          workspaceBrandName?: string;
          views: number;
          enquiries: number;
          conversionRate: number;
        }>>(`/admin/analytics/top-workspaces${queryString ? `?${queryString}` : ''}`, {}, `admin-top-workspaces-${queryString}`, 60000);
      },

      // Get top localities
      getTopLocalities: (params?: {
        start?: string;
        end?: string;
        limit?: number;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        if (params?.limit) searchParams.append('limit', params.limit.toString());
        
        const queryString = searchParams.toString();
        return apiRequest<Array<{
          locality: string;
          city?: string;
          views: number;
          enquiries: number;
          conversionRate: number;
        }>>(`/admin/analytics/top-localities${queryString ? `?${queryString}` : ''}`, {}, `admin-top-localities-${queryString}`, 60000);
      },

      // Get conversion funnel
      getFunnel: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          stages: Array<{
            stage: string;
            count: number;
            conversionRate: number;
            dropOff: number;
          }>;
          totalViews: number;
          totalClicks: number;
          totalEnquiries: number;
          totalWhatsAppCalls: number;
        }>(`/admin/analytics/funnel${queryString ? `?${queryString}` : ''}`, {}, `admin-funnel-${queryString}`, 60000);
      },

      // Get admin insights
      getInsights: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          insights: Array<{
            type: string;
            message: string;
            value?: any;
          }>;
        }>(`/admin/analytics/insights${queryString ? `?${queryString}` : ''}`, {}, `admin-insights-${queryString}`, 60000);
      },
    },

    // Partner Analytics - New endpoints
    partner: {
      // Get partner analytics overview with period comparison
      getOverview: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          views: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          clicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          enquiries: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          whatsappClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          callClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          emailClicks: { current: number; previous: number; change: number; trend: 'up' | 'down' | 'neutral' };
          clickToEnquiryRate: number;
          viewToEnquiryRate: number;
          whatsappShareRate: number;
          currentPeriodStart: string;
          currentPeriodEnd: string;
          previousPeriodStart: string;
          previousPeriodEnd: string;
        }>(`/partner/analytics/overview${queryString ? `?${queryString}` : ''}`);
      },

      // Get partner analytics time series
      getTimeSeries: (params?: {
        start?: string;
        end?: string;
        metric?: 'views' | 'clicks' | 'enquiries' | 'whatsapp' | 'calls' | 'emails';
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        if (params?.metric) searchParams.append('metric', params.metric);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          dataPoints: Array<{
            date: string;
            views: number;
            enquiries: number;
            searches: number;
            clicks: number;
            whatsapp: number;
            calls: number;
            emails: number;
          }>;
          startDate: string;
          endDate: string;
        }>(`/partner/analytics/timeseries${queryString ? `?${queryString}` : ''}`);
      },

      // Get top localities for partner
      getTopLocalities: (params?: {
        start?: string;
        end?: string;
        limit?: number;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        if (params?.limit) searchParams.append('limit', params.limit.toString());
        
        const queryString = searchParams.toString();
        return apiRequest<Array<{
          locality: string;
          city?: string;
          views: number;
          enquiries: number;
          conversionRate: number;
        }>>(`/partner/analytics/top-localities${queryString ? `?${queryString}` : ''}`);
      },

      // Get partner conversion funnel
      getFunnel: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          stages: Array<{
            stage: string;
            count: number;
            conversionRate: number;
            dropOff: number;
          }>;
          totalViews: number;
          totalClicks: number;
          totalEnquiries: number;
          totalWhatsAppCalls: number;
        }>(`/partner/analytics/funnel${queryString ? `?${queryString}` : ''}`);
      },

      // Get partner insights
      getInsights: (params?: {
        start?: string;
        end?: string;
      }) => {
        const searchParams = new URLSearchParams();
        if (params?.start) searchParams.append('start', params.start);
        if (params?.end) searchParams.append('end', params.end);
        
        const queryString = searchParams.toString();
        return apiRequest<{
          insights: Array<{
            type: string;
            message: string;
            value?: any;
          }>;
        }>(`/partner/analytics/insights${queryString ? `?${queryString}` : ''}`);
      },
    },
  },

  // Legacy compatibility - keep existing methods for backward compatibility
  getLocalities: () => api.public.getLocalities(),
  getListings: (params: any) => api.public.getListings(params),
  getListingDetail: (slug: string) => api.public.getListingBySlug(slug),
  createLead: (lead: any) => api.public.createLead(lead),
  createSiteVisit: (visit: any) => api.public.createSiteVisit(visit),
};