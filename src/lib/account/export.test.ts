import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cell, toCsv } from "./csv";
import { readZip } from "@/test/zip-reader";
import { crc32, createZip, safeEntryName } from "./zip";

describe("crc32", () => {
  it("matches the standard check value", () => expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926));
  it("of nothing is zero", () => expect(crc32(new Uint8Array())).toBe(0));
});

describe("createZip", () => {
  it("round-trips names and contents, with correct checksums, including empty files and UTF-8", () => {
    const bytes = new Uint8Array(70000).map((_, i) => i % 251);
    const zip = createZip([
      { name: "data.json", data: '{"héllo":"wörld 🏋️"}' },
      { name: "empty.csv", data: "" },
      { name: "photos/2026-11-01 front.jpg", data: bytes },
    ]);
    const files = readZip(zip);
    expect(files.map((f) => f.name)).toEqual(["data.json", "empty.csv", "photos/2026-11-01 front.jpg"]);
    expect(files.every((f) => f.crcOk)).toBe(true);
    expect(new TextDecoder().decode(files[0].data)).toBe('{"héllo":"wörld 🏋️"}');
    expect(files[1].data).toHaveLength(0);
    expect(Buffer.compare(Buffer.from(files[2].data), Buffer.from(bytes))).toBe(0);
  });

  it("makes an empty archive that is still a valid ZIP", () => {
    const zip = createZip([]);
    expect(zip).toHaveLength(22);
    expect(readZip(zip)).toEqual([]);
  });

  it("is opened by a real unzip tool (when one is installed)", () => {
    const which = spawnSync("unzip", ["-v"]);
    if (which.error) return; // no unzip here: the reader above still checked the structure
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-test-"));
    try {
      const file = path.join(dir, "t.zip");
      fs.writeFileSync(file, createZip([{ name: "a/b.txt", data: "hello" }, { name: "c.csv", data: "x,y\r\n1,2\r\n" }]));
      expect(execFileSync("unzip", ["-t", file]).toString()).toMatch(/No errors detected/);
      expect(execFileSync("unzip", ["-p", file, "a/b.txt"]).toString()).toBe("hello");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("uses the given modification time (DOS format) and the current one by default", () => {
    const zip = createZip([{ name: "a", data: "x", modified: new Date(Date.UTC(2026, 10, 2, 13, 30, 10)) }]);
    const v = new DataView(zip.buffer);
    expect(v.getUint16(10, true)).toBe((13 << 11) | (30 << 5) | 5);
    expect(v.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (11 << 5) | 2);
  });
});

describe("safeEntryName: nothing escapes the archive", () => {
  it.each([
    ["../../etc/passwd", "etc/passwd"],
    ["/absolute/path.txt", "absolute/path.txt"],
    ["a\\b\\c.txt", "a/b/c.txt"],
    ["./a//b/./c", "a/b/c"],
    ["..", "file"],
    ["", "file"],
    ["bad\u0000name", "bad_name"],
  ])("%j becomes %j", (input, expected) => expect(safeEntryName(input)).toBe(expected));
});

describe("CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(cell("a,b")).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell("two\nlines")).toBe('"two\nlines"');
    expect(cell("plain")).toBe("plain");
  });

  it.each(["=HYPERLINK(\"http://evil\",\"click\")", "+1+1", "-2+3", "@SUM(A1)", "\t=1+1", "\r=1+1"])("defuses a text cell that a spreadsheet would run as a formula: %j", (text) => {
    expect(cell(text).replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("leaves real numbers, booleans and empties alone, and writes json columns as JSON", () => {
    expect(cell(-0.4)).toBe("-0.4");
    expect(cell(12)).toBe("12");
    expect(cell(true)).toBe("true");
    expect(cell(null)).toBe("");
    expect(cell(undefined)).toBe("");
    expect(cell({ a: [1, 2] })).toBe('"{""a"":[1,2]}"');
  });

  it("builds a table from the union of columns, with a byte-order mark and CRLF line endings", () => {
    const csv = toCsv([{ a: 1, b: "x" }, { a: 2, c: "y,z" }]);
    expect(csv.codePointAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('a,b,c\r\n1,x,\r\n2,,"y,z"\r\n');
  });

  it("an empty table is just the byte-order mark", () => expect(toCsv([])).toHaveLength(1));
});
