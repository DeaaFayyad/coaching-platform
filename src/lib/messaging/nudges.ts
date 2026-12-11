/**
 * Short, kind messages a coach can send to get a client moving. They are only ever placed in the coach's message box
 * to read, edit and send: nothing here sends anything. The link carries a key, never text, so a crafted link
 * cannot put words in a coach's box.
 */
export const NUDGES = {
  weigh_in: (first: string) => `Hi ${first}, when you get a chance could you log a weigh-in? First thing in the morning, same way each time, gives us the cleanest trend. No stress if the week has been busy!`,
  food_log: (first: string) => `Hi ${first}, I've noticed the food diary has been quiet. Even a rough log helps me help you. Anything getting in the way?`,
  check_in: (first: string) => `Hi ${first}, your check-in is waiting whenever you have five minutes. It really helps me plan your week.`,
  video: (first: string) => `Hi ${first}, I recorded you a short video. Have a watch whenever you've got a few minutes, no rush.`,
} as const;

export type NudgeKey = keyof typeof NUDGES;

export function isNudgeKey(value: unknown): value is NudgeKey {
  return typeof value === "string" && Object.hasOwn(NUDGES, value);
}

export function nudgeDraft(key: NudgeKey, clientName: string): string {
  const first = clientName.trim().split(/\s+/)[0] || "there";
  return NUDGES[key](first);
}

export const nudgeHref = (clientId: string, key: NudgeKey) => `/coach/messages?client=${clientId}&draft=${key}`;
