/**
 * Churn-risk tuning (DECISIONS.md D-078). Every number the risk score depends on lives here, so a coach-facing
 * "why" can always be traced to a rule, and tuning it is a one-file change. Bump the version when you change it:
 * it is stored with each score so old scores stay explainable.
 */
export const RISK_CONFIG_VERSION = "2026-11.2";

export const RISK_CONFIG = {
  /** Points each signal can add at full strength. They sum to 100. */
  weights: {
    missedCheckIns: 30,
    missedLogs: 20,
    adherenceDrop: 20,
    weightOffTrack: 11,
    messageSilence: 8,
    negativeSentiment: 3,
    quickLogSilence: 5,
    appInactivity: 3,
  },
  /** Score at or above which a client is medium / high / critical. */
  levels: { medium: 25, high: 50, critical: 75 },

  checkIns: {
    /** Look at this many of the most recent check-ins that are no longer open. */
    closedToConsider: 4,
    /** Missing this many of them is full strength. */
    missedForFull: 2,
    lookbackDays: 42,
  },
  logs: {
    /** Days before today that are examined (today is excluded: the day isn't over). */
    windowDays: 7,
    /** Days without food logged that are shrugged off. */
    toleranceDays: 1,
    /** Unlogged days at which the signal is at full strength. */
    fullAtUnlogged: 5,
    /** A client newer than this has not had time to form a habit. */
    minTenureDays: 3,
  },
  adherence: {
    recentDays: 7,
    baselineDays: 21,
    minRecentLogged: 3,
    minBaselineLogged: 5,
    /** Points of adherence the recent week may fall below the baseline before it counts. */
    dropTolerance: 5,
    dropForFull: 25,
    /** Absolute adherence below this also counts, whatever the baseline was. */
    lowFloor: 50,
    lowForFull: 25,
  },
  weight: {
    /** Smoothed change over 14 days in the wrong direction that is shrugged off (scale noise). */
    toleranceKg: 0.3,
    fullAtKg: 1.5,
    maintainToleranceKg: 1.0,
    maintainFullAtKg: 3.0,
    /** A lose/gain client whose weight has not moved for 3 weeks. */
    stalledStrength: 0.5,
  },
  silence: {
    /** A client who has messaged before is quiet after this many days... */
    startsAfterDays: 7,
    /** ...and fully quiet after this many. */
    fullAtDays: 21,
    /** Never messaged at all: only counts once they have been a client this long, and at most this strength. */
    neverMessagedMinTenureDays: 21,
    neverMessagedStrength: 0.5,
  },
  /**
   * Quick logs (D-142). Only the DATES of logs shared with the coach are looked at, never how a day went: marking an off day
   * changes nothing here, and a client who logs privately is simply not counted (so this only fires for someone who was sharing
   * and stopped).
   */
  quickLogs: {
    lookbackDays: 60,
    /** Shared log days needed in the lookback before silence means anything (a habit that stopped, not one never formed). */
    minDays: 4,
    startsAfterDays: 5,
    fullAtDays: 14,
  },
  /** Using the app at all (opening it, looking at progress, logging). Only the dates of the client's own events. */
  appUse: {
    lookbackDays: 60,
    minActiveDays: 5,
    startsAfterDays: 7,
    fullAtDays: 21,
  },
  sentiment: {
    windowDays: 14,
    /** Sentiment (-1..1) at or below which the signal is at full strength. */
    fullAtScore: -0.5,
    /** Not enough words to judge. */
    minWords: 8,
    /** Need at least this many negative words before it counts. */
    minNegativeWords: 2,
  },
} as const;

export type RiskLevel = "low" | "medium" | "high" | "critical";
export type SignalId = keyof typeof RISK_CONFIG.weights;
