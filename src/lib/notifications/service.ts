import "server-only";
import { getEmailProvider } from "@/lib/notifications/email";
import { appName, appUrl } from "@/lib/env";
import { log } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import type { NotificationContent } from "./content";
import { attentionEmail } from "./templates";

/**
 * Notifications are written by the server, for a recipient the SERVER worked out (a client's own coach, a coach's
 * own client). Users cannot insert them, so nobody can notify anyone they have no relationship with. These are
 * best effort: a failure here is logged and swallowed so it can never lose a message or a submitted check-in.
 */
export async function createNotification(recipientId: string, content: NotificationContent, data: Record<string, string> = {}): Promise<boolean> {
  try {
    const admin = createAdminClient();
    if (content.type === "new_message" && data.thread_id) {
      // One unread "new message" per conversation is enough; more would just be noise.
      const { data: existing } = await admin
        .from("notifications")
        .select("id")
        .eq("recipient_id", recipientId)
        .eq("type", "new_message")
        .is("read_at", null)
        .contains("data", { thread_id: data.thread_id })
        .limit(1);
      if (existing && existing.length > 0) return false;
    }
    const { error } = await admin.from("notifications").insert({ recipient_id: recipientId, type: content.type, title: content.title, body: content.body, link: content.link, data });
    if (error) throw error;
    return true;
  } catch (e) {
    log.error("notification.create_failed", { code: (e as { code?: string })?.code ?? "unknown", type: content.type });
    return false;
  }
}

/** Straight-away email to a coach that someone needs a personal follow-up. Says nothing about why. */
export async function emailCoachAttention(coachId: string, clientName: string, clientId: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { data: coach } = await admin.from("profiles").select("email, full_name").eq("id", coachId).maybeSingle();
    if (!coach?.email) return false;
    const res = await getEmailProvider().send(
      attentionEmail({
        to: coach.email,
        appName: appName(),
        coachFirstName: coach.full_name.split(/\s+/)[0] || "there",
        clientFirstName: clientName.split(/\s+/)[0] || "A client",
        link: `${appUrl()}/coach/clients/${clientId}`,
      }),
    );
    return res.ok;
  } catch (e) {
    log.error("notification.email_failed", { code: (e as { code?: string })?.code ?? "unknown" });
    return false;
  }
}
