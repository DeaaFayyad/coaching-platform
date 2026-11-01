import "server-only";
import { getServerEnv } from "@/lib/env.server";
import { ConsoleEmailProvider } from "./console";
import { ResendEmailProvider } from "./resend";
import type { EmailProvider } from "./types";

export type { EmailMessage, EmailProvider } from "./types";

export function getEmailProvider(): EmailProvider {
  const env = getServerEnv();
  return env.RESEND_API_KEY ? new ResendEmailProvider(env.RESEND_API_KEY, env.EMAIL_FROM) : new ConsoleEmailProvider();
}
