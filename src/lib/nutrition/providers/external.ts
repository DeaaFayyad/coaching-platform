import { NotConfiguredError } from "./errors";
import type { FoodItem, FoodProvider } from "./types";

/**
 * Stand-in for the real food database, whose source is still undecided (see registry.ts, TBC).
 * Every method throws NotConfiguredError so nothing can silently pretend to have data.
 */
export class ExternalProvider implements FoodProvider {
  readonly id = "external" as const;

  async search(): Promise<FoodItem[]> {
    throw new NotConfiguredError(this.id);
  }

  async getByBarcode(): Promise<FoodItem | null> {
    throw new NotConfiguredError(this.id);
  }

  async getById(): Promise<FoodItem | null> {
    throw new NotConfiguredError(this.id);
  }
}
