import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signMockToken, signMuxToken, signWebhook, verifyMockToken, verifyWebhookSignature } from "./tokens";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

describe("Mux playback tokens", () => {
  const input = { playbackId: "abc", audience: "v" as const, expiresAt: 2_000_000_000, keyId: "key1" };

  it.each([
    ["a PEM", privateKey],
    ["base64 of a PEM, as Mux shows it", Buffer.from(privateKey).toString("base64")],
    ["a PEM squashed onto one line of an env file", privateKey.replace(/\n/g, "\\n")],
  ])("signs RS256 with %s", (_label, key) => {
    const [header, claims, signature] = signMuxToken({ ...input, privateKey: key }).split(".");
    expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT", kid: "key1" });
    expect(decode(claims)).toEqual({ sub: "abc", aud: "v", exp: 2_000_000_000, kid: "key1" });
    expect(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("carries the domain restriction when there is one", () => {
    expect(decode(signMuxToken({ ...input, privateKey, restrictionId: "r1" }).split(".")[1]).playback_restriction_id).toBe("r1");
  });
});

describe("mock tokens", () => {
  const claims = { id: "as_1", use: "view" as const, exp: 1000 };
  const token = signMockToken(claims, "s3cret");

  it("opens what it was made for until it expires", () => {
    expect(verifyMockToken(token, "s3cret", { id: "as_1", use: "view" }, 999)).toEqual(claims);
    expect(verifyMockToken(token, "s3cret", { id: "as_1", use: "view" }, 1000)).toBeNull();
  });
  it.each([
    ["another video", "as_2", "view", "s3cret", token],
    ["another purpose", "as_1", "download", "s3cret", token],
    ["another secret", "as_1", "view", "other", token],
    ["a changed signature", "as_1", "view", "s3cret", `${token.slice(0, -3)}AAA`],
    ["claims changed after signing", "as_1", "view", "s3cret", `${Buffer.from(JSON.stringify({ ...claims, exp: 9999 })).toString("base64url")}.${token.split(".")[1]}`],
    ["no token", "as_1", "view", "s3cret", ""],
    ["rubbish", "as_1", "view", "s3cret", "a.b.c"],
  ])("refuses %s", (_label, id, use, secret, given) => {
    expect(verifyMockToken(given, secret, { id, use: use as "view" }, 500)).toBeNull();
  });
});

describe("webhook signatures", () => {
  const body = '{"type":"video.asset.ready"}';
  const header = signWebhook(body, "whsec", 1_000);

  it("accepts the right signature within five minutes either way", () => {
    for (const at of [1_000, 1_300, 700]) expect(verifyWebhookSignature(header, body, "whsec", at)).toBe(true);
  });
  it.each([
    ["too old (a replay)", header, body, "whsec", 1_301],
    ["a changed body", header, `${body} `, "whsec", 1_000],
    ["the wrong secret", header, body, "nope", 1_000],
    ["no secret configured", header, body, "", 1_000],
    ["no header", null, body, "whsec", 1_000],
    ["a header with no timestamp", "v1=abcd", body, "whsec", 1_000],
    ["a short signature", "t=1000,v1=abcd", body, "whsec", 1_000],
  ])("refuses %s", (_label, h, b, secret, at) => {
    expect(verifyWebhookSignature(h, b, secret, at)).toBe(false);
  });
});
