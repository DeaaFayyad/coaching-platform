-- Video check-ins (PLAN-v4): the speech-to-text fallback needs to remember its job while it runs. Additive; server only, like
-- the rest of video_assets.
alter table public.video_assets add column stt_job text check (stt_job is null or char_length(stt_job) <= 200);
