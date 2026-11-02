/**
 * What happens to a client's information when a coach uses AI, written ONCE. The coach's acknowledgement in Settings, the
 * client's invite page and the client's Account page all build their sentences from these facts, so what a coach agrees to
 * and what a client is told cannot drift apart (D-099, D-114).
 */
export const AI_FACTS = {
  processor: "Anthropic",
  where: "outside Australia",
  sent: { coach: "first names, numbers and the text they write", client: "your first name, your numbers and the text you write" },
  never: { coach: "emails, photos or surnames", client: "your email, photos or surname" },
  guarantees: {
    coach: "AI never sends anything: you review and send.",
    client: "AI never messages you by itself or gives medical advice, and every word your coach sends is theirs.",
  },
} as const;

/** The coach, before they switch AI on. */
export const aiCoachSentence = `For each request your clients' ${AI_FACTS.sent.coach} are sent to ${AI_FACTS.processor}, which processes it ${AI_FACTS.where}. Never ${AI_FACTS.never.coach}.`;

/** The client, on their invite and in their account. */
export const aiClientSentence = `Your coach may use AI tools to summarise your check-ins and draft replies for them to review. To do that, ${AI_FACTS.sent.client} may be sent to ${AI_FACTS.processor}, which processes it ${AI_FACTS.where}. Never ${AI_FACTS.never.client}. ${AI_FACTS.guarantees.client} You can ask your coach to switch it off for you.`;
