-- Email preference (D-114). Additive only.
-- One switch for the daily summary email ("you have 3 new notifications"). In-app notifications are unaffected.
alter table public.profiles add column email_summary boolean not null default true;
