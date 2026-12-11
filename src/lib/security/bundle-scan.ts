/**
 * Looks for server secrets in the files sent to browsers (D-103). The check is: build the app with recognisable fake
 * secrets in the server environment, then make sure none of them, and no variable name that only the server should know,
 * appears anywhere in `.next/static`. `server-only` imports are the first line of defence; this catches a slip anyway.
 */
export const SERVER_ONLY_NAMES = ["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "CRON_SECRET", "DATABASE_URL", "SEED_PASSWORD", "MUX_TOKEN_ID", "MUX_TOKEN_SECRET", "MUX_SIGNING_KEY_ID", "MUX_SIGNING_PRIVATE_KEY", "MUX_WEBHOOK_SECRET", "ASSEMBLYAI_API_KEY"];

/** Shapes of real secrets, so a leak of a value we didn't plant is still noticed. */
const SECRET_SHAPES: { name: string; re: RegExp }[] = [
  { name: "an Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "a Resend API key", re: /\bre_[A-Za-z0-9]{20,}\b/ },
  { name: "a private key", re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s*[A-Za-z0-9+/]{40,}/ },
  { name: "a Postgres connection string with a password", re: /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@/ },
];

export interface Leak {
  file: string;
  what: string;
}

/** A Supabase service-role JWT: three base64url parts whose payload says role "service_role". */
function serviceRoleJwt(text: string): boolean {
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g)) {
    try {
      if (JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")).role === "service_role") return true;
    } catch {
      // not a JWT after all
    }
  }
  return false;
}

export function scanFile(file: string, text: string, canaries: string[]): Leak[] {
  const leaks: Leak[] = [];
  for (const c of canaries) if (c && text.includes(c)) leaks.push({ file, what: "a secret value planted for this check" });
  for (const n of SERVER_ONLY_NAMES) if (text.includes(n)) leaks.push({ file, what: `the server-only variable name ${n}` });
  for (const s of SECRET_SHAPES) if (s.re.test(text)) leaks.push({ file, what: s.name });
  if (serviceRoleJwt(text)) leaks.push({ file, what: "a Supabase service-role key" });
  return leaks;
}
