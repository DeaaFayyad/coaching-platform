/** What happened to an invite after it was created: the email went, there's no email service, it failed, or only a link was made. */
export type InviteDelivery = "sent" | "not_configured" | "failed" | "link_only";

/** Maps an email provider's answer to a delivery state we can store and explain. The reason is a short code, never an address. */
export function deliveryFromProvider(result: { ok: true } | { ok: false; reason: string }): { delivery: InviteDelivery; detail: string | null } {
  if (result.ok) return { delivery: "sent", detail: null };
  if (result.reason === "no_email_provider_configured") return { delivery: "not_configured", detail: null };
  return { delivery: "failed", detail: result.reason.slice(0, 80) };
}

/** A sentence a coach can act on. */
export function deliveryMessage(delivery: InviteDelivery | null, detail: string | null, email?: string): string {
  switch (delivery) {
    case "sent":
      return email ? `Emailed to ${email}. They can also use the link below.` : "Emailed. They can also use the link below.";
    case "link_only":
      return "Link created. No email was sent: share it with your client yourself.";
    case "not_configured":
      return "No email service is set up, so no email was sent. Share the link with your client yourself (see the README to set up email).";
    case "failed":
      return `The email wasn't sent. ${failureHint(detail)} Share the link yourself in the meantime.`;
    default:
      return "";
  }
}

function failureHint(detail: string | null): string {
  switch (detail) {
    case "rate_limit_exceeded":
    case "daily_quota_exceeded":
    case "monthly_quota_exceeded":
      return "The email service is rate limiting this app; wait a little and try again.";
    case "missing_api_key":
    case "invalid_api_key":
    case "restricted_api_key":
      return "The email service refused the API key; check RESEND_API_KEY.";
    case "validation_error":
    case "invalid_from_address":
    case "invalid_parameter":
      return "The email service didn't accept the sender or the address; check EMAIL_FROM and that its domain is verified.";
    case "application_error":
    case "internal_server_error":
      return "The email service had a problem on its side; try again shortly.";
    default:
      return detail ? `The email service said: ${detail}.` : "The email service refused it.";
  }
}
