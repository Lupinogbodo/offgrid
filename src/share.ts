import type { Appliance, Settings } from "./sizing";

export interface Saved {
  appliances: Appliance[];
  settings: Settings;
  manualSun: boolean;
  monthly: number[] | null;
  placeLabel: string;
}

const toBase64Url = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const fromBase64Url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
};

export const encodeState = (s: Saved) => toBase64Url(JSON.stringify(s));

export function decodeState(hash: string): Saved | null {
  try {
    const raw = hash.replace(/^#/, "");
    if (!raw) return null;
    const parsed = JSON.parse(fromBase64Url(raw)) as Saved;
    if (!Array.isArray(parsed.appliances) || typeof parsed.settings?.sunHours !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}
