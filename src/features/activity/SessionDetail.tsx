import { Button, Chip, Modal } from "@heroui/react";
import { type ActivityItem, isoDay, type ProgressSession } from "~/lib/progress";
import type { BuddyAvatarChoice } from "../../shared/buddy/avatar";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { InfoTip } from "../../shared/InfoTip";
import {
  BY_LABEL,
  dayLabel,
  lengthLabel,
  MODE_LABEL,
  NEUTRAL,
  OUTCOME_LABEL,
  PLACE_LABEL,
  timeLabel,
  VERDICT_LABEL,
} from "./log";
import { ACTIVITY_TIPS } from "./tips";

/** What Buddy made of it, or why there is nothing to say. */
function verdictLine(session: ProgressSession) {
  if (!session.verdict) return undefined;
  const label = VERDICT_LABEL[session.verdict];
  if (session.outcome !== "completed" || session.completionSource === "buddy") return label;
  return `${label}, so Buddy asked. You said you finished.`;
}

function SessionFacts({
  row,
  session,
  today,
  timeZone,
  buddyAvatar,
  routineName,
  headingId,
}: {
  row: ActivityItem;
  session: ProgressSession;
  today: string;
  timeZone: string;
  buddyAvatar: BuddyAvatarChoice;
  routineName?: string;
  headingId: string;
}) {
  const verdict = verdictLine(session);
  const neutral = session.outcome === "interrupted" || session.outcome === "technical-issue";
  const goal = session.goal?.trim();
  const issue = session.technicalIssue ?? row.entry.issue;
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
          {session.outcome === "completed"
            ? BY_LABEL[session.completionSource === "buddy" ? "buddy" : "user"]
            : neutral
              ? NEUTRAL
              : ""}
        </span>
      </p>
      <h2 className="act-facts__goal" id={headingId}>
        {goal || "A session"}
      </h2>
      <dl className="act-facts__list">
        <div>
          <dt>When</dt>
          <dd>
            {dayLabel(isoDay(session.startedAt, timeZone), today)},{" "}
            {timeLabel(session.startedAt, timeZone)} to {timeLabel(session.endedAt, timeZone)}
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{PLACE_LABEL[session.place]}</dd>
        </div>
        {session.mode ? (
          <div>
            <dt>Mode</dt>
            <dd>{MODE_LABEL[session.mode]}</dd>
          </div>
        ) : null}
        <div>
          <dt>How long</dt>
          <dd>{lengthLabel(session)}</dd>
        </div>
        {routineName ? (
          <div>
            <dt>Routine</dt>
            <dd>{routineName}</dd>
          </div>
        ) : null}
        {issue ? (
          <div>
            <dt>What went wrong</dt>
            <dd>{issue}</dd>
          </div>
        ) : null}
      </dl>
      {verdict ? (
        <div className="act-verdict">
          <BuddyAvatar avatar={buddyAvatar} size={36} />
          <div>
            <p className="act-verdict__label">
              <span className="info-line">
                <span>Buddy&apos;s verdict</span>
                <InfoTip content={ACTIVITY_TIPS.verdict} label="Buddy's verdict" />
              </span>
            </p>
            <p className="act-verdict__line">{verdict}</p>
            {session.summary ? <p className="act-verdict__summary">{session.summary}</p> : null}
          </div>
        </div>
      ) : session.place === "offline" ? (
        <p className="act-facts__note">Offline, so Buddy kept time and asked you at the end.</p>
      ) : null}
    </div>
  );
}

/**
 * One session's record, opened from its activity entry: the goal in full, how
 * it ended, and what was stored (PRD 9.7): when, where, the mode, how long
 * with any more time added, and for an on-screen session Buddy's verdict with
 * its short summary. Nothing that is never stored appears: no log, no plan,
 * no "what got in the way", and no nudge counts (owner, 2026-11-29).
 */
export function SessionDetail({
  row,
  session,
  today,
  timeZone,
  buddyAvatar,
  routineName,
  onOpenChange,
}: {
  /** The session row shown; `undefined` keeps the dialog closed. */
  row?: ActivityItem;
  session?: ProgressSession;
  today: string;
  timeZone: string;
  buddyAvatar: BuddyAvatarChoice;
  routineName?: string;
  onOpenChange: (open: boolean) => void;
}) {
  const open = Boolean(row && session);
  return (
    <Modal isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-labelledby="session-detail-title" className="act-detail">
            <Modal.CloseTrigger />
            {row && session ? (
              <>
                <SessionFacts
                  buddyAvatar={buddyAvatar}
                  headingId="session-detail-title"
                  row={row}
                  routineName={routineName}
                  session={session}
                  timeZone={timeZone}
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
