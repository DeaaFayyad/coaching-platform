import { describe, expect, it } from "vitest";
import { scanFile } from "./bundle-scan";

const jwt = (payload: object) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.c2lnbmF0dXJlc2lnbmF0dXJl`;
const scan = (text: string, canaries: string[] = []) => scanFile("chunk.js", text, canaries).map((l) => l.what);

describe("scanFile", () => {
  it("is quiet about ordinary code, including the PUBLIC supabase variables and an anon key", () => {
    expect(scan('const url=process.env.NEXT_PUBLIC_SUPABASE_URL;fetch("/api");')).toEqual([]);
    expect(scan(`createBrowserClient(u,"${jwt({ role: "anon", iss: "supabase" })}")`)).toEqual([]);
  });
  it("finds a planted canary value", () => {
    expect(scan('x="canary-9f3a-service-role"', ["canary-9f3a-service-role"])).toEqual(["a secret value planted for this check"]);
  });
  it.each(["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "CRON_SECRET", "DATABASE_URL", "SEED_PASSWORD"])("finds the server-only name %s", (name) => {
    expect(scan(`var k=process.env.${name};`)).toEqual([`the server-only variable name ${name}`]);
  });
  it("finds the shape of real secrets we didn't plant", () => {
    expect(scan('k="sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"')).toContain("an Anthropic API key");
    expect(scan('k="re_AbCdEfGhIjKlMnOpQrStUvWx"')).toContain("a Resend API key");
    expect(scan('u="postgresql://postgres:hunter2@db.example.co:5432/postgres"')).toContain("a Postgres connection string with a password");
  });
  it("finds a service-role JWT but not an anon one", () => {
    expect(scan(`k="${jwt({ role: "service_role" })}"`)).toContain("a Supabase service-role key");
    expect(scan(`k="${jwt({ role: "anon" })}"`)).not.toContain("a Supabase service-role key");
  });
  it("copes with junk that only looks like a JWT", () => {
    expect(scan("eyJabcdefghijk.eyJnotbase64!!!!!.zzzzzzzzzzzz")).toEqual([]);
  });
  it("reports the file", () => {
    expect(scanFile("static/chunks/a.js", "CRON_SECRET", [])[0].file).toBe("static/chunks/a.js");
  });
});
