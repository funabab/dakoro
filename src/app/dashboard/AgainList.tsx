import { Button } from "@heroui/react";
import { Idea01Icon, RepeatIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { RecentSession } from "./types";

/** Goals to try on a first visit, when there is nothing to do again. */
export const STARTER_SESSIONS: readonly RecentSession[] = [
  { id: "s1", goal: "Clear my inbox", where: "device", minutes: 25, mode: "focused" },
  { id: "s2", goal: "Read one chapter", where: "offline", minutes: 25 },
  { id: "s3", goal: "Tidy my desk", where: "offline", minutes: 10 },
];

/**
 * Plain rows under the composer, aligned to its text. Recently completed
 * sessions, or starter goals on a first visit. Pressing one fills the
 * composer with that goal and its setup; nothing starts.
 */
export function AgainList({
  sessions,
  starter = false,
  disabled = false,
  onPick,
}: {
  sessions: readonly RecentSession[];
  /** Suggestions, not history. */
  starter?: boolean;
  disabled?: boolean;
  onPick: (session: RecentSession) => void;
}) {
  return (
    <ul aria-label={starter ? "Ideas to start with" : "Do again"} className="again">
      {sessions.map((session) => (
        <li key={session.id}>
          <Button
            aria-label={`${starter ? "Try" : "Again"}: ${session.goal}, ${session.minutes} minutes`}
            className="again__row"
            fullWidth
            isDisabled={disabled}
            onPress={() => onPick(session)}
            variant="ghost"
          >
            <HugeiconsIcon
              aria-hidden="true"
              icon={starter ? Idea01Icon : RepeatIcon}
              size={18}
              strokeWidth={1.8}
            />
            <span className="again__goal">{session.goal}</span>
            <span className="again__meta">{session.minutes} min</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
