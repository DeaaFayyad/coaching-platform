import type { Metadata } from "next";
import { Conversation } from "@/components/messaging/conversation";
import { requireClient } from "@/lib/auth/session";
import { getConversation } from "@/lib/data/messages";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Chat" };

export default async function ClientChatPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const conversation = await getConversation(supabase, ctx.client.id, "client");

  return (
    // Fills the screen between the header and the tab bar, so only the messages scroll.
    <div className="-mt-2 flex h-[calc(100dvh-14rem)] min-h-96 flex-col">
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">Chat with {ctx.coachName}</h1>
      <Conversation
        side="client"
        clientId={ctx.client.id}
        otherName={ctx.coachName}
        initial={conversation.messages}
        timeZone={ctx.profile.timezone}
        footnote={<>Your coach replies when they can. In an emergency call 000. For urgent emotional support, call Lifeline on 13 11 14.</>}
      />
    </div>
  );
}
