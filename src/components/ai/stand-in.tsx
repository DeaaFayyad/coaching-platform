"use client";

import { createContext, useContext } from "react";

/** True when the AI provider is the stand-in (AI_PROVIDER=mock and the public demo): its text is made up, not written by a model. */
const StandInAi = createContext(false);

export function StandInAiProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <StandInAi value={on}>{children}</StandInAi>;
}

export const useStandInAi = () => useContext(StandInAi);
