import type { ReactNode } from "react";
import {
  CLOUD_LIMIT_END_LINE,
  INTERRUPTED_LINE,
  NO_NETWORK_LINE,
  OFFLINE_ASK_LINE,
  OFFLINE_EARLY_ASK_LINE,
  TECHNICAL_LINE,
  timeLeftWords,
} from "./copy";
import { COULD_NOT_CONFIRM_LINE, FALLBACK_REPLIES, QUESTION_LINES } from "./machine/messages";
import type { SessionContext, SessionLogEntry } from "./machine/types";
import { SessionRibbon, type Stretch } from "./parts/Extras";
import type { Turn } from "./types";

/** A finished screen's second line, under the step the session ended on. */
export const END_STEPS = ["message", "awards", "guest"] as const;
export type EndStep = (typeof END_STEPS)[number];

/**
 * The strip under "Did I get it wrong?": the session as Buddy saw it. It
 * comes from the in-memory log only, and is empty when no frame was read,
 * rather than inventing a picture (PRD 9.7).
 */
export function stretchesFromLog(log: readonly SessionLogEntry[]): Stretch[] {
  const frames = log.filter(
    (entry) =>
      entry.kind === "off-task" ||
      entry.kind === "on-task" ||
      entry.kind === "idle-start" ||
      entry.kind === "idle-end",
  );
  const start = log.find((entry) => entry.kind === "start");
  const end = log.findLast((entry) => entry.kind === "end");
  if (frames.length === 0 || !start || !end || end.at <= start.at) return [];

  const points: { at: number; kind: Stretch["kind"] }[] = [{ at: start.at, kind: "on" }];
  let current: Stretch["kind"] = "on";
  for (const entry of frames) {
    const lastPoint = points[points.length - 1];
    if (lastPoint !== undefined && entry.at <= lastPoint.at) continue;
    const kind: Stretch["kind"] =
      entry.kind === "off-task" ? "off" : entry.kind === "idle-start" ? "idle" : "on";
    if (kind === current) continue;
    points.push({ at: entry.at, kind });
    current = kind;
  }

  const stretches: Stretch[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point) continue;
    const next = points[index + 1]?.at ?? end.at;
    const minutes = Math.max(0, Math.round((next - point.at) / 60_000));
    if (minutes === 0) continue;
    const last = stretches[stretches.length - 1];
    if (last && last.kind === point.kind) last.minutes += minutes;
    else stretches.push({ kind: point.kind, minutes });
  }
  return stretches;
}

function questionText(context: SessionContext, online: boolean): string | null {
  switch (context.question) {
    case "did-finish":
      if (!online) return NO_NETWORK_LINE;
      if (context.place === "offline") {
        return context.endReason === "ended-early" ? OFFLINE_EARLY_ASK_LINE : OFFLINE_ASK_LINE;
      }
      return `${COULD_NOT_CONFIRM_LINE} ${QUESTION_LINES["did-finish"]}`;
    case "did-i-get-it-wrong": {
      const summary = context.judgeSummary?.trim();
      return summary
        ? `${summary} ${QUESTION_LINES["did-i-get-it-wrong"]}`
        : QUESTION_LINES["did-i-get-it-wrong"];
    }
    case "what-got-in-the-way":
      return QUESTION_LINES["what-got-in-the-way"];
    case "extend-or-end":
      return [context.encouragement, QUESTION_LINES["extend-or-end"]]
        .filter((line): line is string => Boolean(line))
        .join(" ");
    case "continue-or-end": {
      const left = timeLeftWords(context.remainingMs);
      // One question: the encouragement already asks "Want to keep going?",
      // so the time left is a statement, and the buttons name the choice.
      return [context.encouragement, `You have ${left} left.`]
        .filter((line): line is string => Boolean(line))
        .join(" ");
    }
    default:
      return null;
  }
}

/**
 * Buddy's last line once a Not completed session is over. It is a closing
 * statement, not the prompt that led here: the final screen only offers
 * Done, so it must not ask anything.
 */
function closingLine(context: SessionContext): string {
  if (context.remainingMs < 1000) return "You've stopped here.";
  return `You've stopped here with ${timeLeftWords(context.remainingMs)} left.`;
}

/**
 * The one thing Buddy says in the end flow, with what it shows alongside:
 * the strip when it explains what it saw (PRD 9.7). The plan and the
 * blocker answer are never shown back (owner, round 5); only Buddy's reply
 * is.
 */
export function endTurn(context: SessionContext, online: boolean): Turn | null {
  const text = questionText(context, online);
  if (!text) return null;
  const extra: ReactNode =
    context.question === "did-i-get-it-wrong"
      ? (() => {
          const stretches = stretchesFromLog(context.log);
          return stretches.length > 0 ? <SessionRibbon stretches={stretches} /> : undefined;
        })()
      : undefined;
  return { id: `end-${context.question}`, who: "buddy", text, extra };
}

/** Buddy's last line once the outcome is settled. */
export function outcomeLine(context: SessionContext, cloudLimited = false): string | null {
  switch (context.outcome) {
    case "completed":
      return context.congratulation ?? FALLBACK_REPLIES.congratulation;
    case "not-completed":
      return closingLine(context);
    case "interrupted":
      // Nobody failed to answer here: the cloud model's limit stopped it.
      return cloudLimited ? CLOUD_LIMIT_END_LINE : INTERRUPTED_LINE;
    case "technical-issue":
      return TECHNICAL_LINE;
    case "cancelled":
      return null;
    default:
      return null;
  }
}
