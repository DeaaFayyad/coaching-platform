import { isNotConfigured } from "./errors";
import { tokens } from "./placeholder";
import type { FoodItem, FoodProvider, FoodProviderId, SearchOptions } from "./types";

// TBC: food database source (AFCD / Open Food Facts / FSANZ Branded Food Database / other, licences to be checked)
//
// Until that decision is made the registry serves only our own custom foods and a small placeholder seed.
// When a real source is chosen, implement it behind ExternalProvider (same FoodProvider interface) and no
// other code changes: diary entries reference foods by (provider, id) and store a nutrient snapshot.

export interface SearchResult {
  items: FoodItem[];
  /** Providers that were skipped because they aren't configured yet. */
  skipped: FoodProviderId[];
}

export interface BarcodeResult {
  item: FoodItem | null;
  skipped: FoodProviderId[];
}

/** Lower is better. Exact name, then name prefix, then a word starts with it, then anything that contains it. */
export function matchScore(item: FoodItem, query: string): number {
  const q = tokens(query).join(" ");
  const name = tokens(item.name).join(" ");
  if (!q) return 4;
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(" ").some((w) => w.startsWith(q.split(" ")[0]))) return 2;
  return 3;
}

const TRUST: Record<string, number> = { coach: 0, custom: 0, client: 1, placeholder: 2 };

/** Best matches first; at equal relevance, verified and coach-made foods beat unverified and placeholder ones. */
export function rankFoods(items: FoodItem[], query: string): FoodItem[] {
  const seen = new Set<string>();
  const unique = items.filter((i) => {
    const key = `${i.provider}:${i.providerFoodId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.sort(
    (a, b) =>
      matchScore(a, query) - matchScore(b, query) ||
      Number(b.verified) - Number(a.verified) ||
      (TRUST[a.source] ?? 3) - (TRUST[b.source] ?? 3) ||
      a.name.length - b.name.length ||
      a.name.localeCompare(b.name),
  );
}

export class FoodProviderRegistry {
  constructor(private readonly providers: FoodProvider[]) {}

  /** Fan out to every provider; a provider that isn't configured is skipped, any other failure is rethrown. */
  async search(query: string, options: SearchOptions = {}): Promise<SearchResult> {
    const skipped: FoodProviderId[] = [];
    const settled = await Promise.all(
      this.providers.map(async (p) => {
        try {
          return await p.search(query, options);
        } catch (e) {
          if (isNotConfigured(e)) {
            skipped.push(p.id);
            return [];
          }
          throw e;
        }
      }),
    );
    return { items: rankFoods(settled.flat(), query).slice(0, options.limit ?? 25), skipped };
  }

  async getByBarcode(code: string): Promise<BarcodeResult> {
    const skipped: FoodProviderId[] = [];
    for (const p of this.providers) {
      try {
        const item = await p.getByBarcode(code);
        if (item) return { item, skipped };
      } catch (e) {
        if (isNotConfigured(e)) skipped.push(p.id);
        else throw e;
      }
    }
    return { item: null, skipped };
  }

  async getById(providerId: FoodProviderId, id: string): Promise<FoodItem | null> {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider) return null;
    try {
      return await provider.getById(id);
    } catch (e) {
      if (isNotConfigured(e)) return null;
      throw e;
    }
  }

  /** True once a real (external) provider answers instead of throwing NotConfiguredError. */
  async isExternalConfigured(): Promise<boolean> {
    const external = this.providers.find((p) => p.id === "external");
    if (!external) return false;
    try {
      await external.search("test", { limit: 1 });
      return true;
    } catch (e) {
      if (isNotConfigured(e)) return false;
      throw e;
    }
  }
}
