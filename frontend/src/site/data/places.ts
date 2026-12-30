/** Cities and neighbourhoods known to the site, filled from the live records. */
export const LOCALITIES: Record<string, string[]> = {};
export const CITIES: string[] = [];

const FIRST = ["Delhi", "Gurugram", "Noida"];

export function setPlaces(entries: Array<{ city: string; name: string }>) {
  const byCity = new Map<string, Set<string>>();
  for (const { city, name } of entries) {
    if (!city) continue;
    if (!byCity.has(city)) byCity.set(city, new Set());
    if (name && name !== city) byCity.get(city)!.add(name);
  }
  const rank = (city: string) => (FIRST.includes(city) ? FIRST.indexOf(city) : FIRST.length);
  const cities = [...byCity.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  Object.keys(LOCALITIES).forEach((city) => delete LOCALITIES[city]);
  cities.forEach((city) => (LOCALITIES[city] = [...byCity.get(city)!].sort((a, b) => a.localeCompare(b))));
  CITIES.splice(0, CITIES.length, ...cities);
}
