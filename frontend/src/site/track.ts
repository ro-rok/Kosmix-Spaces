/** Counts the taps that open WhatsApp, the phone or email. Nothing is opened by this code. */
import { trackCallClick, trackEmailClick, trackWhatsAppClick } from "@/lib/analytics";
import type { SiteListing } from "./data/types";

let viewing: SiteListing | null = null;
export const setViewing = (listing: SiteListing | null) => {
  viewing = listing;
};

export function watchContactLinks() {
  const onClick = (event: MouseEvent) => {
    const href = (event.target as Element | null)?.closest?.("a")?.getAttribute("href") ?? "";
    if (href.startsWith("https://wa.me/")) trackWhatsAppClick(viewing?.slug);
    else if (href.startsWith("tel:")) trackCallClick(viewing?.slug);
    else if (href.startsWith("mailto:")) trackEmailClick(viewing?.slug, viewing?.slug);
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}
