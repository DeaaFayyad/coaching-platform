"use client";

import { createClient } from "@/lib/supabase/browser";
import { SESSION_MEDIA_BUCKET } from "./rules";

/**
 * Sends one file straight to private storage with a one-time link, reporting progress. It does exactly what the Supabase client's
 * `uploadToSignedUrl` does (a PUT of a form with the file), but with XMLHttpRequest so the browser can say how far it got.
 * If the server answers in a way we don't expect, it falls back to the library call (no progress, but it works).
 */
export interface SignedUpload {
  url: string;
  token: string;
  path: string;
}

class HttpError extends Error {
  constructor(public readonly status: number) {
    super(`upload failed (${status})`);
  }
}

function xhrPut(url: string, blob: Blob, contentType: string, headers: Record<string, string>, onProgress: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new HttpError(xhr.status)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("network"));
    xhr.timeout = 10 * 60_000;
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", new File([blob], "file", { type: contentType }));
    xhr.send(body);
  });
}

export async function uploadToSigned(target: SignedUpload, blob: Blob, contentType: string, onProgress: (fraction: number) => void): Promise<void> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const headers: Record<string, string> = { "x-upsert": "true" };
  if (data.session?.access_token) headers.authorization = `Bearer ${data.session.access_token}`;
  if (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) headers.apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    await xhrPut(target.url, blob, contentType, headers, onProgress);
    onProgress(1);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status >= 500 || e.status === 413) throw e;
    // A 4xx we didn't expect from the raw request: let the library do it (it is the reference for the protocol).
    const { error } = await supabase.storage.from(SESSION_MEDIA_BUCKET).uploadToSignedUrl(target.path, target.token, blob, { contentType });
    if (error) throw new Error(error.message);
    onProgress(1);
  }
}
