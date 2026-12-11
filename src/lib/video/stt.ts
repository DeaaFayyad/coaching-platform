import "server-only";
import { randomBytes } from "node:crypto";
import { getServerEnv } from "@/lib/env.server";
import { currentVideoMode } from "./provider";
import { buildVtt } from "./vtt";

/**
 * Transcription for the recordings the video provider doesn't caption itself (PLAN-v4): a voice note, or a caption track that
 * failed. AssemblyAI's EU endpoint (its documentation says audio sent there is not used for training), or a mock.
 */
export interface SpeechToText {
  readonly name: "mock" | "assemblyai";
  /** The address must be one the service can fetch, for about an hour. */
  start(audioUrl: string): Promise<{ jobId: string }>;
  poll(jobId: string): Promise<{ status: "pending" } | { status: "failed" } | { status: "ready"; vtt: string; language: string }>;
  /** Removes the service's copy. Called as soon as the words are saved here. */
  remove(jobId: string): Promise<void>;
}

export class SpeechToTextError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export const mockSpeechToText: SpeechToText = {
  name: "mock",
  async start() {
    return { jobId: `stt_${randomBytes(12).toString("hex")}` };
  },
  async poll() {
    return { status: "ready", language: "en", vtt: buildVtt([{ start: 0, end: 4, text: "This is a practice transcript of a voice note." }]) };
  },
  async remove() {},
};

export function createAssemblyAi({ apiKey, baseUrl = "https://api.eu.assemblyai.com", fetcher = fetch }: { apiKey: string; baseUrl?: string; fetcher?: typeof fetch }): SpeechToText {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    const response = await fetcher(`${baseUrl}${path}`, { method, headers: { authorization: apiKey, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) });
    // The status only: a response body can quote what was said.
    if (!response.ok) throw new SpeechToTextError(`stt_${response.status}`);
    return response;
  }
  const job = (id: string) => `/v2/transcript/${encodeURIComponent(id)}`;
  return {
    name: "assemblyai",
    async start(audioUrl) {
      const data = (await (await call("POST", "/v2/transcript", { audio_url: audioUrl, language_code: "en" })).json()) as { id?: string };
      if (!data.id) throw new SpeechToTextError("stt_no_id");
      return { jobId: data.id };
    },
    async poll(jobId) {
      const data = (await (await call("GET", job(jobId))).json()) as { status?: string; language_code?: string };
      if (data.status === "error") return { status: "failed" };
      if (data.status !== "completed") return { status: "pending" };
      return { status: "ready", language: data.language_code ?? "en", vtt: await (await call("GET", `${job(jobId)}/vtt?chars_per_caption=64`)).text() };
    },
    async remove(jobId) {
      await call("DELETE", job(jobId));
    },
  };
}

/** STT_PROVIDER wins; unset means AssemblyAI with its key, and the mock only alongside the mock video provider. */
export function sttMode(env: { STT_PROVIDER?: "mock" | "assemblyai"; ASSEMBLYAI_API_KEY?: string }, videoMode: "mux" | "mock" | "off"): "mock" | "assemblyai" | "off" {
  const wanted = env.STT_PROVIDER ?? (env.ASSEMBLYAI_API_KEY ? "assemblyai" : videoMode === "mock" ? "mock" : "off");
  if (wanted === "assemblyai") return env.ASSEMBLYAI_API_KEY ? "assemblyai" : "off";
  // Made-up words must never be attached to a real recording.
  return wanted === "mock" && videoMode === "mock" ? "mock" : "off";
}

export function getSpeechToText(): SpeechToText | null {
  const env = getServerEnv();
  const mode = sttMode(env, currentVideoMode());
  return mode === "off" ? null : mode === "mock" ? mockSpeechToText : createAssemblyAi({ apiKey: env.ASSEMBLYAI_API_KEY! });
}
