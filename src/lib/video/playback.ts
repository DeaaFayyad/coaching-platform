import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { VIDEO_LIMITS } from "@/lib/config";
import type { Database } from "@/lib/db/types";
import type { AssetRef, Playback, VideoProvider } from "./types";

export type AssetLookup = (videoId: string) => Promise<{ provider: VideoProvider; ref: AssetRef } | null>;

/**
 * The only way to a playback address. The video is looked up AS THE CALLER, so row-level security decides who may watch; only
 * then is the provider's id read (with the server's own key) and a short-lived token signed.
 */
export async function grantPlayback(callerDb: SupabaseClient<Database>, videoId: string, assetFor: AssetLookup, ttlSeconds: number = VIDEO_LIMITS.playbackTtlSeconds): Promise<Playback | null> {
  const { data: video } = await callerDb.from("video_messages").select("id, status").eq("id", videoId).maybeSingle();
  if (!video || (video.status !== "ready" && video.status !== "published")) return null;
  const asset = await assetFor(video.id);
  return asset ? asset.provider.createSignedPlayback(asset.ref, ttlSeconds) : null;
}
