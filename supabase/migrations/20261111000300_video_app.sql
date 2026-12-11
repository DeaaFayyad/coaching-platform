-- Video check-ins (PLAN-v4): the parts of existing tables that learn about video. Additive.

-- When the coach agreed to the recording note, shown before their first recording.
alter table public.coach_settings add column video_consent_at timestamptz;

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('checkin_brief', 'risk_reason', 'reply_draft', 'weekly_digest', 'ask', 'week_story', 'clarifying_questions', 'congrats_draft', 'recap_caption', 'video_summary'));

alter table public.analytics_events drop constraint analytics_events_name_check;
alter table public.analytics_events add constraint analytics_events_name_check check (name in (
  'hub_viewed', 'then_vs_now_viewed', 'milestone_seen', 'recap_generated', 'recap_released', 'recap_shared',
  'coach_congrats_sent', 'quick_log_completed', 'journal_entry_created', 'help_now_used', 'checkin_submitted', 'app_opened',
  'video_recorded', 'video_published', 'video_viewed', 'video_completed', 'video_reply_sent', 'transcript_ready', 'summary_approved'));
