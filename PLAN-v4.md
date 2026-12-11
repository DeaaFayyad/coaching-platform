# PLAN v4: video check-ins

A coach records a review while looking at a client's check-in and data, the client watches it inside the app with
captions, a transcript, chapters and a summary, and replies by video or voice. Everything is private, attached to the
check-in and measurable. Live calls come last, behind a flag.

**Status:** Phase 0 (audit, plan, provider decision) done 11-12-2026. Decisions from D-221 in `DECISIONS.md`.

## 1. What the audit found

- **The microphone is blocked today.** `next.config.ts` sends `Permissions-Policy: camera=(self), microphone=()`.
  The recorder needs `microphone=(self)` and `display-capture=(self)`.
- **The CSP blocks any video host.** `media-src` and `connect-src` allow only this site, `blob:` and Supabase. Mux
  hosts are added only when Mux is the provider.
- **The Inbox cannot be recorded from.** Inbox, Messages, Today and the Clients list show every client's name. So
  "Record review" opens a page that shows one client only (section 8).
- **Notifications are in-app only.** `createNotification` sends no email; video notifications add their own through
  the existing email provider.
- **There is no "Task" record.** An AI action item can become a **request** (exists) or a **habit** (exists).
- **The existing media pipeline** (session media, requests) is built for 60-second, 100 MB files in Supabase
  Storage. Long recordings need a chunked, resumable upload and transcoding, so video gets its own path and borrows
  the patterns (IndexedDB, backoff, XHR progress).
- **No AI runs without a signed-in coach**, and `ai_usage` limits are per coach. AI drafts are therefore started from
  the coach's screen, not from the webhook.

## 2. Reused and new

| Reused as it is | Extended | New |
|---|---|---|
| Auth, `requireCoach` / `requireClient`, RLS helpers, guard-trigger pattern | `ai_insights` kind and `ai_usage` feature gain video values | `VideoProvider` (Mux, mock) |
| `AiRunner.structured` (limits, cache, Zod, guards, cost log, `ai_excluded`) | `wrapUntrusted` takes a larger cap for transcripts | `SpeechToText` (mock, AssemblyAI), fallback only |
| Notification service and `notify.*` builders | Three notification types, email for them | Recorder, review studio, player |
| `analytics_events`, Engagement tiles | Seven event names, three tiles | `video_*` tables |
| `UploadError`, backoff, IndexedDB pattern | CSP and Permissions-Policy | Webhook route, mock upload and playback routes |
| Daily job (`runDailyJob`) | Steps: retention notice, retention delete, retry deletions | `docs/video-testing.md`, `docs/video-privacy.md` |
| Account deletion and export | Video assets, metadata, transcripts, links | |
| Week story, hub, check-in answers (review panel) | Request submissions can point at a video | |

## 3. Provider decision

**Mux**, basic quality, 1080p ceiling, signed playback only. The mock runs everything with no keys. Prices read on
vendors' pages 11-12-2026 (USD, estimates only; full note in D-221):

- Mux: encoding free (basic), storage $0.003 per minute per month at 1080p (less after 30 and 90 days unwatched),
  delivery $0.001 per minute with the first 100,000 minutes a month free, auto captions included.
- A coach with 30 clients recording one 8-minute review each a week is about 1,000 new minutes a month: a few dollars
  at first, about $15 to $40 a month once 12 months of video are stored.
- Cloudflare Stream (the fallback) is $5 per 1,000 minutes stored and $1 per 1,000 delivered: dearer for storage.
- Speech-to-text fallback: AssemblyAI, $0.15 to $0.21 per audio hour.
- Live calls: Daily, $0.004 per participant-minute after 10,000 free a month, recording about $0.0135 per minute.

## 4. How it works

**Provider** (`src/lib/video/provider.ts`): `createUpload`, `getAsset`, `createSignedPlayback`, `clipAsset`,
`createDownload`, `deleteAsset`, `handleWebhook`. `VIDEO_PROVIDER` = `mux` or `mock`. Unset: Mux if its keys are
there, otherwise the mock in development and "video isn't set up" in production. Mux is called with `fetch` and
`node:crypto`; no SDK.

**States:** `draft` → `uploading` → `processing` → `ready` → `published`, plus `failed` and `deleted`. Only the
server moves a video through `uploading`, `processing`, `ready` and `failed`. Publishing is always the sender's
choice; "publish when ready" records that choice if processing is still running.

**Upload:** the server checks role, relationship, limits and the rate limit, then returns an upload address. The
browser sends the file straight to the provider in chunks (`Content-Range`), retrying with backoff. The recording is
saved to IndexedDB as it is made and removed only when the server confirms the upload.

**Webhooks** (`/api/video/webhook`): the signature is verified on the raw body (5-minute tolerance). The payload only
says *which* asset changed; its state is then read from the provider. The same read runs if a webhook never arrives,
so Mux works on a laptop with no public address.

**Playback:** no public links. Each request is checked against RLS, then the server mints a signed token (1 hour)
for video, thumbnail and storyboard. Asset and upload ids live in a table no browser can read. Captions come from our
own stored copy, so a coach's corrections show.

## 5. Migrations (additive only)

1. `video_enums`: new `ai_insight_kind` value (an enum value cannot be used in the transaction that adds it).
2. `video_core`:
   - `video_messages`: coach, client, `checkin_id`, `request_id`, `parent_id` (what a reply answers), kind
     (`coach_review`, `client_reply`, `live_call`), media (`video`, `audio`), title, note, status,
     `publish_when_ready`, trim points, duration, size, MIME type, `published_at`, `retention_until`.
   - `video_assets` (server only): provider, upload, asset, playback and caption-track ids.
   - `video_transcripts`, `video_chapters`, `video_summaries`, `video_views`, `video_comments`, `video_cost_log`.
   - Server only: `video_upload_grants` (rate limit), `video_deletions` (provider deletes still to do; filled by a
     trigger whenever an asset row goes, so nothing is orphaned).
3. `video_app`: `coach_settings.video_consent_at`; wider checks for `ai_usage.feature` and
   `analytics_events.name`; `video_assets.stt_job` (Phase 4). `request_submissions.video_id` was planned and not needed (D-239).
4. `video_live` (Phase 6): `live_calls`, with the client's recording consent.

## 6. Who can see what

| | Coach (own clients) | Client (themselves) |
|---|---|---|
| Coach's review | all states | **published only** |
| Client's reply | **published only** | all states; may delete |
| Transcript, comments | with the video | with the video |
| Chapters | all | coach's own, and AI ones once approved |
| Summary and action items | all | once approved |
| Watch progress | reads viewers of own videos | writes own |
| Asset ids, upload grants, deletion queue | no | no |

Users change only title, note, trim and publish choice (a trigger enforces it). Deleting goes through the server, so
the provider copy goes too. Every row of this table gets an RLS test.

## 7. Screens

- `/coach/clients/[id]/review` (new, optional `?checkin=`): the review studio. Check-in answers, week story,
  progress snapshot, AI brief, and the recorder. "Record review" (Inbox), "Record video" (client page) and "Record
  video reply" (Messages) all open it.
- `/coach/videos/[id]`: preview, trim, title, note, publish or save draft, transcript corrections, AI draft, views.
- `/client/reviews` and `/client/reviews/[id]`: list, player, note, comments, reply.
- Client Today: "Your coach recorded a review" with one Watch button. Check-in history: "Watch review".
- Coach Inbox: replies with their transcript. Engagement: watched within 48 hours, average completion, reply rate.
- Settings: usage this month, consent and privacy note.

## 8. Data guard

- Recording starts only from the studio, which shows one client.
- While recording: a banner names the client; the notification bell, its pop-ups and the command menu are off.
- Moving to any page that is not that client's **pauses first**, on the click itself, before the page draws. Deny by
  default: unknown pages count as "not this client".
- Because the pause comes first, nothing from the other page is in the recording; the choice offered is resume,
  start again or stop.
- Sharing a whole screen or a window shows a warning (the app cannot see what else is on it).
- A short checklist before the first recording, dismissible.

## 9. Limits, retention, deletion, privacy

`VIDEO_LIMITS` in `src/lib/config.ts`: 20 minutes per coach video (warning at 18), 2 minutes per client reply,
2 GB, 600 recorded minutes per coach per month, 20 upload addresses an hour and 60 a day, 1-hour playback tokens,
retention 12 months with 30 days' notice and a "keep another 12 months" button.

Deleting a video removes the provider copy, transcript, chapters, summary and comments, and keeps a blank marker so
minutes still count. Deleting a client removes their provider copies too. The export includes video details,
transcripts and expiring download links. Logs carry ids and codes only. Players show no download button, but anything
that can be watched can be captured; the app does not claim otherwise (no DRM).

## 10. Phases

Each ends with `npm run check`, a commit and a 5-line summary.

1. Tables, RLS and tests, provider layer, webhooks, signed playback, `.env.example`.
2. Recorder: camera only, then screen plus bubble; upload resilience; data guard; consent.
3. Player: controls, captions, transcript, chapters, comments, resume.
4. Studio data moments, client replies, notifications, analytics, limits, retention, deletion, export.
5. AI title, summary, chapters and action items, with injection tests.
6. Live calls behind `NEXT_PUBLIC_FEATURE_LIVE_CALLS`, only after 1 to 5 are verified.

Browser tests (fake camera and mic, mock provider, 390px and 1440px, dark and light, axe) follow each screen.
Cut order if needed: live calls, client video replies, AI chapters, transcript search. Never cut: RLS and its tests,
signed private playback, the data guard, deletion and retention, captions.

## 11. Where this differs from the brief

- `provider` and `provider_asset_id` are in `video_assets`, not `video_messages`: a browser can read any column of a
  row it can see.
- Extra columns: `parent_id`, `media`, `note`, `publish_when_ready`, trim points.
- "Discard that part" is not needed after an auto-pause (section 8).
- AI drafts start when the coach opens the video, not inside the webhook.
- AI summaries, action items and chapters show to the client only after "Approve"; publishing alone does not.
- Mux playback addresses carry a playback id (useless without a signed token); asset ids are never sent.

## 12. Open questions (building with the default)

| Question | Default |
|---|---|
| Is storing client video in the United States (Mux) acceptable? | Build it; put it in "Before you launch" for your advice |
| Action items: requests, habits, or a new Task record? | Request or habit |
| May a client reply without a review to reply to? | Only to a review or a form-video request |
| Monthly minutes per coach | 600 |

## 13. Backlog (not built)

Public share links, external embeds, Loom-style calls to action, filler-word removal, background blur, 4K, mobile
screen recording (browsers cannot), editing beyond trim and restart, team libraries.

Not built yet:

* **Live calls (phase 6).** Gated on phases 1 to 5 being verified; that needs the video migrations on a Supabase
  project and a run with real Mux keys.
* Telling clients (not only the coach) a month before a video is removed; they see the date on the video's page.
* Remembering, after a reload, which action items were already sent as requests or habits.
* Drafted notes for client replies, and for talks longer than about 20 minutes beyond what fits.

## 14. Mux keys to create (when you want real video)

You add these to `.env.local` and Vercel yourself; never paste them into chat.

1. Sign up at mux.com and use a **Development** environment first.
2. Settings → Access Tokens → new token with Mux Video read and write: `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`.
3. Settings → Signing Keys → new key: `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY` (the base64 text Mux shows).
4. Settings → Webhooks → `https://<your domain>/api/video/webhook`: `MUX_WEBHOOK_SECRET`. Needs the deployed site;
   a laptop works without it.
5. Optional, restricts playback to your domain: `MUX_PLAYBACK_RESTRICTION_ID` (steps in `docs/video-privacy.md`).
