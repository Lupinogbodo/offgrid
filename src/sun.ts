export interface Place {
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KEYS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const;

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`,
  );
  if (!res.ok) throw new Error("Place search is unavailable right now.");
  const json = (await res.json()) as {
    results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[];
  };
  return (json.results ?? []).map((r) => ({
    name: r.name,
    region: r.admin1 ?? "",
    country: r.country ?? "",
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export const placeLabel = (p: Place) => [p.name, p.region, p.country].filter(Boolean).join(", ");

/**
 * Monthly average solar irradiation on a horizontal surface (kWh/m²/day), which
 * is numerically equal to "peak sun hours". Source: NASA POWER climatology.
 */
export async function fetchSunHours(lat: number, lon: number): Promise<number[]> {
  const url =
    "https://power.larc.nasa.gov/api/temporal/climatology/point" +
    `?parameters=ALLSKY_SFC_SW_DWN&community=RE&longitude=${lon.toFixed(3)}&latitude=${lat.toFixed(3)}&format=JSON`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not load sunlight data for this location.");
  const json = (await res.json()) as {
    properties?: { parameter?: { ALLSKY_SFC_SW_DWN?: Record<string, number> } };
  };
  const p = json.properties?.parameter?.ALLSKY_SFC_SW_DWN;
  if (!p) throw new Error("No sunlight data was returned for this location.");
  const values = KEYS.map((k) => p[k]);
  if (values.some((v) => typeof v !== "number" || v < 0)) throw new Error("Sunlight data for this location is incomplete.");
  return values;
}

export function currentPosition(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Your browser does not support location."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => reject(new Error("Location permission was denied. Search for your town instead.")),
      { timeout: 10_000 },
    );
  });
}
