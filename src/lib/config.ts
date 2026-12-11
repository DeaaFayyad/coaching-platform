/** App-wide constants that are not secrets and not environment-specific. */

/** Bump when the privacy notice text changes; stored with each client's consent. */
export const PRIVACY_NOTICE_VERSION = "2026-12.2";

export const MIN_PASSWORD_LENGTH = 10;

/**
 * Workout photos and videos (PLAN-v3 Part 4). Change them here, in one place; the database keeps a hard ceiling of 100 MB per
 * file whatever this says, and the storage bucket refuses anything that is not an image or a video.
 */
export const MEDIA_LIMITS = {
  /** A clip longer than this is refused before it is uploaded. */
  maxVideoSeconds: 60,
  maxVideoBytes: 100 * 1024 * 1024,
  /** A photo is shrunk and re-encoded in the browser first; this is the ceiling AFTER that, and for the original before it. */
  maxPhotoBytes: 8 * 1024 * 1024,
  maxPhotoInputBytes: 30 * 1024 * 1024,
  /** Longest side of a stored photo, and of its thumbnail, in pixels. */
  photoMaxPx: 1920,
  thumbMaxPx: 360,
  /** Most pieces of media on one workout. */
  maxPerSession: 30,
  /** How long a signed link to a file works, in seconds. */
  signedUrlSeconds: 600,
} as const;

/** Video check-ins (PLAN-v4). Change them here, in one place. */
export const VIDEO_LIMITS = {
  /** A coach's recording stops itself here, with a warning shortly before. */
  maxCoachSeconds: 20 * 60,
  warnBeforeEndSeconds: 120,
  /** A client's video reply or voice note. */
  maxReplySeconds: 120,
  /** The server allows this much over a limit, for rounding between the recorder's clock and the provider's. */
  graceSeconds: 5,
  maxBytes: 2 * 1024 * 1024 * 1024,
  /** Recorded minutes per coach account per calendar month, clients' replies included. */
  monthlyMinutesPerCoach: 600,
  /** Upload addresses one person may ask for. */
  uploadsPerHour: 20,
  uploadsPerDay: 60,
  /** How long a signed playback link works. */
  playbackTtlSeconds: 3600,
  /** A video is deleted this long after it was made, with notice beforehand. */
  retentionMonths: 12,
  retentionNoticeDays: 30,
  /** After this long unwatched, the coach is offered a nudge (never sent by itself). */
  nudgeAfterHours: 48,
  /** Watching this much of a video counts as finishing it. */
  completedFraction: 0.9,
} as const;

