-- Phase D: three more AI outputs, all drafts for the coach to edit (D-134..D-136). Additive: new insight kinds and usage
-- feature names only. Nothing here lets AI read or write anything new: it still runs as the signed-in coach, so a note
-- marked "Just for me" (or still sealed) is invisible to it for the same reason it is invisible to the coach.
alter type public.ai_insight_kind add value if not exists 'week_story';
alter type public.ai_insight_kind add value if not exists 'clarifying_questions';
alter type public.ai_insight_kind add value if not exists 'congrats_draft';

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('checkin_brief', 'risk_reason', 'reply_draft', 'weekly_digest', 'ask', 'week_story', 'clarifying_questions', 'congrats_draft'));
