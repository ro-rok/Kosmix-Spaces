import { Search, MessageCircle, RotateCcw, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocalities } from '@/hooks/useApi';
import { SearchFilters } from '@/types/models';
import { buildWhatsAppLink } from '@/lib/whatsapp';

interface SearchEmptyStateProps {
  filters: SearchFilters;
  searchQuery?: string;
  onClearFilters: () => void;
  onSuggestedSearch?: (locality: string) => void;
  className?: string;
}

export function SearchEmptyState({
  filters,
  searchQuery,
  onClearFilters,
  onSuggestedSearch,
  className
}: SearchEmptyStateProps) {
  const { data: localitiesData } = useLocalities();
  const suggestedLocalities = (localitiesData?.localities || []).filter((l) => l.popular).slice(0, 6);

  // Check if any filters are active (excluding default Delhi NCR)
  const isDefaultDelhiNCR = filters.city.length === 3 && 
    filters.city.includes('Delhi') && 
    filters.city.includes('Noida') && 
    filters.city.includes('Gurugram');
    
  const hasActiveFilters = [
    // Only include city filters if they're different from default Delhi NCR
    ...(isDefaultDelhiNCR ? [] : filters.city),
    ...filters.locality,
    ...filters.budgetBand,
    filters.teamSize,
    ...filters.amenities,
    filters.meetingRooms,
    filters.privateOffice,
    filters.verifiedOnly
  ].some(Boolean);

  // Build WhatsApp link with current search context
  const whatsappLink = buildWhatsAppLink({
    messageType: 'search',
    city: isDefaultDelhiNCR ? undefined : (filters.city.length > 0 ? filters.city : undefined),
    // Filters hold locality IDs; the message is read by people
    locality: filters.locality.length > 0
      ? filters.locality.map((id) =>
          id === 'other-locality'
            ? 'another locality (not currently listed)'
            : localitiesData?.localities.find((l) => l.id === id)?.name ?? id
        )
      : undefined,
    budgetBand: filters.budgetBand.length > 0 ? filters.budgetBand : undefined,
    teamSize: filters.teamSize,
    spaceType: filters.spaceType,
    searchQuery,
  });

  return (
    <div className={className}>
      <div className="py-16 text-center max-w-md mx-auto">
        {/* Icon */}
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-muted/50">
          <Search className="h-10 w-10 text-muted-foreground" />
        </div>

        {/* Title and Description */}
        <h3 className="font-display text-xl font-semibold text-foreground mb-2">
          {searchQuery 
            ? `No results for "${searchQuery}"`
            : hasActiveFilters 
            ? "No spaces match your filters"
            : "No workspaces found"
          }
        </h3>
        
        <p className="text-muted-foreground mb-6">
          {hasActiveFilters 
            ? "Try adjusting your filters or search in different areas"
            : "Try searching in popular localities or tell us what you're looking for"
          }
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          {hasActiveFilters && (
            <Button 
              variant="outline" 
              onClick={onClearFilters}
              className="gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Clear All Filters
            </Button>
          )}
          
          <Button 
            variant="whatsapp" 
            asChild
            className="gap-2"
          >
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4" />
              WhatsApp Your Requirements
            </a>
          </Button>
        </div>

        {/* Suggested Localities */}
        {!hasActiveFilters && onSuggestedSearch && suggestedLocalities.length > 0 && (
          <div className="mt-8">
            <p className="text-sm font-medium text-muted-foreground mb-3">
              Try searching in popular areas:
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {suggestedLocalities.map((locality) => (
                <Button
                  key={locality.id}
                  variant="outline"
                  size="sm"
                  onClick={() => onSuggestedSearch(locality.id)}
                  className="gap-1"
                >
                  <MapPin className="h-3 w-3" />
                  {locality.name}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Help Text */}
        <div className="mt-8 p-4 bg-muted/30 rounded-lg">
          <p className="text-sm text-muted-foreground">
            <strong>Can't find what you're looking for?</strong>
            <br />
            Our team can help you find the perfect workspace. 
            WhatsApp us with your requirements and we'll get back to you within 2 hours.
          </p>
        </div>
      </div>
    </div>
  );
}