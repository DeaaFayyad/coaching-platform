import { describe, expect, it } from "vitest";
import {
  addDays,
  dateWithRelative,
  daysBetween,
  formatAud,
  formatDMY,
  formatDateTime,
  formatKcal,
  formatKg,
  formatMl,
  isYmd,
  localDate,
  relativeDayLabel,
  weekStart,
  weekdayMon0,
} from "./au";

describe("localDate (Australia/Sydney, daylight saving boundaries)", () => {
  // 2026: DST starts Sun 4 Oct at 2:00 am AEST (=16:00Z on 3 Oct); ends Sun 5 Apr at 3:00 am AEDT (=16:00Z on 4 Apr).
  it("uses AEST (+10) before DST starts", () => {
    expect(localDate("2026-10-03T13:59:00Z", "Australia/Sydney")).toBe("2026-10-03");
    expect(localDate("2026-10-03T14:00:00Z", "Australia/Sydney")).toBe("2026-10-04");
  });

  it("uses AEDT (+11) after DST starts", () => {
    expect(localDate("2026-10-04T12:59:00Z", "Australia/Sydney")).toBe("2026-10-04");
    expect(localDate("2026-10-04T13:00:00Z", "Australia/Sydney")).toBe("2026-10-05");
  });

  it("handles the end of DST", () => {
    expect(localDate("2026-04-04T12:59:00Z", "Australia/Sydney")).toBe("2026-04-04"); // 23:59 AEDT
    expect(localDate("2026-04-04T13:00:00Z", "Australia/Sydney")).toBe("2026-04-05"); // 00:00 AEDT
    expect(localDate("2026-04-05T13:59:00Z", "Australia/Sydney")).toBe("2026-04-05"); // 23:59 AEST
    expect(localDate("2026-04-05T14:00:00Z", "Australia/Sydney")).toBe("2026-04-06"); // 00:00 AEST
  });

  it("gives other Australian timezones their own day", () => {
    // Perth is UTC+8 with no DST.
    expect(localDate("2026-11-01T15:59:00Z", "Australia/Perth")).toBe("2026-11-01");
    expect(localDate("2026-11-01T16:00:00Z", "Australia/Perth")).toBe("2026-11-02");
    // Queensland is UTC+10 all year.
    expect(localDate("2026-12-31T14:00:00Z", "Australia/Brisbane")).toBe("2027-01-01");
  });
});

describe("calendar arithmetic", () => {
  it("adds days across month and leap-year edges", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts whole days regardless of DST", () => {
    expect(daysBetween("2026-10-03", "2026-10-05")).toBe(2);
    expect(daysBetween("2026-11-01", "2026-10-01")).toBe(-31);
  });

  it("treats Monday as the start of the week", () => {
    expect(weekdayMon0("2026-11-02")).toBe(0); // Monday
    expect(weekdayMon0("2026-11-01")).toBe(6); // Sunday
    expect(weekStart("2026-11-01")).toBe("2026-10-26");
    expect(weekStart("2026-11-04")).toBe("2026-11-02");
  });

  it("validates real calendar dates", () => {
    expect(isYmd("2026-02-29")).toBe(false);
    expect(isYmd("2028-02-29")).toBe(true);
    expect(isYmd("04/10/2026")).toBe(false);
  });
});

describe("formatting", () => {
  it("formats dates DD/MM/YYYY", () => {
    expect(formatDMY("2026-10-04")).toBe("04/10/2026");
    expect(formatDMY(null)).toBe("–");
  });

  it("formats date-times in the requested timezone", () => {
    expect(formatDateTime("2026-10-04T13:05:00Z", "Australia/Sydney")).toBe("05/10/2026 12:05 am");
    expect(formatDateTime("2026-07-01T23:30:00Z", "Australia/Perth")).toBe("02/07/2026 7:30 am");
  });

  it("formats metric units", () => {
    expect(formatKg(82.46)).toBe("82.5 kg");
    expect(formatKg(null)).toBe("–");
    expect(formatMl(2500)).toBe("2,500 mL");
    expect(formatKcal(2150)).toBe("2,150 kcal");
  });

  it("formats AUD from cents", () => {
    expect(formatAud(12900)).toBe("$129.00");
  });

  it("labels relative days", () => {
    expect(relativeDayLabel("2026-11-01", "2026-11-01")).toBe("Today");
    expect(relativeDayLabel("2026-10-31", "2026-11-01")).toBe("Yesterday");
    expect(relativeDayLabel("2026-10-29", "2026-11-01")).toBe("3 days ago");
    expect(relativeDayLabel("2026-08-01", "2026-11-01")).toBe("01/08/2026");
  });

  it("never writes a date twice", () => {
    expect(dateWithRelative("2026-10-12", "2026-11-01")).toBe("12/10/2026");
    expect(dateWithRelative("2026-10-25", "2026-11-01")).toBe("25/10/2026 \u00b7 7 days ago");
    expect(dateWithRelative("2026-11-01", "2026-11-01")).toBe("01/11/2026 \u00b7 today");
  });
});
