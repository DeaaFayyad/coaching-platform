-- Why the AI flagged something, and the words it was based on (fixes round 1, item 10). Additive.
--  * attention_flags.ai_reason: one plain sentence from the AI brief saying why a category was flagged.
--  * attention_flags.ai_excerpt: the client's own words it pointed to. The app only stores it after checking it appears word for word
--    in what the client wrote, so it can never be something the model made up.
-- Both stay empty for keyword flags (their match and context are read from the source) and for older AI flags until the brief is run again.
alter table public.attention_flags
  add column ai_reason text check (ai_reason is null or char_length(ai_reason) <= 300),
  add column ai_excerpt text check (ai_excerpt is null or char_length(ai_excerpt) <= 400);
