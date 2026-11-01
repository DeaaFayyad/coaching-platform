import { log } from "@/lib/logger";
import type { EmailProvider } from "./types";

/**
 * Used when no RESEND_API_KEY is configured. It deliberately does NOT print the message: invite
 * emails contain single-use links and addresses are personal data. The UI shows invite links directly.
 */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";

  async send() {
    log.info("email.not_sent", { provider: "console", reason: "no_email_provider_configured" });
    return { ok: false as const, reason: "no_email_provider_configured" };
  }
}
