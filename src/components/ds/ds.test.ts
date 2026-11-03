import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartFrame } from "./chart-frame";
import { BottomSheet } from "./bottom-sheet";
import { BrandScope } from "./brand-scope";
import { Confetti } from "./confetti";
import { ILLUSTRATION_NAMES, Illustration } from "./illustrations";
import { ListGroup, ListRow } from "./list-row";
import { hueFor, initialsFor, PersonAvatar } from "./person-avatar";
import { ProgressRing } from "./progress-ring";
import { SegmentedControl } from "./segmented-control";
import { SkeletonCard, SkeletonList, SkeletonStat, SkeletonText } from "./skeletons";
import { StatTile } from "./stat-tile";
import { StickyActionBar } from "./sticky-action-bar";
import { EmptyState } from "@/components/shared/empty-state";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const RED = /destructive|(?:text|bg|stroke|border)-(?:red|rose|pink)/;

describe("StatTile", () => {
  it("shows the number, label and change in words as well as an arrow", () => {
    const out = html(h(StatTile, { label: "Weight", value: "76.9", unit: "kg", delta: { text: "-0.6 kg this fortnight", direction: "down" } }));
    expect(out).toContain("Weight");
    expect(out).toContain("76.9");
    expect(out).toContain("Down: ");
    expect(out).toContain("-0.6 kg this fortnight");
  });
  it("is never red for a falling number, and green only when it is good news", () => {
    expect(html(h(StatTile, { label: "x", value: 1, delta: { text: "down", direction: "down", good: false } }))).not.toMatch(RED);
    expect(html(h(StatTile, { label: "x", value: 1, delta: { text: "up", direction: "up", good: true } }))).toContain("text-success");
  });
  it("is a plain group, not a definition list, and a link when given an href", () => {
    const out = html(h(StatTile, { label: "x", value: 1, href: "/coach/inbox" }));
    expect(out).not.toMatch(/<dl|<dt|<dd/);
    expect(out).toContain('href="/coach/inbox"');
  });
});

describe("ProgressRing", () => {
  it("describes itself to a screen reader and fills in proportion", () => {
    const out = html(h(ProgressRing, { value: 50, max: 200, size: 100, stroke: 10, label: "50 of 200" }));
    expect(out).toContain('aria-label="50 of 200"');
    const r = (100 - 10) / 2;
    const c = 2 * Math.PI * r;
    expect(out).toContain(`stroke-dashoffset="${c * 0.75}"`);
  });
  it("stops at full when past the target, and is empty with no target", () => {
    expect(html(h(ProgressRing, { value: 300, max: 200, size: 100, stroke: 10, label: "x" }))).toContain('stroke-dashoffset="0"');
    const none = html(h(ProgressRing, { value: 300, max: null, size: 100, stroke: 10, label: "x" }));
    expect(none).toContain(`stroke-dashoffset="${2 * Math.PI * 45}"`);
  });
  it("never uses a red colour", () => {
    expect(html(h(ProgressRing, { value: 999, max: 1, label: "x" }))).not.toMatch(RED);
  });
});

describe("SegmentedControl", () => {
  const options = [{ value: "a", label: "1 week" }, { value: "b", label: "2 weeks" }, { value: "c", label: "4 weeks" }];
  it("is a radio group with one stop for Tab", () => {
    const out = html(h(SegmentedControl, { options, value: "b", onChange: () => {}, label: "Range" }));
    expect(out).toContain('role="radiogroup"');
    expect(out).toContain('aria-label="Range"');
    expect((out.match(/role="radio"/g) ?? []).length).toBe(3);
    expect((out.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((out.match(/aria-checked="true"/g) ?? []).length).toBe(1);
  });
  it("makes every segment at least 44px tall", () => {
    expect(html(h(SegmentedControl, { options, value: "a", onChange: () => {}, label: "Range" }))).toContain("min-h-11");
  });
});

describe("ListRow", () => {
  it("is a link with an href, a button with an onClick, and plain content otherwise", () => {
    expect(html(h(ListRow, { title: "Mia", href: "/coach/clients/1" }))).toContain("<a ");
    expect(html(h(ListRow, { title: "Mia", onClick: () => {} }))).toContain("<button");
    const plain = html(h(ListRow, { title: "Mia" }));
    expect(plain).not.toMatch(/<a |<button/);
    expect(plain).toContain("min-h-14");
  });
  it("hides the chevron from screen readers and shows title, subtitle and trailing", () => {
    const out = html(h(ListRow, { title: "Mia Thompson", subtitle: "Day 99", trailing: "On track", href: "/x" }));
    expect(out).toContain("Mia Thompson");
    expect(out).toContain("Day 99");
    expect(out).toContain("On track");
    expect(out).toMatch(/<svg[^>]*aria-hidden/);
  });
  it("ListGroup wraps each row in a list item", () => {
    const out = html(h(ListGroup, { label: "Clients", children: [h(ListRow, { title: "a" }), h(ListRow, { title: "b" })] }));
    expect((out.match(/<li/g) ?? []).length).toBe(2);
    expect(out).toContain('aria-label="Clients"');
  });
});

describe("skeletons", () => {
  it("announce Loading once and have the shape of what is coming", () => {
    for (const el of [h(SkeletonText, { lines: 3 }), h(SkeletonStat), h(SkeletonCard), h(SkeletonList, { rows: 5 })]) {
      const out = html(el);
      expect(out).toContain('role="status"');
      expect(out).toContain("Loading");
      expect(out).toContain("skeleton-shimmer");
    }
    expect((html(h(SkeletonList, { rows: 5 })).match(/rounded-full/g) ?? []).length).toBe(5);
    expect((html(h(SkeletonText, { lines: 4 })).match(/skeleton-shimmer/g) ?? []).length).toBe(4);
  });
});

describe("PersonAvatar", () => {
  it("gives the same person the same colour and initials every time", () => {
    expect(hueFor("Mia Thompson")).toBe(hueFor("  mia thompson "));
    expect(hueFor("Mia Thompson")).not.toBe(hueFor("Liam O'Connor"));
    expect(initialsFor("Mia Thompson")).toBe("MT");
    expect(initialsFor("Cher")).toBe("C");
    expect(initialsFor("Mary Jane Watson")).toBe("MW");
    expect(initialsFor("  ")).toBe("?");
  });
  it("shows initials with the full name for screen readers", () => {
    const out = html(h(PersonAvatar, { name: "Olivia Brown" }));
    expect(out).toContain("OB");
    expect(out).toContain("Olivia Brown");
  });
});

describe("EmptyState and illustrations", () => {
  it("draws every illustration, hidden from screen readers", () => {
    for (const name of ILLUSTRATION_NAMES) expect(html(h(Illustration, { name }))).toContain("aria-hidden");
    expect(ILLUSTRATION_NAMES.length).toBeGreaterThanOrEqual(8);
  });
  it("says what is missing, with an illustration or an icon", () => {
    const out = html(h(EmptyState, { illustration: "workout", title: "No workouts yet", description: "Start one when you're ready." }));
    expect(out).toContain("No workouts yet");
    expect(out).toContain("<svg");
  });
});

describe("ChartFrame", () => {
  it("carries the summary for screen readers, the legend and the value", () => {
    const out = html(h(ChartFrame, { title: "Weight", summary: "Down 0.6 kg over two weeks.", value: "76.9", unit: "kg", legend: [{ label: "7-day average", swatch: "bg-primary" }], children: h("div", null, "chart") }));
    expect(out).toContain("Down 0.6 kg over two weeks.");
    expect(out).toContain("<figcaption");
    expect(out).toContain("7-day average");
    expect(out).toContain("76.9");
  });
  it("shows a skeleton while loading and a friendly empty state when there is nothing to draw", () => {
    expect(html(h(ChartFrame, { title: "Weight", summary: "s", loading: true }))).toContain("Loading");
    const empty = html(h(ChartFrame, { title: "Weight", summary: "s", empty: { title: "No weigh-ins yet", description: "Add one to see a trend." } }));
    expect(empty).toContain("No weigh-ins yet");
    expect(empty).not.toContain("chart</div>");
  });
});

describe("BottomSheet, StickyActionBar, Confetti, BrandScope", () => {
  it("a closed sheet draws only its trigger (nothing is in the way)", () => {
    const out = html(h(BottomSheet, { title: "Plate calculator", trigger: h("button", null, "Open"), open: false, children: "content" }));
    expect(out).toContain("Open");
    expect(out).not.toContain("content");
  });
  it("the action bar respects the home indicator, and sits above the tab bar when asked", () => {
    expect(html(h(StickyActionBar, { children: h("button", null, "Finish") }))).toContain("env(safe-area-inset-bottom)");
    expect(html(h(StickyActionBar, { aboveNav: true, children: h("button", null, "Finish") }))).toContain("--bottom-nav-h");
  });
  it("confetti draws nothing on the server", () => {
    expect(html(h(Confetti))).toBe("");
  });
  it("the brand scope carries only readable colour roles", () => {
    const out = html(h(BrandScope, { colour: "#2563eb", children: "x" }));
    expect(out).toContain('class="brand-scope"');
    expect(out).toContain("--brand:#2563eb");
    expect(html(h(BrandScope, { colour: "red;}</style><script>x", children: "x" }))).not.toContain("<script>");
  });
});
