import { describe, expect, it } from "vitest";
import { buildVtt, cueAt, cuesToText, formatTime, parseTime, parseVtt, clockTime } from "./vtt";

describe("WebVTT", () => {
  it("reads cues with or without hours, numbers, settings and tags", () => {
    const vtt = "WEBVTT\r\n\r\nNOTE made up\r\n\r\n1\r\n00:00.000 --> 00:02.500 align:start\r\n<v Coach>Nice</v> squats\r\ntoday\r\n\r\n01:00:03,500 --> 01:00:05.000\r\nLast one";
    expect(parseVtt(vtt)).toEqual([
      { start: 0, end: 2.5, text: "Nice squats today" },
      { start: 3603.5, end: 3605, text: "Last one" },
    ]);
  });
  it("skips blocks that aren't cues, and ones that end before they start", () => {
    expect(parseVtt("WEBVTT\n\n00:05.000 --> 00:01.000\nbackwards\n\nxx --> 00:01.000\nbad\n\n00:01.000 --> 00:02.000\n\n")).toEqual([]);
  });
  it("round-trips, and a correction can't change the file's shape", () => {
    const cues = [
      { start: 1.25, end: 3, text: "a --> b" },
      { start: 3, end: 4, text: "two\n\nlines <i>" },
    ];
    expect(parseVtt(buildVtt(cues))).toEqual([
      { start: 1.25, end: 3, text: "a → b" },
      { start: 3, end: 4, text: "two lines i" },
    ]);
    expect(cuesToText(cues)).toBe("a → b\ntwo lines i");
  });
  it("formats and parses times", () => {
    expect(formatTime(3723.0045)).toBe("01:02:03.005");
    expect(parseTime("02:03.5")).toBe(123.5);
    expect(parseTime("2:70")).toBeNull();
  });
  it("finds the cue on screen", () => {
    const cues = [{ start: 0, end: 2, text: "a" }, { start: 3, end: 4, text: "b" }];
    expect([cueAt(cues, 1), cueAt(cues, 2.5), cueAt(cues, 3), cueAt(cues, 9), cueAt([], 1)]).toEqual([0, -1, 1, -1, -1]);
  });
});

describe("a running time", () => {
  it("reads the way people say it", () => {
    expect([clockTime(0), clockTime(7.9), clockTime(723), clockTime(3729), clockTime(-2)]).toEqual(["0:00", "0:07", "12:03", "1:02:09", "0:00"]);
  });
});
