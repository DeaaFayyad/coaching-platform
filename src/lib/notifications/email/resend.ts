import { Resend } from "resend";
import type { EmailMessage, EmailProvider } from "./types";

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  private readonly client: Resend;

  constructor(
    apiKey: string,
    private readonly from: string,
  ) {
    this.client = new Resend(apiKey);
  }

  async send(message: EmailMessage) {
    const { error } = await this.client.emails.send({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    // Resend error messages can echo addresses; report only the error name.
    return error ? { ok: false as const, reason: error.name } : { ok: true as const };
  }
}
