import { Button, Chip, Modal } from "@heroui/react";
import type { BuddyAvatarChoice } from "../buddy/avatar";
import { BuddyAvatar } from "../buddy/BuddyAvatar";
import { MODES, PLACES } from "../session-setup/setup";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import {
  BY_LABEL,
  dayLabel,
  type LogEntry,
  NEUTRAL,
  OUTCOME_LABEL,
  type SessionRecord,
  totalMinutes,
} from "./log";

type SessionEntry = Extract<LogEntry, { kind: "session" | "extended" }>;

const VERDICT = { done: "Done", "not-done": "Not done", unclear: "Couldn't tell" } as const;

function length(session: SessionRecord) {
  const total = totalMinutes(session);
  if (session.extensions.length === 0) return `${total} min`;
  return `${total} min: ${session.minutes} planned, ${session.extensions.join(" + ")} more`;
}

/** What Buddy made of it, or why there is nothing to say. */
function verdictLine(session: SessionRecord) {
  if (!session.verdict) return undefined;
  if (session.outcome !== "completed" || session.by === "buddy") return VERDICT[session.verdict];
  return `${VERDICT[session.verdict]}, so Buddy asked. You said you finished.`;
}

/**
 * One session's record, opened from its activity entry: the goal in full,
 * how it ended, and what was stored (PRD 9.7): when, where, the mode, how
 * long with any more time added, the routine it came from, and for an
 * on-screen session Buddy's verdict with its short summary. Nothing that
 * is never stored appears: no log, no plan, no "what got in the way".
 */
export function SessionFacts({
  entry,
  today,
  buddyAvatar,
  headingId,
}: {
  entry: SessionEntry;
  today: string;
  buddyAvatar: BuddyAvatarChoice;
  headingId: string;
}) {
  const { session } = entry;
  const verdict = verdictLine(session);
  const neutral = session.outcome === "interrupted" || session.outcome === "technical";
  return (
    <div className="act-facts">
      <p className="act-facts__outcome">
        <Chip
          color={session.outcome === "completed" ? "success" : "default"}
          size="sm"
          variant="soft"
        >
          {OUTCOME_LABEL[session.outcome]}
        </Chip>
        <span>
          {session.outcome === "completed" ? BY_LABEL[session.by ?? "you"] : neutral ? NEUTRAL : ""}
        </span>
      </p>
      <h2 className="act-facts__goal" id={headingId}>
        {session.goal}
      </h2>
      <dl className="act-facts__list">
        <div>
          <dt>When</dt>
          <dd>
            {dayLabel(entry.day, today)}, {session.start} to {session.end}
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{PLACES[session.where].label}</dd>
        </div>
        {session.mode ? (
          <div>
            <dt>Mode</dt>
            <dd>{MODES[session.mode].label}</dd>
          </div>
        ) : null}
        <div>
          <dt>How long</dt>
          <dd>{length(session)}</dd>
        </div>
        {session.routine ? (
          <div>
            <dt>Routine</dt>
            <dd>{session.routine}</dd>
          </div>
        ) : null}
        {session.issue ? (
          <div>
            <dt>What went wrong</dt>
            <dd>{session.issue}</dd>
          </div>
        ) : null}
      </dl>
      {verdict ? (
        <div className="act-verdict">
          <BuddyAvatar avatar={buddyAvatar} size={36} />
          <div>
            <p className="act-verdict__label">
              Buddy's verdict
              <InfoTip about="Buddy's verdict">{TIPS.verdict}</InfoTip>
            </p>
            <p className="act-verdict__line">{verdict}</p>
            {session.summary ? <p className="act-verdict__summary">{session.summary}</p> : null}
          </div>
        </div>
      ) : session.where === "offline" ? (
        <p className="act-facts__note">Offline, so Buddy kept time and asked you at the end.</p>
      ) : null}
    </div>
  );
}

/** The record in a small dialog (layout A, and phones in both layouts). */
export function SessionDetail({
  entry,
  today,
  buddyAvatar,
  onOpenChange,
}: {
  /** The entry shown; `undefined` keeps the dialog closed. */
  entry?: SessionEntry;
  today: string;
  buddyAvatar: BuddyAvatarChoice;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal isOpen={Boolean(entry)} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-labelledby="session-detail-title" className="act-detail">
            <Modal.CloseTrigger />
            {entry ? (
              <>
                <SessionFacts
                  buddyAvatar={buddyAvatar}
                  entry={entry}
                  headingId="session-detail-title"
                  today={today}
                />
                <Button fullWidth slot="close" variant="secondary">
                  Close
                </Button>
              </>
            ) : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
