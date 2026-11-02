"use client";

import { Loader2Icon, MessageSquarePlusIcon, SparklesIcon, UsersIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { AiLabel, RatingButtons } from "@/components/ai/ai-bits";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { clarifyingQuestionsAction, rateInsightAction, weekStoryAction } from "@/lib/actions/ai";

export interface WeekPanelProps {
  /** What the rules found in the logs the coach can read. Always shown, with AI on or off. */
  patterns: string[];
  /** Where what they said and what was recorded differ. For the coach only. */
  worth: string[];
  /** How many days the client logged this fortnight (a count, never content). */
  daysLogged: number;
  ai: { available: boolean; message?: string };
}

/**
 * The week, for the coach: what the logs show (found by rules), anything worth a conversation, and optionally a short
 * written story and some questions to ask (AI words, rule facts). Nothing here is sent to the client or shown to them,
 * and the questions only reach the reply box for the coach to edit and send themselves.
 */
export function WeekStoryPanel({ checkInId, firstName, week, onUseQuestion }: { checkInId: string; firstName: string; week: WeekPanelProps; onUseQuestion: (q: string) => void }) {
  const [story, setStory] = useState<{ text: string; insightId: string | null; model: string } | null>(null);
  const [questions, setQuestions] = useState<{ list: string[]; model: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [writing, startWriting] = useTransition();
  const [asking, startAsking] = useTransition();

  const writeStory = (fresh: boolean) =>
    startWriting(async () => {
      setNote(null);
      const res = await callAction(weekStoryAction({ check_in_id: checkInId, fresh }));
      if (!res) return;
      if (res.data.status === "ok") setStory({ text: res.data.story, insightId: res.data.insightId, model: res.data.model });
      else setNote(res.data.message);
    });

  const askQuestions = (fresh: boolean) =>
    startAsking(async () => {
      setNote(null);
      const res = await callAction(clarifyingQuestionsAction({ check_in_id: checkInId, fresh }));
      if (!res) return;
      if (res.data.status === "ok") setQuestions({ list: res.data.questions, model: res.data.model });
      else setNote(res.data.message);
    });

  const nothing = week.patterns.length === 0 && week.worth.length === 0;

  return (
    <Card aria-labelledby="week-story-title">
      <CardHeader className="space-y-1">
        <CardTitle id="week-story-title" className="flex items-center gap-2 text-base">
          <UsersIcon className="size-4" aria-hidden /> {firstName}&apos;s week
        </CardTitle>
        <CardDescription>Only you see this. {week.daysLogged > 0 ? `${firstName} logged ${week.daysLogged} of the last 14 days.` : `${firstName} hasn't shared a quick log in the last 14 days.`}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {week.patterns.length > 0 ? (
          <div className="grid gap-1.5">
            <p className="font-medium">What the logs show</p>
            <ul className="list-disc space-y-1 pl-5">
              {week.patterns.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {week.worth.length > 0 ? (
          <div className="grid gap-1.5 rounded-xl border bg-muted/50 p-3">
            <p className="font-medium">Worth a conversation</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              {week.worth.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">This is a prompt for you, not a verdict, and {firstName} never sees it.</p>
          </div>
        ) : null}

        {nothing ? <p className="text-muted-foreground">Nothing stands out in the logs yet.</p> : null}

        {week.ai.available ? (
          <div className="grid gap-3 border-t pt-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => writeStory(story !== null)} disabled={writing} aria-busy={writing}>
                {writing ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} {story ? "Write it again" : "Write the week story"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => askQuestions(questions !== null)} disabled={asking} aria-busy={asking}>
                {asking ? <Loader2Icon className="animate-spin" aria-hidden /> : <MessageSquarePlusIcon aria-hidden />} {questions ? "Suggest others" : "Suggest questions"}
              </Button>
            </div>
            {note ? <p className="text-muted-foreground">{note}</p> : null}

            {story ? (
              <div className="grid gap-1.5 rounded-xl bg-muted p-3">
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <AiLabel model={story.model} /> The rules found the patterns above; this only puts them into words.
                  {story.insightId ? <RatingButtons rate={(rating) => rateInsightAction({ id: story.insightId as string, rating })} /> : null}
                </p>
                <p>{story.text}</p>
              </div>
            ) : null}

            {questions ? (
              <div className="grid gap-2">
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <AiLabel model={questions.model} /> Suggestions only. Add one to your reply, change it, and send it yourself if you want to.
                </p>
                <ul className="grid gap-2">
                  {questions.list.map((q) => (
                    <li key={q} className="flex items-start justify-between gap-3 rounded-xl border p-3">
                      <span>{q}</span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => onUseQuestion(q)}>
                        Add to reply
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : week.ai.message ? (
          <p className="border-t pt-3 text-xs text-muted-foreground">{week.ai.message}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
