/**
 * Email goes through this interface so the provider can change (Resend today) and so dev/test runs
 * never need a key. Emails carry NO health data: only "you have something waiting" plus a link.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<{ ok: true } | { ok: false; reason: string }>;
}
