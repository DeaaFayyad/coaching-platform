import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * AI drafts; a human sends (D-095). This walks every module reachable from lib/ai (not just the direct imports, which
 * a lint rule would catch but an intermediate helper would hide) and fails if any can message, notify, flag, run the
 * job or release a digest, and checks that the only tables AI code writes to are its own.
 */
const ROOT = path.resolve(__dirname, "../../..");
const SRC = path.join(ROOT, "src");
const AI_DIR = path.join(SRC, "lib/ai");

const FORBIDDEN_PREFIXES = ["lib/actions/", "lib/notifications/", "lib/safety/raise", "lib/jobs/", "lib/digests/"];
const ADMIN = "lib/supabase/admin";
const WRITABLE_TABLES = new Set(["ai_insights", "ai_usage"]);

function aiFiles(dir = AI_DIR): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return aiFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}

const IMPORT = /(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null; // a package
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const rel = (file: string) => path.relative(SRC, file).replace(/\.tsx?$/, "");

/** Every file reachable from the AI module, with the chain that reached it. */
function reachable(): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const queue: { file: string; chain: string[] }[] = aiFiles().map((f) => ({ file: f, chain: [rel(f)] }));
  while (queue.length) {
    const { file, chain } = queue.shift() as { file: string; chain: string[] };
    if (seen.has(file)) continue;
    seen.set(file, chain);
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3];
      const target = resolve(spec, file);
      // usage.ts may hold the service-role client; nothing reached THROUGH that edge is walked, it appends to one table.
      if (target && rel(target) === ADMIN && rel(file) === "lib/ai/usage") continue;
      if (target) queue.push({ file: target, chain: [...chain, rel(target)] });
    }
  }
  return seen;
}

describe("lib/ai import boundary", () => {
  const graph = reachable();

  it("reaches a believable number of modules (so the walk itself isn't silently empty)", () => {
    expect(aiFiles().length).toBeGreaterThan(15);
    expect(graph.size).toBeGreaterThan(aiFiles().length);
  });

  it("cannot reach code that messages, notifies, flags, runs jobs or releases digests", () => {
    const bad = [...graph].filter(([file]) => FORBIDDEN_PREFIXES.some((p) => rel(file).startsWith(p))).map(([, chain]) => chain.join(" -> "));
    expect(bad).toEqual([]);
  });

  it("cannot reach the service-role client except through usage.ts", () => {
    const bad = [...graph].filter(([file]) => rel(file) === ADMIN).map(([, chain]) => chain.join(" -> "));
    expect(bad).toEqual([]);
    const importers = aiFiles().filter((f) => /supabase\/admin/.test(fs.readFileSync(f, "utf8"))).map(rel);
    expect(importers).toEqual(["lib/ai/usage"]);
  });

  it("writes only to its own tables", () => {
    const WRITE = /\.from\(\s*["']([a-z_]+)["']\s*\)\s*\.(insert|update|upsert|delete)\(/g;
    const offenders: string[] = [];
    for (const file of aiFiles()) {
      for (const m of fs.readFileSync(file, "utf8").matchAll(WRITE)) if (!WRITABLE_TABLES.has(m[1])) offenders.push(`${rel(file)} writes ${m[1]} via ${m[2]}`);
    }
    expect(offenders).toEqual([]);
  });

  it("never calls rpc to run something that writes to people", () => {
    const rpcs = aiFiles().flatMap((f) => [...fs.readFileSync(f, "utf8").matchAll(/\.rpc\(\s*["']([a-z_]+)["']/g)].map((m) => m[1]));
    expect(rpcs.filter((r) => r !== "ai_usage_summary")).toEqual([]);
  });

  it("the guard works: a file that did import a forbidden module would be caught", () => {
    const sample = 'import { sendMessage } from "@/lib/actions/messages";';
    const spec = [...sample.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3])[0];
    expect(FORBIDDEN_PREFIXES.some((p) => spec.replace("@/", "").startsWith(p))).toBe(true);
  });
});
