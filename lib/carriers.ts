import "server-only";
import { hubspot } from "./hubspot";
import type { CarrierOption } from "./util";

// Live insurance_company options from HubSpot, cached per server process.
const TTL_MS = 30 * 60 * 1000;
let cache: { at: number; options: CarrierOption[] } | null = null;

export async function getCarriers(): Promise<CarrierOption[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.options;
  const options = await hubspot.getPropertyOptions("deals", "insurance_company");
  options.sort((a, b) => a.label.localeCompare(b.label));
  cache = { at: Date.now(), options };
  return options;
}
