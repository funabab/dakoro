import { Button } from "@heroui/react";
import { RepeatIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { RecentSession } from "./types";

/**
 * Plain rows under the composer, aligned to its text: the sessions the
 * user completed recently. Pressing one fills the composer with that goal
 * and its setup; nothing starts. With no sessions yet there is no list:
 * the composer's placeholder gives the example instead (owner, round 4).
 */
export function AgainList({
  sessions,
  disabled = false,
  onPick,
}: {
  sessions: readonly RecentSession[];
  disabled?: boolean;
  onPick: (session: RecentSession) => void;
}) {
  return (
    <ul aria-label="Do again" className="again">
      {sessions.map((session) => (
        <li key={session.id}>
          <Button
            aria-label={`Again: ${session.goal}, ${session.minutes} minutes`}
            className="again__row"
            fullWidth
            isDisabled={disabled}
            onPress={() => onPick(session)}
            variant="ghost"
          >
            <HugeiconsIcon aria-hidden="true" icon={RepeatIcon} size={18} strokeWidth={1.8} />
            <span className="again__goal">{session.goal}</span>
            <span className="again__meta">{session.minutes} min</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
