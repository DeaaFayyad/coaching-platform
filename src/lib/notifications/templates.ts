import type { EmailMessage } from "./email/types";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function layout(appName: string, bodyHtml: string): string {
  return `<!doctype html><html lang="en-AU"><body style="margin:0;background:#f5f5f5;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#171717">
<div style="max-width:480px;margin:0 auto;padding:24px">
<div style="background:#ffffff;border-radius:12px;padding:24px;line-height:1.5">${bodyHtml}</div>
<p style="font-size:12px;color:#737373;margin:16px 4px">Sent by ${escapeHtml(appName)}. If you weren't expecting this, you can ignore it.</p>
</div></body></html>`;
}

export function inviteEmail(opts: {
  to: string;
  appName: string;
  coachName: string;
  clientFirstName: string;
  link: string;
}): EmailMessage {
  const { appName, coachName, clientFirstName, link } = opts;
  const subject = `${coachName} has invited you to ${appName}`;
  const text = `Hi ${clientFirstName},\n\n${coachName} has invited you to train with them on ${appName}.\n\nSet up your account (the link works once and expires in 14 days):\n${link}\n\nIf you weren't expecting this, you can ignore this email.`;
  const html = layout(
    appName,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(clientFirstName)},</p>
<p style="margin:0 0 16px">${escapeHtml(coachName)} has invited you to train with them on ${escapeHtml(appName)}.</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Set up my account</a></p>
<p style="margin:0;font-size:13px;color:#525252">This link works once and expires in 14 days.</p>`,
  );
  return { to: opts.to, subject, html, text };
}
