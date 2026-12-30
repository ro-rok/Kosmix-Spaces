/** Listing photographs: stable keys, delivery sizes, captions and the ones that failed to load. */
import { useSyncExternalStore } from "react";
import curation from "./curation.json";
import { FLAGS } from "./flags";
import type { PhotoMeta } from "./types";

const CURATED = curation as unknown as Record<string, PhotoMeta>;

export const fileKey = (url: string) => url.split("?")[0].split("/").pop()!.replace(/\.[a-z0-9]+$/i, "") || url;

/** Caption and subject per photo, filled as listings arrive. Read by the pages as `PICS[key]`. */
export const PICS: Record<string, PhotoMeta> = {};
const URLS: Record<string, string> = {};

const KIND_OF: Record<string, string> = {
  "private-offices": "cabin",
  "dedicated-desks": "desks",
  "hot-desks": "desks",
  "meeting-rooms": "meeting",
  "event-spaces": "event",
};
const LABEL_OF: Record<string, string> = {
  "private-offices": "Private cabin",
  "dedicated-desks": "Dedicated desks",
  "hot-desks": "Hot desks",
  "meeting-rooms": "Meeting room",
  "event-spaces": "Event space",
};

export function register(f: string, url: string, type: string) {
  URLS[f] = url;
  PICS[f] = CURATED[f] ?? {
    kind: KIND_OF[type] ?? "property",
    cap: LABEL_OF[type] ? `${LABEL_OF[type]} photograph` : "Photograph of the property",
    x: 0.5,
    y: 0.5,
  };
}

/** The live photo key for one of the design's hand-picked photographs, if a listing still has it. */
const BY_CODE: Record<string, string> = Object.fromEntries(Object.entries(CURATED).map(([key, meta]) => [meta.code, key]));
export const keyForCode = (code: string) => BY_CODE[code];

const PLAIN_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;

/** A smaller copy from Cloudinary. Any other address is returned as it is. */
export function resized(url: string, width: number) {
  return FLAGS.responsiveImages ? url.replace(PLAIN_UPLOAD, `$1f_auto,q_auto,c_limit,w_${width}/$2`) : url;
}

export const src = (f: string, small?: boolean) => resized(URLS[f] ?? "", small ? 640 : 1600);

export function srcSet(f: string, widths = [640, 1080, 1600, 2400]) {
  const url = URLS[f];
  if (!url || resized(url, widths[0]) === url) return undefined;
  return widths.map((width) => `${resized(url, width)} ${width}w`).join(", ");
}

/* ---------- photographs that did not load ---------- */
const broken = new Set<string>();
let version = 0;
const listeners = new Set<() => void>();

export function markBroken(f: string) {
  if (broken.has(f)) return;
  broken.add(f);
  version += 1;
  listeners.forEach((listener) => listener());
}
export const isBroken = (f: string) => broken.has(f);
/** Re-render when a photograph turns out to be broken, so another can take its place. */
export const useBroken = () =>
  useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => version,
  );
