import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Page controls for a list whose totals come from the server. */
export function Pager({ page, totalPages, total, noun, onPage }: {
  page: number;
  totalPages: number | undefined;
  total: number | undefined;
  noun: string;
  onPage: (page: number) => void;
}) {
  // A change elsewhere can empty the last page; step back to one that exists.
  useEffect(() => {
    if (totalPages !== undefined && page > Math.max(1, totalPages)) onPage(Math.max(1, totalPages));
  }, [page, totalPages, onPage]);
  if (totalPages === undefined || total === undefined) return null;
  return (
    <nav aria-label={`${noun} pages`} className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-sm text-muted-foreground" role="status">
        Page {page} of {Math.max(1, totalPages)}, {total} {noun} in all
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => onPage(page - 1)} disabled={page <= 1}>Previous</Button>
        <Button variant="outline" onClick={() => onPage(page + 1)} disabled={page >= totalPages}>Next</Button>
      </div>
    </nav>
  );
}
