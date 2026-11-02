-- Invite delivery (D-113). Additive only.
-- The invite link itself is never stored (only its hash), so once the coach has left the screen it can't be shown again.
-- What CAN be remembered is whether the email went out and why not, so the client page can say so.
alter table public.invites
  add column delivery text check (delivery in ('sent', 'not_configured', 'failed', 'link_only')),
  add column delivery_detail text check (delivery_detail is null or char_length(delivery_detail) <= 80),
  add column delivered_at timestamptz;
