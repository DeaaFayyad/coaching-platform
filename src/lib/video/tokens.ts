import "server-only";
import { createHmac, createPrivateKey, createSign, timingSafeEqual } from "node:crypto";

/**
 * Short-lived signed playback tokens and webhook signatures (PLAN-v4 section 4). All time values are in seconds.
 */
const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** Mux shows the signing key as base64 of a PEM file; a pasted PEM (with real or literal "\n") works too. */
export function readPrivateKey(value: string): string {
  const text = value.includes("-----BEGIN") ? value : Buffer.from(value, "base64").toString("utf8");
  return text.replace(/\\n/g, "\n");
}

/** What a Mux token is for: video and captions, thumbnail, or the storyboard of thumbnails. */
export type MuxAudience = "v" | "t" | "s";

export function signMuxToken(input: { playbackId: string; audience: MuxAudience; expiresAt: number; keyId: string; privateKey: string; restrictionId?: string }): string {
  const header = b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: input.keyId }));
  const claims = b64(
    JSON.stringify({
      sub: input.playbackId,
      aud: input.audience,
      exp: input.expiresAt,
      kid: input.keyId,
      ...(input.restrictionId ? { playback_restriction_id: input.restrictionId } : {}),
    }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(createPrivateKey(readPrivateKey(input.privateKey)));
  return `${header}.${claims}.${b64(signature)}`;
}

/** The mock provider's token: one purpose, one thing, one expiry. */
export interface MockClaims {
  /** The asset (or upload) it is for. */
  id: string;
  /** view, upload or download. */
  use: "view" | "upload" | "download";
  exp: number;
}

const hmac = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest();

export function signMockToken(claims: MockClaims, secret: string): string {
  const body = b64(JSON.stringify(claims));
  return `${body}.${b64(hmac(secret, body))}`;
}

/** The claims, or null for a token that is missing, altered, expired or for something else. */
export function verifyMockToken(token: string | null | undefined, secret: string, expected: { id: string; use: MockClaims["use"] }, nowSeconds: number): MockClaims | null {
  const [body, signature, extra] = (token ?? "").split(".");
  if (!body || !signature || extra !== undefined) return null;
  const given = Buffer.from(signature, "base64url");
  const wanted = hmac(secret, body);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as MockClaims;
    if (claims.id !== expected.id || claims.use !== expected.use || !(claims.exp > nowSeconds)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** `t=<seconds>,v1=<hex HMAC-SHA256 of "t.body">`: Mux's webhook signature, which the mock reuses. */
export function signWebhook(body: string, secret: string, timestamp: number): string {
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function verifyWebhookSignature(header: string | null, body: string, secret: string, nowSeconds: number, tolerance = WEBHOOK_TOLERANCE_SECONDS): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const timestamp = Number(parts.find(([k]) => k === "t")?.[1]);
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > tolerance) return false;
  const wanted = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest();
  // More than one v1 can be present while a secret is being rotated.
  return parts.some(([k, v]) => {
    if (k !== "v1" || !v) return false;
    const given = Buffer.from(v, "hex");
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  });
}
