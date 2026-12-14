# Testing video check-ins

## Automated

* `npm run check`: access rules (drafts invisible, no cross-client access), upload, signed webhooks, signed playback,
  deletion, retention, export, transcription fallback, the data guard's rules, watch progress, drafted summaries and
  their prompt-injection cases. All on the mock provider and an in-process database.
* `npx playwright test e2e/coach-video.spec.ts`: record, publish, watch, reply and delete, signed in, with a fake camera
  and microphone. It needs the video tables (`npm run db:migrate`), the demo data and a server on the pretend provider. It
  creates videos in that project; `npm run e2e:cleanup` removes them. Last passed 14/12/2026 (4 tests).
  With Mux keys in `.env.local`, stop any running `npm run dev` first, so the test starts its own:
  `VIDEO_PROVIDER=mock npx playwright test e2e/coach-video.spec.ts`. Against a server on real Mux it skips itself.

## What automation can't cover

The real screen picker, a real camera and microphone, Safari and iOS, real Android hardware, a real Mux stream and
AssemblyAI.

## Manual checklist (about 15 minutes, with real Mux keys)

1. Laptop, Chrome: record "Screen and camera", share this tab, move the camera circle, mark a moment, stop, publish.
2. Share the whole screen: the warning appears before recording.
3. While recording, open Inbox: it asks first and pauses.
4. Turn Wi-Fi off during the upload, then back on and press "Retry upload".
5. iPhone, Safari: sign in as the client, watch the review, turn on captions, drag the timeline, go full screen, close
   the tab, reopen: it carries on from where you were.
6. iPhone: reply by video, then by voice note. Both appear in the coach's Inbox with their words.
7. Android, Chrome: repeat steps 5 and 6.
8. Safari on a Mac: record "Camera only" and play it back on all three devices.
9. Delete a video, and check it is gone from the Mux dashboard.
