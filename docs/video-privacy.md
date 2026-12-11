# Video check-ins: where the data goes

Facts for your privacy notice and your adviser. Vendor details were read from their own pages on 11/12/2026 (DECISIONS
D-221); check them again before you rely on them. This is not legal advice.

## What is collected

Review videos (the coach's camera, voice and screen), client replies (camera or voice), their captions and transcripts,
chapters, drafted summaries, comments, and who watched how much. All of it can contain health information. A screen
recording can show anything on the screen, which is why recording pauses if the coach leaves that client's pages. Another
app or window on a shared screen is outside the app's control, and the app warns before sharing a whole screen.

## Who processes it

| Who | What they get | Where | When |
|---|---|---|---|
| Mux | The video or audio itself, and the captions it makes | United States (AWS and Cloudflare as sub-processors; AWS Bedrock and ElevenLabs listed for AI services) | Whenever real video is on |
| AssemblyAI | A temporary link to the file, to turn speech into text | EU endpoint | Only if Mux gave no captions (voice notes, or after 10 minutes), and only with a key set |
| Anthropic | The transcript of a coach's review, with the client's first name | Outside Australia | Only with AI on, and not for clients excluded from AI |
| Supabase | Transcripts, chapters, summaries, comments, viewing records | Your project's region | Always |

Before a transcript goes to Anthropic, a surname said straight after the client's first name is removed. A surname said
on its own, or other names and details spoken aloud, are not caught.

The AssemblyAI job is deleted as soon as the words are saved. No page read from Mux offers storage in Australia or
mentions health records.

## Who can watch

The coach who owns the client, and that client. Row-level security decides, and no link is made until it has. A client
sees a review only once it is published; a coach sees a client's reply only once it is sent.

* Playback links are signed and last **1 hour**, and a new one is minted each time. Provider ids never reach the browser.
* An upload address works for 6 hours and only for that one file.
* Download links exist only in a client's own data export and last about **a day**.
* There are no public links or embeds, and players show no download button. Anything that can be watched can still be
  captured by the person watching: there is no DRM.

Until it has uploaded, a recording is also kept **on the device that made it** (the browser's own storage), so a dropped
connection loses nothing. It is removed once the upload is complete, or by "Discard".

## Keeping and deleting

* Kept **12 months** from publishing. The coach is told 30 days ahead and can keep it another year. The daily job removes it.
* Deleting a video removes the provider's copy, transcript, chapters, summary, comments and the stored AI answer.
* Deleting a client or an account removes their videos and queues the provider copies; the daily job retries failures.
* A blank record stays so that minutes used still count. It holds no words.
* Copies may persist in provider and database backups until they rotate.

## Data export

A client's download includes video details, transcripts, chapters, comments, approved summaries and `video-links.txt`.

## Logs

Application logs carry ids and error codes only: no names, titles, transcripts or links.

## Optional: only allow playback on your domain

With the Mux token from `.env.local` loaded in your shell, create a playback restriction (replace the domain):

```bash
curl https://api.mux.com/video/v1/playback-restrictions -u "$MUX_TOKEN_ID:$MUX_TOKEN_SECRET" -H "Content-Type: application/json" -d '{"referrer":{"allowed_domains":["yourdomain.com.au"],"allow_no_referrer":false},"user_agent":{"allow_no_user_agent":false,"allow_high_risk_user_agent":false}}'
```

Put the returned `data.id` in `MUX_PLAYBACK_RESTRICTION_ID`. Mux's guide and API reference disagree on some of this
request's fields, and Safari and AirPlay may send no referrer, so test playback on a real iPhone after switching it on.
