import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BUILTIN_TEMPLATES } from "@/lib/requests/spec";
import { RequestForm, type RequestFormData } from "./request-sheet";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/actions/requests", () => ({ createRequests: vi.fn(), loadRequestForm: vi.fn(), saveRequestTemplate: vi.fn() }));

const data: RequestFormData = {
  exercises: [],
  recentIds: [],
  favouriteIds: [],
  clients: [],
  templates: [{ id: "mine", name: "My Friday check", type: "custom", title: "How did Friday go?", instructions: "", exerciseLabel: "", exampleUrl: null, dueKind: "no_rush", reminderMode: "today_screen", repeatUntilDone: false, repeatCap: 3 }],
};

/** The text of the option the template dropdown shows. */
const shown = (templateId?: string) => {
  const html = renderToStaticMarkup(createElement(RequestForm, { data, sessionId: null, templateId, onDone: () => {} }));
  const select = html.slice(html.indexOf("<select"), html.indexOf("</select>"));
  return /<option[^>]*selected=""[^>]*>([^<]*)<\/option>/.exec(select)?.[1] ?? null;
};

describe("the request form's template dropdown", () => {
  it("names the ready-made or saved template the form was opened from", () => {
    expect(shown(BUILTIN_TEMPLATES[0].id)).toBe(BUILTIN_TEMPLATES[0].name);
    expect(shown("mine")).toBe("My Friday check");
  });

  it("reads Blank request when it was not opened from one", () => {
    expect(shown()).toBe("Blank request");
  });
});
