import { plural } from "@/lib/format/plural";
/**
 * What notifications say (DECISIONS.md D-079). In-app notifications and emails are built from the same words, so
 * the rule is simple and tested: names and counts only. Never a message's text, a check-in answer, or why a
 * client was flagged. A coach's phone lock screen or a shared mailbox must not show health information.
 */
export const NOTIFICATION_TYPES = ["check_in_due", "check_in_reminder", "check_in_submitted", "check_in_missed", "new_message", "attention_flag", "digest_ready", "client_left", "quick_log_nudge", "help_now", "recap_ready", "media_comment", "request_new", "request_submitted", "request_reviewed", "session_feedback", "training_time_nudge", "video_review", "video_reply", "video_expiring"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationContent {
  type: NotificationType;
  title: string;
  body: string;
  /** App-relative link; the database only accepts /coach/... or /client/... */
  link: string;
}

const firstName = (full: string) => full.trim().split(/\s+/)[0] || "A client";

export const notify = {
  /** A coach published a video to a client. Their words are in the video, never in the notification. */
  videoReview: (videoId: string): NotificationContent => ({
    type: "video_review",
    title: "Your coach recorded a review",
    body: "",
    link: `/client/reviews/${videoId}`,
  }),

  videoExpiring: (videoId: string): NotificationContent => ({
    type: "video_expiring",
    title: "A video will be removed in 30 days",
    body: "Open it if you'd like to keep it for another year.",
    link: `/coach/videos/${videoId}`,
  }),

  videoReply: (clientName: string, media: "video" | "audio", videoId: string): NotificationContent => ({
    type: "video_reply",
    title: `${firstName(clientName)} replied with a ${media === "audio" ? "voice note" : "video"}`,
    body: "",
    link: `/coach/videos/${videoId}`,
  }),

  checkInDue: (): NotificationContent => ({
    type: "check_in_due",
    title: "Your check-in is ready",
    body: "It takes a few minutes. Your coach will read it.",
    link: "/client/check-in",
  }),

  checkInReminder: (): NotificationContent => ({
    type: "check_in_reminder",
    title: "Your check-in is ready when you are",
    body: "Your coach is looking forward to hearing how your week went.",
    link: "/client/check-in",
  }),

  checkInSubmitted: (clientName: string, checkInId: string): NotificationContent => ({
    type: "check_in_submitted",
    title: `${firstName(clientName)} sent a check-in`,
    body: "",
    link: `/coach/inbox?open=${checkInId}`,
  }),

  checkInMissed: (clientName: string): NotificationContent => ({
    type: "check_in_missed",
    title: `${firstName(clientName)} missed their check-in`,
    body: "",
    link: "/coach",
  }),

  newMessageToCoach: (clientName: string, clientId: string): NotificationContent => ({
    type: "new_message",
    title: `New message from ${firstName(clientName)}`,
    body: "",
    link: `/coach/messages?client=${clientId}`,
  }),

  newMessageToClient: (coachName: string): NotificationContent => ({
    type: "new_message",
    title: `New message from ${firstName(coachName)}`,
    body: "",
    link: "/client/chat",
  }),

  digestReady: (coachName: string): NotificationContent => ({
    type: "digest_ready",
    title: `${firstName(coachName)} sent your week in review`,
    body: "",
    link: "/client",
  }),

  /** Sent when a client deletes their own account. Their name is the last thing about them the coach is told. */
  clientLeft: (clientName: string): NotificationContent => ({
    type: "client_left",
    title: `${firstName(clientName)} deleted their account`,
    body: "Their data has been permanently removed.",
    link: "/coach/clients",
  }),

  /** The evening nudge. In-app only (it is never part of the summary email). Warm, short, and says nothing that could feel like a mark. */
  quickLogNudge: (): NotificationContent => ({
    type: "quick_log_nudge",
    title: "How did today go?",
    body: "Ten seconds, and you choose who reads it.",
    link: "/client/log",
  }),

  /** The client used "I need help now". Says only that; what they wrote is in the message thread, behind sign-in. */
  helpNow: (clientName: string, clientId: string): NotificationContent => ({
    type: "help_now",
    title: `${firstName(clientName)} asked for help now`,
    body: "",
    link: `/coach/messages?client=${clientId}`,
  }),

  /** The coach released a recap. Warm, specific to the milestone day, and about the client's own progress. */
  recapReady: (dayNumber: number, recapId: string): NotificationContent => ({
    type: "recap_ready",
    title: `Your ${dayNumber}-day recap is ready`,
    body: "Take a look at how far you've come. Share it if you like.",
    link: `/client/recaps/${recapId}`,
  }),

  /** A coach asked for something. Names only: never what they asked for. */
  requestNewToClient: (coachName: string, count: number): NotificationContent => ({
    type: "request_new",
    title: count > 1 ? `${firstName(coachName)} has ${plural(count, "request")} for you` : `${firstName(coachName)} has a request for you`,
    body: "Whenever suits. It's waiting on your Today screen.",
    link: "/client/requests",
  }),

  /** A client answered a request: the coach has something to review. */
  requestSubmittedToCoach: (clientName: string, requestId: string): NotificationContent => ({
    type: "request_submitted",
    title: `${firstName(clientName)} sent you something to review`,
    body: "",
    link: `/coach/requests/${requestId}`,
  }),

  /** A coach reviewed an answer. Says only that they did; the comment is read in the app, never in the notification. */
  requestReviewedToClient: (coachName: string, redo: boolean, requestId: string): NotificationContent => ({
    type: "request_reviewed",
    title: redo ? `${firstName(coachName)} left a note on your request` : `${firstName(coachName)} has looked at what you sent`,
    body: redo ? "Open it when you're ready." : "Open it to see what they said.",
    link: `/client/requests/${requestId}`,
  }),

  /** A coach commented on a photo or video from a workout. Kind and specific; never a score. */
  mediaCommentToClient: (coachName: string, sessionId: string): NotificationContent => ({
    type: "media_comment",
    title: `${firstName(coachName)} left a comment on your workout`,
    body: "Open it to see what they said.",
    link: `/client/train/session/${sessionId}`,
  }),

  /** The client replied to a coach's comment on their workout media. */
  mediaReplyToCoach: (clientName: string, clientId: string, sessionId: string): NotificationContent => ({
    type: "media_comment",
    title: `${firstName(clientName)} replied about their workout`,
    body: "",
    link: `/coach/clients/${clientId}/sessions/${sessionId}`,
  }),

  /** A coach reacted to or commented on a finished workout. Names only: never the comment. */
  sessionFeedbackToClient: (coachName: string, sessionId: string): NotificationContent => ({
    type: "session_feedback",
    title: `${firstName(coachName)} left something on your workout`,
    body: "Open it to see.",
    link: `/client/train/session/${sessionId}`,
  }),

  /** The client reacted or replied on their own workout. */
  sessionFeedbackToCoach: (clientName: string, clientId: string, sessionId: string): NotificationContent => ({
    type: "session_feedback",
    title: `${firstName(clientName)} replied on their workout`,
    body: "",
    link: `/coach/clients/${clientId}/sessions/${sessionId}`,
  }),

  /** The opt-in nudge near their usual training time. Warm, one line, no streaks and nothing about what they have not done. */
  trainingTimeNudge: (): NotificationContent => ({
    type: "training_time_nudge",
    title: "Your usual training time is coming up",
    body: "Ready when you are.",
    link: "/client/train",
  }),

  /** Deliberately says nothing about WHY. The coach sees the reason inside the app, behind sign-in. */
  attentionFlag: (clientName: string, clientId: string): NotificationContent => ({
    type: "attention_flag",
    title: `${firstName(clientName)} needs a personal follow-up`,
    body: "Open the app to see why.",
    link: `/coach/clients/${clientId}`,
  }),
};
