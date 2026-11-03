"use client";

import { toast } from "sonner";
import { WeekStoryPanel, type WeekPanelProps } from "@/components/ai/week-story-panel";

/**
 * The client's week on their page. Same panel as in the inbox; here a suggested question is copied (the coach pastes it
 * into a message and edits it) because there is no reply box on this page. Nothing is sent from here.
 */
export function ClientWeekStory({ checkInId, firstName, week }: { checkInId: string; firstName: string; week: WeekPanelProps }) {
  return (
    <WeekStoryPanel
      checkInId={checkInId}
      firstName={firstName}
      week={week}
      onUseQuestion={(q) => {
        void navigator.clipboard?.writeText(q).then(
          () => toast.success("Copied. Paste it into a message and make it yours."),
          () => toast.error("Couldn't copy that. Select the text instead."),
        );
      }}
    />
  );
}
