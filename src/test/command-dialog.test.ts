import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * This shadcn version's <CommandDialog> does not provide the cmdk <Command> context, so a
 * <CommandInput> rendered directly inside it throws as soon as the dialog opens (found the hard way in
 * Phase 2: it broke the ⌘K palette and both exercise pickers). Without a browser test harness, this
 * static check is the regression guard.
 */
function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "ui" ? [] : sourceFiles(full);
    return /\.tsx$/.test(e.name) ? [full] : [];
  });
}

describe("CommandDialog usage", () => {
  const root = path.resolve(__dirname, "..");
  const users = sourceFiles(root).filter((f) => fs.readFileSync(f, "utf8").includes("<CommandDialog"));

  it("is used somewhere (otherwise this guard is stale)", () => {
    expect(users.length).toBeGreaterThan(0);
  });

  it.each(users.map((f) => path.relative(root, f)))("%s wraps its content in <Command>", (file) => {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    const dialogs = src.split("<CommandDialog").slice(1);
    for (const chunk of dialogs) {
      const body = chunk.slice(0, chunk.indexOf("</CommandDialog>"));
      expect(body, "CommandDialog children must be wrapped in <Command>").toMatch(/<Command[\s>]/);
    }
  });
});
