import { useState, useEffect, useRef, type ReactNode } from "react";
import { useParams, Link, Navigate } from "react-router-dom";
import {
  BadgeCheck,
  MapPin,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Phone,
  Calendar,
  Shield,
  Clock,
  Users,
  Loader2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import { getAmenityIcon } from "@/lib/amenity-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { EnquiryForm } from "@/components/EnquiryForm";
import { VisitRequestForm } from "@/components/VisitRequestForm";
import { GoogleMap } from "@/components/GoogleMap";
import { RelatedListings } from "@/components/RelatedListings";
import { useListingDetail } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { buildWhatsAppLink, buildCallLink } from "@/lib/whatsapp";
import { formatPrice } from "@/lib/price";
import { offeringTypeLabels, OfferingType } from "@/types/models";
import { transparencyLines } from "@/config/contact";
import { cn } from "@/lib/utils";
import { trackListingView, trackWhatsAppClick, trackCallClick, trackEnquirySubmit, trackPageView } from "@/lib/analytics";
import { SEO, StructuredData } from "@/components/SEO";
import { generateBreadcrumbSchema, cleanStructuredData, generateOpeningHours } from "@/lib/seo-helpers";
import { LocationPrivacyNotice } from "@/components/LocationPrivacyNotice";

// Navigation tabs for scroll-spy
const navigationTabs = [
  { id: "overview", label: "Description" },
  { id: "offerings", label: "Offerings" },
  { id: "amenities", label: "Features" },
  { id: "location", label: "Location" },
];

// Trust indicators
const trustIndicators = [
  { icon: BadgeCheck, text: "Verified listing" },
  { icon: Clock, text: "Response within 24 hours" },
  { icon: Shield, text: "No customer fees" },
];

// Editorial gallery tile used in the photo grid
function GalleryTile({
  photo,
  index,
  name,
  className = "",
  onClick,
  onError,
  children,
}: {
  photo: { url: string };
  index: number;
  name: string;
  className?: string;
  onClick: () => void;
  onError: (url: string) => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative block h-full min-h-0 w-full overflow-hidden rounded-xl bg-muted md:rounded-2xl",
        className
      )}
      aria-label="Open photo gallery"
    >
      <img
        src={photo.url}
        alt={`${name} - Photo ${index + 1}`}
        onError={() => onError(photo.url)}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
      />
      {children}
    </button>
  );
}

export default function PremiumSpaceDetail() {
  const { "*": slugPath } = useParams<{ "*": string }>();
  // The sitemap and canonical tags use /spaces/listing/…, the site's own links /spaces/….
  // The API knows the slug without "listing/".
  const slug = (slugPath || "").replace(/^listing\//, "");
  const [currentImage, setCurrentImage] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [visitDialogOpen, setVisitDialogOpen] = useState(false);
  const [enquiryDialogOpen, setEnquiryDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [expandedOffering, setExpandedOffering] = useState<OfferingType | null>(null);
  const [isCarouselPaused, setIsCarouselPaused] = useState(false);
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);
  const autoScrollRef = useRef<NodeJS.Timeout | null>(null);
  // Button that opened the enquiry or visit dialog, so focus can return to it
  const dialogOpener = useRef<HTMLElement | null>(null);
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    dialogOpener.current?.focus();
  };
  
  // Refs for scroll-spy
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const observerRef = useRef<IntersectionObserver | null>(null);

  const { data: listing, isLoading, error, refetch } = useListingDetail(slug);

  // Check localStorage for enquiry status
  useEffect(() => {
    if (slug) {
      const enquiryKey = `enquiry_submitted_${slug}`;
      const submitted = localStorage.getItem(enquiryKey) === 'true';
      setEnquirySubmitted(submitted);
    }
  }, [slug]);

  // Track listing view when listing data is loaded
  // Note: page_view is already tracked by App.tsx PageViewTracker
  useEffect(() => {
    if (listing && slug) {
      trackListingView(listing.listingId, slug, {
        verificationStatus: listing.verificationStatus,
        locality: listing.locality,
        city: listing.city
      });
    }
  }, [listing, slug]);

  // Set up scroll-spy intersection observer
  useEffect(() => {
    if (!listing) return;

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveTab(entry.target.id);
          }
        });
      },
      {
        rootMargin: "-20% 0px -70% 0px",
        threshold: 0.1,
      }
    );

    // Observe all sections
    navigationTabs.forEach(({ id }) => {
      const element = sectionRefs.current[id];
      if (element) {
        observerRef.current?.observe(element);
      }
    });

    return () => {
      observerRef.current?.disconnect();
    };
  }, [listing]);

  // Photos that failed to load (deleted at source) are left out of the gallery
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([]);
  const markBroken = (url: string) => setBrokenPhotos((broken) => [...broken, url]);

  // Get all photos for the image carousel (hero photos + offering photos).
  // A cover photo is usually also an offering photo, so keep each URL once.
  const candidatePhotos: { url: string }[] = listing ? [
    ...(listing.heroPhotos || []),
    ...Object.values(listing.offerings || {}).flatMap((offering: any) => offering.photos || [])
  ] : [];
  const allPhotos = candidatePhotos.filter(
    (photo, i) =>
      !brokenPhotos.includes(photo.url) &&
      candidatePhotos.findIndex((other) => other.url === photo.url) === i
  );

  // Auto-scroll functionality for the photo dialog carousel
  useEffect(() => {
    if (!galleryOpen || allPhotos.length <= 1 || isCarouselPaused) return;
    // Visitors who ask for less motion move between photos themselves
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const startAutoScroll = () => {
      autoScrollRef.current = setInterval(() => {
        setCurrentImage(prev => (prev + 1) % allPhotos.length);
      }, 4000); // Change photo every 4 seconds
    };

    const stopAutoScroll = () => {
      if (autoScrollRef.current) {
        clearInterval(autoScrollRef.current);
        autoScrollRef.current = null;
      }
    };

    startAutoScroll();

    return () => stopAutoScroll();
  }, [galleryOpen, allPhotos.length, isCarouselPaused]);

  // Handle loading and error states - AFTER all hooks
  if (isLoading) {
    return (
      <div className="container py-8">
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </div>
    );
  }

  // Only a listing that does not exist sends the visitor away. Any other failure can be
  // retried, and a failed background refetch leaves the loaded page as it is.
  if (!listing) {
    if (error && !(error instanceof ApiError && error.status === 404)) {
      return (
        <div className="container py-16 text-center">
          <h1 className="text-xl font-semibold text-foreground">Unable to load this workspace</h1>
          <p className="mt-2 text-muted-foreground">Please check your connection and try again.</p>
          <div className="mt-4 flex justify-center gap-3">
            <Button onClick={() => refetch()}>Try again</Button>
            <Button variant="outline" asChild>
              <Link to="/explore">Browse all spaces</Link>
            </Button>
          </div>
        </div>
      );
    }
    return <Navigate to="/explore" replace />;
  }

  const whatsappLink = buildWhatsAppLink({
    listingName: listing.displayName,
    locality: listing.locality,
  });

  // Analytics tracking handlers
  const handleWhatsAppClick = () => {
    trackWhatsAppClick(listing.slug, {
      locality: listing.locality,
      verificationStatus: listing.verificationStatus
    });
  };

  const handleCallClick = () => {
    trackCallClick(listing.slug, {
      locality: listing.locality,
      verificationStatus: listing.verificationStatus
    });
  };

  const handleEnquirySubmit = () => {
    trackEnquirySubmit(listing.slug, 'form', {
      locality: listing.locality,
      verificationStatus: listing.verificationStatus
    });
  };

  // Ensure currentImage is within bounds
  const safeCurrentImage = Math.min(currentImage, Math.max(0, allPhotos.length - 1));

  const nextImage = () => {
    setCurrentImage((prev) => (prev + 1) % allPhotos.length);
    // Pause auto-scroll temporarily when user manually navigates
    setIsCarouselPaused(true);
    setTimeout(() => setIsCarouselPaused(false), 10000); // Resume after 10 seconds
  };

  const prevImage = () => {
    setCurrentImage((prev) => (prev - 1 + allPhotos.length) % allPhotos.length);
    // Pause auto-scroll temporarily when user manually navigates
    setIsCarouselPaused(true);
    setTimeout(() => setIsCarouselPaused(false), 10000); // Resume after 10 seconds
  };

  const goToImage = (index: number) => {
    setCurrentImage(index);
    // Pause auto-scroll temporarily when user manually navigates
    setIsCarouselPaused(true);
    setTimeout(() => setIsCarouselPaused(false), 10000); // Resume after 10 seconds
  };

  const scrollToSection = (sectionId: string) => {
    const element = sectionRefs.current[sectionId];
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Get enabled offerings from the listing data
  const enabledOfferings = Object.values(listing.offerings || {}).filter((offering: any) => offering.enabled);

  // The record-level seatCapacityMax is a default (10) on every listing; offerings hold the real figures.
  const recordedCapacity = Math.max(0, ...enabledOfferings.map((offering: any) => Number(offering.capacity?.max) || 0));

  // "Starting from" is the cheapest monthly desk or office, as in the budget filter and sort.
  // Without one, fall back to the first offering.
  const priced = enabledOfferings as Array<{
    type: string;
    startingPrice?: number;
    unit?: "month" | "hr" | "NA";
    budgetBand?: string;
  }>;
  const headlineOffering =
    priced
      .filter(
        (o) =>
          ["private-offices", "dedicated-desks", "hot-desks"].includes(o.type) &&
          o.unit === "month" &&
          o.startingPrice > 0
      )
      .sort((a, b) => a.startingPrice! - b.startingPrice!)[0] ?? priced[0];

  // The API sends "NONE" when there is no parking
  const hasParking = !!listing.parking && String(listing.parking) !== "NONE";

  // Tag pills for the title block
  const tagPills = Array.from(
    new Set([
      ...(listing.dealTags || []),
      ...enabledOfferings.map((offering: any) => offering.title).filter(Boolean),
      ...(listing.nearMetro ? ["Near Metro"] : []),
      ...(hasParking ? ["Parking Available"] : []),
    ])
  ).slice(0, 6);

  // Prepare SEO metadata
  const seoMetadata = listing.seoMetadata || {
    metaTitle: `${listing.displayName} | Coworking Space in ${listing.locality} | Kosmix Spaces`,
    metaDescription: listing.overview.substring(0, 155),
    keywords: [`coworking ${listing.locality}`, listing.city, listing.displayName],
    ogTitle: `${listing.displayName} - ${listing.locality}`,
    ogDescription: listing.overview,
    ogImage: allPhotos[0]?.url,
    canonicalUrl: `https://kosmixspaces.in/spaces${listing.slug}`
  };

  // Generate breadcrumb schema
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: "Home", url: "/" },
    { name: "Explore", url: "/explore" },
    { name: listing.locality, url: `/explore?locality=${encodeURIComponent(listing.locality)}` },
    { name: listing.displayName, url: `/spaces${listing.slug}` }
  ]);

  // Prepare structured data for rich snippets (CoworkingSpace schema)
  const structuredDataRaw = {
    "@context": "https://schema.org",
    "@type": "CoworkingSpace",
    "name": listing.displayName,
    "description": listing.overview.substring(0, 500),
    "address": {
      "@type": "PostalAddress",
      "addressLocality": listing.locality,
      "addressRegion": listing.city || "Delhi",
      "addressCountry": "IN"
    },
    "geo": listing.approximateCoordinates ? {
      "@type": "GeoCoordinates",
      "latitude": listing.approximateCoordinates.lat,
      "longitude": listing.approximateCoordinates.lng
    } : undefined,
    "image": allPhotos.length > 0 ? allPhotos.map(photo => photo.url) : undefined,
    "priceRange": listing.budgetBand || "$$",
    "telephone": "+919555457457",
    "url": `https://kosmixspaces.in/spaces${listing.slug}`,
    "openingHours": generateOpeningHours(listing.accessHours),
    "amenityFeature": listing.amenities && listing.amenities.length > 0 ? listing.amenities.map((amenity: string) => ({
      "@type": "LocationFeatureSpecification",
      "name": amenity
    })) : undefined,
    "offers": enabledOfferings.length > 0 ? enabledOfferings.map((offering: any) => ({
      "@type": "Offer",
      "name": offering.title,
      "description": offering.description,
      "price": offering.startingPrice,
      "priceCurrency": "INR"
      // No availability: nothing in the record says whether a space is free.
    })) : undefined,
    "maximumAttendeeCapacity": recordedCapacity || undefined
  };

  // Clean structured data to remove undefined/null values
  const structuredData = cleanStructuredData(structuredDataRaw);

  return (
    <>
      <SEO
        title={seoMetadata.metaTitle}
        description={seoMetadata.metaDescription}
        keywords={seoMetadata.keywords}
        ogTitle={seoMetadata.ogTitle}
        ogDescription={seoMetadata.ogDescription}
        ogImage={seoMetadata.ogImage}
        twitterTitle={seoMetadata.ogTitle}
        twitterDescription={seoMetadata.ogDescription}
        twitterImage={seoMetadata.ogImage}
        canonical={seoMetadata.canonicalUrl}
      />
      <StructuredData data={structuredData} />
      <StructuredData data={breadcrumbSchema} />
      <div className="pb-24 md:pb-0">
        {/* Breadcrumb */}
      <div className="border-b border-border bg-muted/30">
        <div className="container py-3">
          <div className="flex items-center gap-2 text-sm">
            <Link to="/explore" className="text-muted-foreground hover:text-primary transition-colors">
              Explore
            </Link>
            <span className="text-muted-foreground">/</span>
            <Link 
              to={`/explore?locality=${encodeURIComponent(listing.locality)}`} 
              className="text-muted-foreground hover:text-primary transition-colors"
            >
              {listing.locality}
            </Link>
            <span className="text-muted-foreground">/</span>
            <span className="text-foreground font-medium truncate">{listing.displayName}</span>
          </div>
        </div>
      </div>

      <div className="container py-6 md:py-8">
        {/* Desktop 2-column layout: 68% content, 32% sticky enquiry card */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          {/* Main Content - 68% */}
          <div className="space-y-8">
            {/* Photo Gallery — editorial grid */}
            {allPhotos.length === 0 ? (
              <div className="flex aspect-[16/9] items-center justify-center rounded-2xl bg-muted">
                <p className="text-muted-foreground">No photos available</p>
              </div>
            ) : allPhotos.length === 1 ? (
              <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-muted md:rounded-2xl">
                <GalleryTile
                  onError={markBroken}
                  photo={allPhotos[0]}
                  index={0}
                  name={listing.displayName}
                  onClick={() => setGalleryOpen(true)}
                >
                  {(listing.verificationStatus === "APPROVED_VERIFIED") && (
                    <div className="absolute left-4 top-4">
                      <Badge className="!bg-success !text-success-foreground shadow-lg !hover:bg-success">
                        <BadgeCheck className="h-4 w-4 mr-1" />
                        Verified
                      </Badge>
                    </div>
                  )}
                </GalleryTile>
              </div>
            ) : allPhotos.length === 2 ? (
              <div className="grid h-[300px] grid-cols-2 gap-2.5 overflow-hidden md:h-[420px]">
                <GalleryTile
                  onError={markBroken}
                  photo={allPhotos[0]}
                  index={0}
                  name={listing.displayName}
                  onClick={() => { setCurrentImage(0); setGalleryOpen(true); }}
                >
                  {(listing.verificationStatus === "APPROVED_VERIFIED") && (
                    <div className="absolute left-4 top-4">
                      <Badge className="!bg-success !text-success-foreground shadow-lg !hover:bg-success">
                        <BadgeCheck className="h-4 w-4 mr-1" />
                        Verified
                      </Badge>
                    </div>
                  )}
                </GalleryTile>
                <GalleryTile
                  onError={markBroken}
                  photo={allPhotos[1]}
                  index={1}
                  name={listing.displayName}
                  onClick={() => { setCurrentImage(1); setGalleryOpen(true); }}
                />
              </div>
            ) : allPhotos.length === 3 ? (
              <div className="grid h-[320px] grid-cols-2 gap-2.5 overflow-hidden md:h-[440px]">
                <GalleryTile
                  onError={markBroken}
                  photo={allPhotos[0]}
                  index={0}
                  name={listing.displayName}
                  onClick={() => { setCurrentImage(0); setGalleryOpen(true); }}
                >
                  {(listing.verificationStatus === "APPROVED_VERIFIED") && (
                    <div className="absolute left-4 top-4">
                      <Badge className="!bg-success !text-success-foreground shadow-lg !hover:bg-success">
                        <BadgeCheck className="h-4 w-4 mr-1" />
                        Verified
                      </Badge>
                    </div>
                  )}
                </GalleryTile>
                <div className="grid h-full min-h-0 grid-rows-2 gap-2.5">
                  <GalleryTile
                    onError={markBroken}
                    photo={allPhotos[1]}
                    index={1}
                    name={listing.displayName}
                    onClick={() => { setCurrentImage(1); setGalleryOpen(true); }}
                  />
                  <GalleryTile
                    onError={markBroken}
                    photo={allPhotos[2]}
                    index={2}
                    name={listing.displayName}
                    onClick={() => { setCurrentImage(2); setGalleryOpen(true); }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid h-[320px] grid-cols-2 gap-2.5 overflow-hidden md:h-[440px]">
                {/* Primary — large left tile */}
                <GalleryTile
                  onError={markBroken}
                  photo={allPhotos[0]}
                  index={0}
                  name={listing.displayName}
                  onClick={() => { setCurrentImage(0); setGalleryOpen(true); }}
                >
                  {(listing.verificationStatus === "APPROVED_VERIFIED") && (
                    <div className="absolute left-4 top-4">
                      <Badge className="!bg-success !text-success-foreground shadow-lg !hover:bg-success">
                        <BadgeCheck className="h-4 w-4 mr-1" />
                        Verified
                      </Badge>
                    </div>
                  )}
                </GalleryTile>
                {/* Right column — top full-width, bottom two tiles */}
                <div className="grid h-full min-h-0 grid-cols-2 grid-rows-2 gap-2.5">
                  <GalleryTile
                    onError={markBroken}
                    photo={allPhotos[1]}
                    index={1}
                    name={listing.displayName}
                    className="col-span-2"
                    onClick={() => { setCurrentImage(1); setGalleryOpen(true); }}
                  />
                  <GalleryTile
                    onError={markBroken}
                    photo={allPhotos[2]}
                    index={2}
                    name={listing.displayName}
                    onClick={() => { setCurrentImage(2); setGalleryOpen(true); }}
                  />
                  <GalleryTile
                    onError={markBroken}
                    photo={allPhotos[3]}
                    index={3}
                    name={listing.displayName}
                    onClick={() => { setCurrentImage(3); setGalleryOpen(true); }}
                  >
                    {allPhotos.length > 4 && (
                      <span className="absolute inset-0 flex items-center justify-center bg-background/55 text-sm font-semibold text-foreground backdrop-blur-[2px]">
                        +{allPhotos.length - 4} photos
                      </span>
                    )}
                  </GalleryTile>
                </div>
              </div>
            )}

            {/* Title & Location */}
            <div className="space-y-4">
              <div>
                <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground leading-tight">
                  {listing.displayName}, {listing.locality}
                </h1>
                <p className="mt-2 text-lg text-muted-foreground">
                  {listing.locality}, {listing.city}
                </p>
              </div>

              {/* Tag Pills */}
              {tagPills.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {tagPills.map((pill) => (
                    <span
                      key={pill}
                      className="rounded-full bg-muted/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              )}

              {/* Trust Indicators Row */}
              <div className="flex flex-wrap gap-6">
                {trustIndicators.map((indicator, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <indicator.icon className="h-5 w-5 text-success" />
                    <span className="text-sm font-medium text-foreground">{indicator.text}</span>
                  </div>
                ))}
              </div>

              {/* The card with this button is desktop only, and the phone action bar is full */}
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto lg:hidden"
                onClick={(e) => {
                  dialogOpener.current = e.currentTarget;
                  setVisitDialogOpen(true);
                }}
              >
                <Calendar className="h-5 w-5" />
                Schedule a Visit
              </Button>
            </div>

            {/* Workspace Features — horizontal strip */}
            {listing.amenities.length > 0 && (
              <div className="space-y-3 border-y border-border/60 py-5">
                <h2 className="text-sm font-semibold text-foreground">Workspace Features</h2>
                <div className="flex flex-wrap gap-x-7 gap-y-3">
                  {listing.amenities.slice(0, 6).map((amenity) => {
                    const IconComponent = getAmenityIcon(amenity);
                    return (
                      <div key={amenity} className="flex items-center gap-2">
                        <IconComponent className="h-4 w-4 text-primary" />
                        <span className="text-[13px] font-medium text-foreground/80">{amenity}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Navigation Tabs with Scroll-spy */}
            <div className="sticky top-20 z-40 border-b border-border/70 bg-background/95 backdrop-blur-sm -mx-4 px-4 md:mx-0 md:px-0">
              <div className="flex gap-8 overflow-x-auto scrollbar-hide">
                {navigationTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => scrollToSection(tab.id)}
                    className={cn(
                      "py-4 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors",
                      activeTab === tab.id
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Overview Section */}
            <section
              id="overview"
              ref={(el) => (sectionRefs.current.overview = el)}
              className="space-y-6"
            >
              <h2 className="font-display text-2xl font-semibold text-foreground">About the Workspace</h2>

              <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr] lg:items-start">
                <p className="max-w-prose text-muted-foreground leading-relaxed text-lg">{listing.overview}</p>
                <GoogleMap
                  locality={listing.locality}
                  city={listing.city}
                  approximateCoordinates={listing.approximateCoordinates}
                  className="aspect-[4/3] rounded-xl"
                />
              </div>

              {/* Key Specs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Card className="border-border/50 hover:border-border transition-colors">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                        <Users className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Capacity</p>
                        <p className="font-semibold text-foreground">
                          {listing.seatCapacityMin}-{listing.seatCapacityMax} seats
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-border/50 hover:border-border transition-colors">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                        <Clock className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Access Hours</p>
                        <p className="font-semibold text-foreground">{listing.accessHours}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-border/50 hover:border-border transition-colors">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                        <MapPin className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Location</p>
                        <p className="font-semibold text-foreground">
                          {listing.nearMetro ? "Near Metro" : listing.locality}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>

            {/* Offerings & Pricing Section */}
            <section
              id="offerings"
              ref={(el) => (sectionRefs.current.offerings = el)}
              className="space-y-6"
            >
              <h2 className="font-display text-2xl font-semibold text-foreground">Offerings & Pricing</h2>
              
              <div className="space-y-4">
                {enabledOfferings.length > 0 ? (
                  enabledOfferings.map((offering: any) => (
                    <Card key={offering.type} className="border-border/50 hover:border-border transition-all duration-200">
                      <CardContent className="p-6">
                        <div className="space-y-4">
                          {/* Offering Header */}
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <h3 className="font-display text-xl font-semibold text-foreground mb-2">
                                {offering.title}
                              </h3>
                              <p className="text-muted-foreground mb-3">{offering.description}</p>
                              
                              {/* Pricing */}
                              <div className="text-lg font-semibold text-primary">
                                {formatPrice({
                                startingPrice: offering.startingPrice,
                                unit: offering.unit,
                                budgetBand: offering.budgetBand,
                              })}
                            </div>
                          </div>

                          {/* Expand/Collapse Button */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpandedOffering(
                              expandedOffering === offering.type ? null : offering.type
                            )}
                            className="ml-4"
                            aria-label={`${expandedOffering === offering.type ? "Hide" : "Show"} ${offering.title} details`}
                            aria-expanded={expandedOffering === offering.type}
                          >
                            {expandedOffering === offering.type ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </Button>
                        </div>

                        {/* Expandable Features */}
                        {expandedOffering === offering.type && (
                          <div className="space-y-4 pt-4 border-t border-border/50">
                            {/* Features List */}
                            <div>
                              <h4 className="font-medium text-foreground mb-2">Features Included</h4>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {offering.features.map((feature, index) => (
                                  <div key={index} className="flex items-center gap-2">
                                    <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                                    <span className="text-sm text-muted-foreground">{feature}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Photo Gallery */}
                            {offering.photos.some((photo) => !brokenPhotos.includes(photo.url)) && (
                              <div>
                                <h4 className="font-medium text-foreground mb-2">Gallery</h4>
                                <div className="grid gap-2 sm:grid-cols-3">
                                  {offering.photos.filter((photo) => !brokenPhotos.includes(photo.url)).map((photo, index) => (
                                    <div key={photo.url} className="aspect-[4/3] overflow-hidden rounded-lg">
                                      <img
                                        src={photo.url}
                                        alt={`${offering.title} - Photo ${index + 1}`}
                                        onError={() => markBroken(photo.url)}
                                        className="h-full w-full object-cover hover:scale-105 transition-transform duration-200"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
                ) : (
                  <Card className="border-border/50">
                    <CardContent className="p-6">
                      <div className="text-center">
                        <p className="text-muted-foreground">No offerings are currently available for this listing.</p>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </section>

            {/* Location Section */}
            <section
              id="location"
              ref={(el) => (sectionRefs.current.location = el)}
              className="space-y-6"
            >
              <h2 className="font-display text-2xl font-semibold text-foreground">Location</h2>
              
              <Card className="border-border/50">
                <CardContent className="p-6">
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <MapPin className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium text-foreground">{listing.locality}, {listing.city}</p>
                        {enquirySubmitted && listing.exactAddress ? (
                          <p className="text-sm text-muted-foreground mt-1">
                            {listing.exactAddress}
                          </p>
                        ) : (
                          <p className="text-sm text-muted-foreground mt-1">
                            Exact location will be shared after you submit an enquiry
                          </p>
                        )}
                      </div>
                    </div>
                    
                    {/* Google Maps - Approximate Location */}
                    <GoogleMap
                      locality={listing.locality}
                      city={listing.city}
                      approximateCoordinates={listing.approximateCoordinates}
                    />

                    {/* Location Features */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {listing.nearMetro && (
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="bg-primary/10 text-primary">
                            Near Metro
                          </Badge>
                          {listing.metroNote && (
                            <span className="text-sm text-muted-foreground">{listing.metroNote}</span>
                          )}
                        </div>
                      )}
                      {hasParking && (
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="bg-muted">
                            Parking Available
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </section>

            {/* Amenities Section */}
            <section
              id="amenities"
              ref={(el) => (sectionRefs.current.amenities = el)}
              className="space-y-6"
            >
              <h2 className="font-display text-2xl font-semibold text-foreground">Amenities</h2>
              
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {listing.amenities.map((amenity, index) => {
                  const IconComponent = getAmenityIcon(amenity);
                  return (
                    <div key={index} className="flex items-center gap-3 p-3 rounded-lg border border-border/50">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                        <IconComponent className="h-4 w-4 text-primary" />
                      </div>
                      <span className="text-sm font-medium text-foreground">{amenity}</span>
                    </div>
                  );
                })}
              </div>

              {listing.meetingRoomsAddon && (
                <Card className="border-primary/20 bg-primary/5">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-primary text-primary-foreground">Add-on</Badge>
                      <span className="text-sm font-medium text-foreground">
                        Meeting rooms available as add-on
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}
            </section>

            {/* Privacy Notice */}
            <Card className="border-muted bg-muted/30">
              <CardContent className="p-6">
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <MapPin className="h-5 w-5 text-muted-foreground mt-0.5" />
                    <p className="text-sm text-muted-foreground">{transparencyLines.addressHiding}</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <Shield className="h-5 w-5 text-muted-foreground mt-0.5" />
                    <p className="text-sm text-muted-foreground">{transparencyLines.partnerFee}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Sticky Enquiry Card - Desktop (32%) */}
          <div className="hidden lg:block">
            <div className="sticky top-24 space-y-6">
              <Card className="border-border shadow-md">
                <CardContent className="p-6">
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Starting from</p>
                      <p className="font-display text-2xl font-bold text-primary">
                        {headlineOffering ? formatPrice({
                          startingPrice: headlineOffering.startingPrice,
                          unit: headlineOffering.unit,
                          budgetBand: headlineOffering.budgetBand,
                        }) : "Contact for pricing"}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {transparencyLines.budgetDisclaimer}
                      </p>
                    </div>

                    <Separator />

                    <div className="space-y-3">
                      <Button variant="whatsapp" size="lg" className="w-full" asChild>
                        <a 
                          href={whatsappLink} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          onClick={handleWhatsAppClick}
                        >
                          <MessageCircle className="h-5 w-5" />
                          WhatsApp Us
                        </a>
                      </Button>
                      
                      <Button variant="call" size="lg" className="w-full" asChild>
                        <a href={buildCallLink()} onClick={handleCallClick}>
                          <Phone className="h-5 w-5" />
                          Call Us
                        </a>
                      </Button>

                      <Button 
                        variant="default" 
                        size="lg" 
                        className="w-full"
                        onClick={(e) => {
                          dialogOpener.current = e.currentTarget;
                          setEnquiryDialogOpen(true);
                        }}
                      >
                        Enquire Now
                      </Button>
                      
                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full"
                        onClick={(e) => {
                          dialogOpener.current = e.currentTarget;
                          setVisitDialogOpen(true);
                        }}
                      >
                        <Calendar className="h-5 w-5" />
                        Schedule a Visit
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Availability Status */}
              <Card className="border-border">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Availability</span>
                    <Badge
                      variant={listing.availabilityStatus === "available" ? "default" : "secondary"}
                      className={cn(
                        listing.availabilityStatus === "available" && "!bg-success !text-success-foreground !hover:bg-success",
                        listing.availabilityStatus === "limited" && "!bg-accent !text-accent-foreground !hover:bg-accent",
                        listing.availabilityStatus === "waitlist" && "!bg-muted !text-muted-foreground !hover:bg-muted"
                      )}
                    >
                      {listing.availabilityStatus === "available" && "Available Now"}
                      {listing.availabilityStatus === "limited" && "Limited Availability"}
                      {listing.availabilityStatus === "waitlist" && "Waitlist Only"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      {/* Related Listings */}
      {listing && (
        <div className="container py-8">
          <RelatedListings listingSlug={slug} locality={listing.locality} />
        </div>
      )}

      {/* Mobile Sticky CTA Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background/95 backdrop-blur-md p-3 lg:hidden">
        <div className="flex gap-2">
          <Button variant="whatsapp" size="lg" className="min-w-0 flex-1 px-3" asChild>
            <a 
              href={whatsappLink} 
              target="_blank" 
              rel="noopener noreferrer"
              onClick={handleWhatsAppClick}
            >
              <MessageCircle className="h-5 w-5" />
              WhatsApp
            </a>
          </Button>
          <Button variant="call" size="lg" className="min-w-0 flex-1 px-3" asChild>
            <a href={buildCallLink()} onClick={handleCallClick}>
              <Phone className="h-5 w-5" />
              Call
            </a>
          </Button>
          <Button 
            variant="default" 
            size="lg" 
            className="min-w-0 flex-1 px-3"
            onClick={(e) => {
              dialogOpener.current = e.currentTarget;
              setEnquiryDialogOpen(true);
            }}
          >
            Enquire
          </Button>
        </div>
      </div>

      {/* Enquiry Dialog */}
      <Dialog open={enquiryDialogOpen} onOpenChange={setEnquiryDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" onCloseAutoFocus={restoreFocus}>
          <DialogHeader>
            <DialogTitle className="font-display">Send Enquiry</DialogTitle>
          </DialogHeader>
          <EnquiryForm
            listingSlug={listing.slug}
            listingName={listing.displayName}
            locality={listing.locality}
            source="listing-detail"
            onSubmitted={handleEnquirySubmit}
          />
        </DialogContent>
      </Dialog>

      {/* Visit Dialog */}
      <Dialog open={visitDialogOpen} onOpenChange={setVisitDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" onCloseAutoFocus={restoreFocus}>
          <DialogHeader>
            <DialogTitle className="font-display">Schedule a Visit</DialogTitle>
          </DialogHeader>
          <VisitRequestForm
            listingId={listing.listingId}
            listingName={listing.displayName}
            locality={listing.locality}
          />
        </DialogContent>
      </Dialog>

      {/* Photo Gallery Dialog */}
      <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
        <DialogContent
          className="max-w-4xl max-h-[90vh] overflow-y-auto"
          onKeyDown={(e) => {
            if (allPhotos.length < 2) return;
            if (e.key === "ArrowLeft") prevImage();
            if (e.key === "ArrowRight") nextImage();
          }}
          // No DialogTrigger here, so remember which photo opened the gallery
          onOpenAutoFocus={() => { dialogOpener.current = document.activeElement as HTMLElement; }}
          onCloseAutoFocus={restoreFocus}
        >
          <DialogHeader>
            <DialogTitle className="font-display">Photos</DialogTitle>
          </DialogHeader>
          {allPhotos.length > 0 && (
            <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-muted">
              <img
                src={allPhotos[safeCurrentImage]?.url}
                onError={() => markBroken(allPhotos[safeCurrentImage].url)}
                alt={`${listing.displayName} - Photo ${safeCurrentImage + 1}`}
                className="h-full w-full object-cover"
              />
              {allPhotos.length > 1 && (
                <>
                  <button
                    onClick={prevImage}
                    className="absolute left-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-md transition-colors hover:bg-white"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    onClick={nextImage}
                    className="absolute right-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-md transition-colors hover:bg-white"
                    aria-label="Next photo"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
                    {allPhotos.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setCurrentImage(idx)}
                        className={cn(
                          "h-2.5 w-2.5 rounded-full transition-all",
                          idx === safeCurrentImage ? "bg-primary" : "bg-white/70 hover:bg-white"
                        )}
                        aria-label={`Go to photo ${idx + 1}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </>
  );
}