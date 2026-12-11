import { readableOn, safeBrand } from "@/lib/brand/contrast";
import type { EmailMessage } from "./email/types";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A coach's look in an email sent to their client: their logo at the top and their colour on the button. Both optional. */
export interface EmailBrand {
  logoUrl?: string | null;
  colour?: string | null;
  /** Read aloud in place of the logo when images are off. */
  name?: string | null;
}

const isHttpUrl = (u: string) => /^https?:\/\//i.test(u);

function layout(appName: string, bodyHtml: string, brand?: EmailBrand): string {
  const logo = brand?.logoUrl && isHttpUrl(brand.logoUrl)
    ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.name ?? "")}" height="40" style="display:block;height:40px;max-width:160px;width:auto;margin:0 0 16px;border:0">`
    : "";
  return `<!doctype html><html lang="en-AU"><body style="margin:0;background:#f5f5f5;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#171717">
<div style="max-width:480px;margin:0 auto;padding:24px">
<div style="background:#ffffff;border-radius:12px;padding:24px;line-height:1.5">${logo}${bodyHtml}</div>
<p style="font-size:12px;color:#737373;margin:16px 4px">Sent by ${escapeHtml(appName)}. If you weren't expecting this, you can ignore it.</p>
</div></body></html>`;
}

/** A call-to-action button in the coach's colour, with text that stays readable on it. */
function button(link: string, label: string, brand?: EmailBrand): string {
  const bg = safeBrand(brand?.colour ?? undefined);
  return `<a href="${escapeHtml(link)}" style="display:inline-block;background:${bg};color:${readableOn(bg)};text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${label}</a>`;
}

export function inviteEmail(opts: {
  to: string;
  appName: string;
  coachName: string;
  clientFirstName: string;
  link: string;
  brand?: EmailBrand;
}): EmailMessage {
  const { appName, coachName, clientFirstName, link } = opts;
  const subject = `${coachName} has invited you to ${appName}`;
  const text = `Hi ${clientFirstName},\n\n${coachName} has invited you to train with them on ${appName}.\n\nSet up your account (the link works once and expires in 14 days):\n${link}\n\nIf you weren't expecting this, you can ignore this email.`;
  const html = layout(
    appName,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(clientFirstName)},</p>
<p style="margin:0 0 16px">${escapeHtml(coachName)} has invited you to train with them on ${escapeHtml(appName)}.</p>
<p style="margin:0 0 20px">${button(link, "Set up my account", opts.brand)}</p>
<p style="margin:0;font-size:13px;color:#525252">This link works once and expires in 14 days.</p>`,
    opts.brand,
  );
  return { to: opts.to, subject, html, text };
}

export interface DigestLine {
  label: string;
  count: number;
}

/**
 * One email per person per day summarising what is waiting. Counts and labels only: it never contains a message,
 * an answer, or why anyone was flagged (DECISIONS.md D-079).
 */
export function digestEmail(opts: { to: string; appName: string; firstName: string; lines: DigestLine[]; link: string; brand?: EmailBrand }): EmailMessage {
  const { appName, firstName, lines, link } = opts;
  const total = lines.reduce((n, l) => n + l.count, 0);
  const subject = total === 1 ? `You have 1 new notification on ${appName}` : `You have ${total} new notifications on ${appName}`;
  const items = lines.map((l) => `${l.count} ${l.label}`);
  const text = `Hi ${firstName},\n\nWaiting for you on ${appName}:\n${items.map((i) => `- ${i}`).join("\n")}\n\nOpen the app:\n${link}\n\nYou'll need to sign in to read them.`;
  const html = layout(
    appName,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(firstName)},</p>
<p style="margin:0 0 8px">Waiting for you on ${escapeHtml(appName)}:</p>
<ul style="margin:0 0 20px;padding-left:20px">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>
<p style="margin:0 0 20px">${button(link, `Open ${escapeHtml(appName)}`, opts.brand)}</p>
<p style="margin:0;font-size:13px;color:#525252">You'll need to sign in to read them.</p>`,
    opts.brand,
  );
  return { to: opts.to, subject, html, text };
}

/** Sent straight away when the safety screen finds something. Says only that a person is needed, never what. */
export function attentionEmail(opts: { to: string; appName: string; coachFirstName: string; clientFirstName: string; link: string }): EmailMessage {
  const { appName, coachFirstName, clientFirstName, link } = opts;
  const subject = `${clientFirstName} needs a personal follow-up`;
  const text = `Hi ${coachFirstName},\n\n${clientFirstName} has sent something that needs your personal attention. Please sign in to ${appName} to see it.\n\n${link}`;
  const html = layout(
    appName,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(coachFirstName)},</p>
<p style="margin:0 0 16px">${escapeHtml(clientFirstName)} has sent something that needs your personal attention. Please sign in to see it.</p>
<p style="margin:0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Open ${escapeHtml(appName)}</a></p>`,
  );
  return { to: opts.to, subject, html, text };
}

/**
 * "There is a video for you": the same words as the in-app notification, and a link that needs a sign-in. The video itself,
 * its title and anything said in it never go by email (D-079).
 */
export function videoEmail(opts: { to: string; appName: string; firstName: string; headline: string; link: string; brand?: EmailBrand }): EmailMessage {
  const { appName, firstName, headline, link } = opts;
  const text = `Hi ${firstName},\n\n${headline}.\n\nWatch it in ${appName}:\n${link}\n\nYou'll need to sign in. Videos are only visible to you and your coach.`;
  const html = layout(
    appName,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(firstName)},</p>
<p style="margin:0 0 20px">${escapeHtml(headline)}.</p>
<p style="margin:0 0 20px">${button(link, "Watch it", opts.brand)}</p>
<p style="margin:0;font-size:13px;color:#525252">You'll need to sign in. Videos are only visible to you and your coach.</p>`,
    opts.brand,
  );
  return { to: opts.to, subject: headline, html, text };
}
