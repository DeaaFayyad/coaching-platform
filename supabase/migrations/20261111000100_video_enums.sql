-- Video check-ins (PLAN-v4). Additive.
--
-- A new enum value cannot be used in the transaction that adds it, so it has a migration of its own.
alter type public.ai_insight_kind add value if not exists 'video_summary';
