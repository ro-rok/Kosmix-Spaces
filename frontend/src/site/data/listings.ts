/** The public listings, read from the API once and shared by every page. */
import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { adaptListing, adaptListings, listingId, safeLocality } from "./adapt";
import { setPlaces } from "./places";
import type { ApiListing, SiteListing } from "./types";

const PAGE_SIZE = 100;

/** Every published listing, page by page. Search and fit are worked out on the whole set. */
export async function fetchAllListings(): Promise<ApiListing[]> {
  const items: ApiListing[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await api.public.getListings({ page, pageSize: PAGE_SIZE, sort: "recommended" });
    items.push(...(response.items as ApiListing[]));
    if (items.length >= response.total || response.items.length === 0) break;
  }
  return items;
}

async function load(): Promise<SiteListing[]> {
  // Localities only add neighbourhoods that have no listing yet, so their failure is not fatal
  const [records, localities] = await Promise.all([
    fetchAllListings(),
    api.public.getLocalities().then((r) => r.localities, () => []),
  ]);
  const list = adaptListings(records);
  setPlaces([
    ...list.map((l) => ({ city: l.city, name: l.locality })),
    ...localities.map((l) => ({ city: l.city, name: safeLocality(l.name, l.city) })),
  ]);
  return list;
}

const EMPTY: SiteListing[] = [];

export function useListings() {
  const query = useQuery({ queryKey: ["site-listings"], queryFn: load, staleTime: 5 * 60_000, retry: 1 });
  const retry = useCallback(() => void query.refetch(), [query.refetch]);
  const state = query.data ? "ready" : query.isError && !query.isFetching ? "error" : "loading";
  return useMemo(() => ({ state: state as "ready" | "error" | "loading", list: query.data ?? EMPTY, retry }), [state, query.data, retry]);
}

/** One listing by its own address, for direct visits, the freshest record and view counting. */
export function useListing(id: string) {
  const query = useQuery({
    queryKey: ["site-listing", id],
    queryFn: async () => adaptListing((await api.public.getListingBySlug(listingId(id))) as ApiListing),
    enabled: Boolean(id),
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 1,
  });
  return {
    listing: query.data,
    missing: query.error instanceof ApiError && query.error.status === 404,
    failed: query.isError,
    loading: query.isPending,
    retry: () => void query.refetch(),
  };
}
