import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { energyCheck } from "../energy-check";
import { scaleNutrients } from "../scale";
import { NotConfiguredError } from "./errors";
import { ExternalProvider } from "./external";
import { PLACEHOLDER_FOODS } from "./placeholder-data";
import { PlaceholderProvider } from "./placeholder";
import { FoodProviderRegistry, rankFoods } from "./registry";
import type { FoodItem, FoodProvider } from "./types";

const item = (over: Partial<FoodItem>): FoodItem => ({
  provider: "custom", providerFoodId: "x", name: "Food", brand: null, barcode: null, servingSize: 100, servingUnit: "g",
  nutrients: { kcal: 100, proteinG: 5, carbsG: 10, fatG: 3, fibreG: null, sugarG: null, sodiumMg: null }, portions: [], source: "coach", verified: false, ...over,
});

describe("placeholder data", () => {
  const provider = new PlaceholderProvider();

  it("has about 40+ foods including supplement examples", () => {
    expect(PLACEHOLDER_FOODS.length).toBeGreaterThanOrEqual(40);
    const names = PLACEHOLDER_FOODS.map((f) => f.name.toLowerCase()).join("|");
    expect(names).toContain("whey protein");
    expect(names).toContain("creatine");
  });

  it("every item is source 'placeholder' and unverified, with a unique id", async () => {
    const all = await Promise.all(PLACEHOLDER_FOODS.map((p) => provider.getById(p.id)));
    expect(new Set(PLACEHOLDER_FOODS.map((p) => p.id)).size).toBe(PLACEHOLDER_FOODS.length);
    for (const i of all) {
      expect(i).not.toBeNull();
      expect(i!.source).toBe("placeholder");
      expect(i!.verified).toBe(false);
      expect(i!.provider).toBe("placeholder");
    }
  });

  it("values are internally consistent: macros explain the calories within 15 % (small items are exempt)", () => {
    for (const p of PLACEHOLDER_FOODS.filter((x) => x.kcal >= 50)) {
      const r = energyCheck({ kcal: p.kcal, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG }, { tolerance: 0.15, minKcal: 50 });
      expect(r.status, `${p.name}: ${JSON.stringify(r)}`).toBe("ok");
    }
  });

  it("values are plausible", () => {
    for (const p of PLACEHOLDER_FOODS) {
      expect(p.kcal).toBeGreaterThanOrEqual(0);
      expect(p.kcal).toBeLessThanOrEqual(900);
      expect(p.proteinG + p.carbsG + p.fatG).toBeLessThanOrEqual(p.servingSize * (p.unit === "piece" ? 100 : 1.05));
    }
  });

  it("searches by every word, ignoring case and accents, and scales via the helper", async () => {
    const r = await provider.search("CHICKEN breast");
    expect(r[0].providerFoodId).toBe("chicken-breast");
    expect(await provider.search("zzzz")).toEqual([]);
    expect(await provider.search("   ")).toEqual([]);
    const chicken = r[0];
    expect(scaleNutrients({ servingSize: chicken.servingSize, nutrients: chicken.nutrients }, 200).kcal).toBe(330);
  });

  it("has no barcodes", async () => {
    expect(await provider.getByBarcode()).toBeNull();
    expect(await provider.getById("nope")).toBeNull();
  });
});

describe("ExternalProvider (stub)", () => {
  it("every method throws a typed NotConfiguredError", async () => {
    const p = new ExternalProvider();
    for (const call of [() => p.search(), () => p.getByBarcode(), () => p.getById()]) {
      await expect(call()).rejects.toBeInstanceOf(NotConfiguredError);
      await expect(call()).rejects.toMatchObject({ code: "NOT_CONFIGURED", providerId: "external" });
    }
  });
});

describe("FoodProviderRegistry", () => {
  const fake = (id: FoodProvider["id"], items: FoodItem[], barcode?: FoodItem): FoodProvider => ({
    id,
    search: async () => items,
    getByBarcode: async () => barcode ?? null,
    getById: async (x) => items.find((i) => i.providerFoodId === x) ?? null,
  });

  it("skips unconfigured providers and reports them", async () => {
    const reg = new FoodProviderRegistry([fake("custom", [item({ name: "Oat bar", providerFoodId: "1" })]), new ExternalProvider()]);
    const r = await reg.search("oat");
    expect(r.items.map((i) => i.name)).toEqual(["Oat bar"]);
    expect(r.skipped).toEqual(["external"]);
    expect(await reg.isExternalConfigured()).toBe(false);
  });

  it("does not swallow real failures", async () => {
    const broken: FoodProvider = { id: "custom", search: async () => { throw new Error("db down"); }, getByBarcode: async () => null, getById: async () => null };
    await expect(new FoodProviderRegistry([broken]).search("x")).rejects.toThrow("db down");
  });

  it("ranks exact and prefix matches first, then verified, then coach-made over placeholder", () => {
    const ranked = rankFoods(
      [
        item({ provider: "placeholder", providerFoodId: "p", name: "Oat milk", source: "placeholder" }),
        item({ providerFoodId: "c1", name: "Rolled oats", verified: false, source: "coach" }),
        item({ providerFoodId: "c2", name: "Oats", verified: true, source: "coach" }),
        item({ providerFoodId: "c3", name: "Oats", verified: false, source: "coach" }),
      ],
      "oats",
    );
    expect(ranked.map((i) => i.providerFoodId)).toEqual(["c2", "c3", "c1", "p"]);
  });

  it("de-duplicates the same food from the same provider", () => {
    const a = item({ providerFoodId: "same", name: "Rice" });
    expect(rankFoods([a, { ...a }], "rice")).toHaveLength(1);
  });

  it("finds barcodes via any provider and reports skipped ones", async () => {
    const hit = item({ providerFoodId: "b", barcode: "9300633000001" });
    const reg = new FoodProviderRegistry([new ExternalProvider(), fake("custom", [], hit)]);
    expect(await reg.getByBarcode("9300633000001")).toEqual({ item: hit, skipped: ["external"] });
    expect((await new FoodProviderRegistry([new ExternalProvider()]).getByBarcode("1")).item).toBeNull();
  });

  it("looks foods up by provider and id", async () => {
    const reg = new FoodProviderRegistry([new PlaceholderProvider(), new ExternalProvider()]);
    expect((await reg.getById("placeholder", "banana"))?.name).toContain("Banana");
    expect(await reg.getById("external", "x")).toBeNull();
    expect(await reg.getById("custom", "x")).toBeNull();
  });
});

describe("TBC markers (project requirement)", () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), "utf8");

  it("the registry carries the TBC comment verbatim", () => {
    expect(read("registry.ts")).toContain("// TBC: food database source (AFCD / Open Food Facts / FSANZ Branded Food Database / other, licences to be checked)");
  });

  it("the README has a TBC section about the food database", () => {
    const readme = fs.readFileSync(path.resolve(__dirname, "../../../../README.md"), "utf8");
    expect(readme).toMatch(/^##+ .*Food database.*TBC/im);
  });
});

describe("placeholder foods use a gram/mL basis with named portions", () => {
  it("every food is quoted per 100 g or 100 mL (or a fixed serving of a supplement), never per 'piece'", () => {
    for (const p of PLACEHOLDER_FOODS) expect(p.unit, p.id).not.toBe("piece");
  });

  it("household measures are portions, not part of the food's name", () => {
    for (const p of PLACEHOLDER_FOODS) {
      expect(p.name, p.id).not.toMatch(/\d+\s?(g|mL)\b/);
      expect(p.name, p.id).not.toMatch(/\b\d+ (scoop|bar|slice|biscuits?)\b/i);
    }
  });

  it("offers the portions people actually use, with the right weights", () => {
    const portion = (id: string, label: string) => PLACEHOLDER_FOODS.find((p) => p.id === id)?.portions.find((x) => x.label === label)?.amount;
    expect(portion("whey-protein-scoop", "scoop")).toBe(30);
    expect(portion("banana", "medium banana")).toBe(118);
    expect(portion("protein-bar", "bar")).toBe(60);
    expect(portion("egg-whole", "large egg")).toBe(55);
    expect(portion("milk-full-cream", "cup")).toBe(250);
  });

  it("restating a per-piece food per 100 g keeps one piece's calories", () => {
    const whey = PLACEHOLDER_FOODS.find((p) => p.id === "whey-protein-scoop")!;
    const scoop = whey.portions[0];
    expect(Math.round((whey.kcal * scoop.amount) / whey.servingSize)).toBe(110);
    const banana = PLACEHOLDER_FOODS.find((p) => p.id === "banana")!;
    expect(Math.round((banana.kcal * 118) / 100)).toBe(105);
  });

  it("portion names are unique per food, the first is the default, and every amount is positive", () => {
    for (const p of PLACEHOLDER_FOODS) {
      expect(new Set(p.portions.map((x) => x.label)).size, p.id).toBe(p.portions.length);
      for (const x of p.portions) expect(x.amount, `${p.id} ${x.label}`).toBeGreaterThan(0);
    }
    expect(PLACEHOLDER_FOODS.find((p) => p.id === "banana")!.portions[0].label).toBe("medium banana");
  });
});
