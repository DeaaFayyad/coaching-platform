-- An AI-worded caption for a recap, as a draft for the coach to edit (D-138). The numbers on a recap are computed by code and
-- locked by the database; the model may only suggest the wording of the caption. Additive: a new insight kind and usage name.
alter type public.ai_insight_kind add value if not exists 'recap_caption';

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('checkin_brief', 'risk_reason', 'reply_draft', 'weekly_digest', 'ask', 'week_story', 'clarifying_questions', 'congrats_draft', 'recap_caption'));
