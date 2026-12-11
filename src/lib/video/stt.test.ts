import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createAssemblyAi, sttMode } = await import("./stt");

describe("which transcription service", () => {
  it("uses AssemblyAI with a key, and made-up words only with the mock video provider", () => {
    expect(sttMode({ ASSEMBLYAI_API_KEY: "k" }, "mux")).toBe("assemblyai");
    expect(sttMode({}, "mock")).toBe("mock");
    expect(sttMode({}, "mux")).toBe("off");
    expect(sttMode({ STT_PROVIDER: "mock" }, "mux")).toBe("off");
    expect(sttMode({ STT_PROVIDER: "assemblyai" }, "mock")).toBe("off");
  });
});

describe("AssemblyAI", () => {
  it("submits to the EU endpoint, reads captions when finished, and deletes its copy", async () => {
    const calls: [string, string][] = [];
    const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push([init?.method ?? "GET", String(url)]);
      expect((init?.headers as Record<string, string>).authorization).toBe("test-key");
      if (String(url).includes("/vtt")) return new Response("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n");
      return Response.json(init?.method === "POST" ? { id: "t1" } : { status: "completed", language_code: "en" });
    });
    const stt = createAssemblyAi({ apiKey: "test-key", fetcher: fetcher as typeof fetch });
    expect(await stt.start("https://media.example/a.mp4")).toEqual({ jobId: "t1" });
    expect(await stt.poll("t1")).toMatchObject({ status: "ready", language: "en" });
    await stt.remove("t1");
    expect(calls).toEqual([
      ["POST", "https://api.eu.assemblyai.com/v2/transcript"],
      ["GET", "https://api.eu.assemblyai.com/v2/transcript/t1"],
      ["GET", "https://api.eu.assemblyai.com/v2/transcript/t1/vtt?chars_per_caption=64"],
      ["DELETE", "https://api.eu.assemblyai.com/v2/transcript/t1"],
    ]);
  });
  it("says only the status when the service refuses", async () => {
    const stt = createAssemblyAi({ apiKey: "k", fetcher: (async () => new Response("what was said", { status: 401 })) as typeof fetch });
    await expect(stt.start("https://media.example/a.mp4")).rejects.toThrow(/^stt_401$/);
  });
});
