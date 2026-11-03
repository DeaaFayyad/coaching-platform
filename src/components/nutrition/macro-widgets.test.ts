import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalorieRing, MacroBar } from "./macro-widgets";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("going past a target is information, never an error", () => {
  it("calorie ring: says 'above target', keeps its colour, and never turns red", () => {
    const out = html(createElement(CalorieRing, { eaten: 2143, target: 2000 }));
    expect(out).toContain("143");
    expect(out).toContain("kcal above target");
    expect(out).not.toMatch(/destructive|(?:text|bg|stroke|border)-(?:red|rose|pink)/);
    expect(out).not.toContain("kcal over<");
  });

  it("calorie ring: 'left' while under, and just the total with no target", () => {
    expect(html(createElement(CalorieRing, { eaten: 1500, target: 2000 }))).toContain("kcal left");
    expect(html(createElement(CalorieRing, { eaten: 1500, target: null }))).toContain("kcal eaten");
  });

  it("a minimum (protein, fibre) well past its target is drawn like any other bar", () => {
    const out = html(createElement(MacroBar, { label: "Protein", eaten: 186, target: 140, minimum: true }));
    expect(out).not.toMatch(/destructive|(?:text|bg|stroke|border)-(?:red|rose|pink)/);
    expect(out).toContain("target met");
    expect(out).toContain("186 / 140 g");
  });

  it("a limit-style macro past its target is neutral too, and says how far above for a screen reader", () => {
    const out = html(createElement(MacroBar, { label: "Fat", eaten: 90, target: 70 }));
    expect(out).not.toMatch(/destructive|(?:text|bg|stroke|border)-(?:red|rose|pink)/);
    expect(out).toContain("20 g above target");
  });
});
