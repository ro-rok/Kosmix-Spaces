import { useState, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDebounce } from './useDebounce';
import { api } from '@/lib/api';
import { SearchFilters } from '@/types/models';
import { trackSearchPerformed, trackFilterApplied } from '@/lib/analytics';

interface SearchParams {
  query?: string;
  filters: SearchFilters;
  sort: 'recommended' | 'most-enquired' | 'budget-low';
  page: number;
  pageSize?: number;
}

/**
 * Custom hook for search with debouncing and caching
 */
export function useSearchWithCache(params: SearchParams) {
  const [searchQuery, setSearchQuery] = useState(params.query || '');
  const debouncedQuery = useDebounce(searchQuery, 300);

  // Track search events when debounced query changes
  useEffect(() => {
    if (debouncedQuery) {
      const activeFilters = getActiveFilters(params.filters);
      trackSearchPerformed(debouncedQuery, activeFilters, {
        sortBy: params.sort,
        page: params.page
      });
    }
  }, [debouncedQuery, params.sort, params.page]);

  // Convert frontend filters to API parameters
  const { filters } = params;
  const apiParams = {
    query: debouncedQuery.trim() || undefined,
    // All three cities is the "no preference" default, so it is not sent
    city: filters.city.length < 3 ? filters.city : undefined,
    locality: filters.locality,
    budgetBand: filters.budgetBand,
    teamSize: filters.teamSize || undefined,
    meetingRooms: filters.meetingRooms || undefined,
    privateOffice: filters.privateOffice || undefined,
    verifiedOnly: filters.verifiedOnly || undefined,
    amenities: filters.amenities,
    // Map sort options to API format
    sort: (params.sort === 'most-enquired' ? 'most_enquired' :
          params.sort === 'budget-low' ? 'budget_low' :
          'best_match') as 'best_match' | 'most_enquired' | 'budget_low',
    page: params.page,
    pageSize: params.pageSize || 12,
  };

  const {
    data,
    isLoading,
    error,
    refetch
  } = useQuery({
    queryKey: ['search-listings', apiParams],
    queryFn: () => api.public.getListings(apiParams),
    staleTime: 1000 * 60 * 5, // 5 minutes cache
    placeholderData: (previousData) => previousData, // Keep previous results while loading new ones
    retry: (failureCount, error) => {
      // Don't retry on 4xx errors
      if (error && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
        return false;
      }
      return failureCount < 3;
    },
  });

  const updateSearchQuery = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);

  // Track filter application
  const trackFilter = useCallback((filterType: string, filterValue: string) => {
    trackFilterApplied(filterType, filterValue, {
      currentQuery: debouncedQuery,
      totalFilters: getActiveFilters(params.filters).length
    });
  }, [debouncedQuery, params.filters]);

  return {
    data: data || { items: [], total: 0, page: 1, pageSize: 12 },
    isLoading,
    error,
    refetch,
    searchQuery,
    updateSearchQuery,
    debouncedQuery,
    trackFilter
  };
}

/**
 * Helper function to get active filters as string array
 */
function getActiveFilters(filters: SearchFilters): string[] {
  const active: string[] = [];
  
  if (filters.locality.length > 0) {
    active.push(...filters.locality.map(l => `locality:${l}`));
  }
  if (filters.budgetBand.length > 0) {
    active.push(...filters.budgetBand.map(b => `budget:${b}`));
  }
  if (filters.teamSize) {
    active.push(`teamSize:${filters.teamSize}`);
  }
  if (filters.meetingRooms) {
    active.push('meetingRooms:true');
  }
  if (filters.privateOffice) {
    active.push('privateOffice:true');
  }
  if (filters.verifiedOnly) {
    active.push('verifiedOnly:true');
  }
  if (filters.amenities.length > 0) {
    active.push(...filters.amenities.map(a => `amenity:${a}`));
  }
  
  return active;
}