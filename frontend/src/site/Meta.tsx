/** Titles, descriptions, canonical addresses and structured data for the public pages. */
import { SEO, StructuredData } from "@/components/SEO";
import {
  cleanStructuredData,
  generateBreadcrumbSchema,
  generateOrganizationSchema,
  generateWebSiteSchema,
} from "@/lib/seo-helpers";
import type { SiteListing } from "./data/types";

const SITE = "https://kosmixspaces.in";
const HOME = { name: "Home", url: "/" };

interface Crumb {
  name: string;
  url: string;
}

export function Meta(props: { t: string; d?: string; path: string; noindex?: boolean; keywords?: string[]; trail?: Crumb[] }) {
  return (
    <>
      <SEO
        title={props.t}
        description={props.d}
        canonical={`${SITE}${props.path}`}
        noindex={props.noindex}
        keywords={props.keywords}
      />
      {props.trail && <StructuredData data={generateBreadcrumbSchema([HOME, ...props.trail])} />}
    </>
  );
}

export function HomeMeta() {
  return (
    <>
      <SEO
        title="Verified Coworking Spaces Across India | Kosmix Spaces"
        description="Find verified coworking spaces across India. Zero brokerage, site visits arranged."
        keywords={["coworking space", "office space", "Delhi", "Gurugram", "Noida", "private cabin", "dedicated desk"]}
        canonical={`${SITE}/`}
      />
      <StructuredData data={generateOrganizationSchema()} />
      <StructuredData data={generateWebSiteSchema()} />
      <StructuredData data={generateBreadcrumbSchema([HOME])} />
    </>
  );
}

export function ExploreMeta({ total, locality, city }: { total: number; locality: string; city: string }) {
  const title = locality
    ? `Coworking Spaces in ${locality} | Kosmix Spaces`
    : city
      ? `Coworking Spaces in ${city} | Kosmix Spaces`
      : "Explore Coworking Spaces | Kosmix Spaces";
  const description = !total
    ? "Browse verified coworking spaces across India."
    : locality
      ? `Find verified coworking spaces in ${locality}. ${total} spaces available. Zero brokerage, site visits arranged.`
      : city
        ? `Discover ${total} coworking spaces in ${city}. Verified listings, no customer fees.`
        : `Browse ${total} verified coworking spaces across India. Zero brokerage.`;
  return (
    <>
      <SEO title={title} description={description} canonical={`${SITE}/explore`} />
      <StructuredData data={generateWebSiteSchema()} />
      <StructuredData data={generateBreadcrumbSchema([HOME, { name: "Explore", url: "/explore" }])} />
    </>
  );
}

export function ListingMeta({ l }: { l: SiteListing }) {
  const seo = l.seo ?? {};
  const url = `${SITE}/spaces${l.slug}`;
  const images = l.photos.map((p) => p.url);
  const title = seo.metaTitle || `${l.name} | Coworking Space in ${l.locality} | Kosmix Spaces`;
  const description = seo.metaDescription || l.overview.slice(0, 155) || `${l.name}, ${l.locality}, ${l.city}.`;
  const capacity = Math.max(0, ...l.offerings.map((o) => (o.isFormDefault ? 0 : (o.max ?? 0))));
  const data = cleanStructuredData({
    "@context": "https://schema.org",
    "@type": "CoworkingSpace",
    name: l.name,
    description: l.overview.slice(0, 500) || description,
    address: { "@type": "PostalAddress", addressLocality: l.locality, addressRegion: l.city || undefined, addressCountry: "IN" },
    geo: l.coords ? { "@type": "GeoCoordinates", latitude: l.coords.lat, longitude: l.coords.lng } : undefined,
    image: images.length ? images : undefined,
    telephone: "+919555457457",
    url,
    openingHours: l.open === 0 && l.close === 1440 && !/six days/.test(l.hours) ? ["Mo-Su 00:00-23:59"] : undefined,
    amenityFeature: l.amenities.length
      ? l.amenities.map((name) => ({ "@type": "LocationFeatureSpecification", name }))
      : undefined,
    // No availability is stated: nothing in the record says whether a space is free.
    offers: l.offerings.length
      ? l.offerings.map((o) => ({
          "@type": "Offer",
          name: o.label,
          price: o.start ?? undefined,
          priceCurrency: o.start ? "INR" : undefined,
        }))
      : undefined,
    maximumAttendeeCapacity: capacity || undefined,
  });
  return (
    <>
      <SEO
        title={title}
        description={description}
        keywords={seo.keywords ?? [`coworking ${l.locality}`, l.city, l.name]}
        ogTitle={seo.ogTitle || `${l.name} - ${l.locality}`}
        ogDescription={seo.ogDescription || description}
        ogImage={seo.ogImage || images[0]}
        canonical={seo.canonicalUrl || url}
      />
      <StructuredData data={data} />
      <StructuredData
        data={generateBreadcrumbSchema([
          HOME,
          { name: "Explore", url: "/explore" },
          { name: l.locality, url: `/explore?locality=${encodeURIComponent(l.locality)}` },
          { name: l.name, url: `/spaces${l.slug}` },
        ])}
      />
    </>
  );
}
