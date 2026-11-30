import { Button, Spinner } from "@heroui/react";
import {
  Alert02Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Forward01Icon,
  HourglassIcon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo, useState } from "react";
import {
  type ActivityItem,
  type CheckInSummary,
  isoDay,
  type ProgressSession,
} from "~/lib/progress";
import { Emoji } from "../../design-system/Emoji";
import { AwardIcon } from "../achievements/Badge";
import type { BuddyAvatarChoice } from "../buddy/avatar";
import { EriEmpty } from "../dashboard/EriEmpty";
import { Eri } from "../Eri";
import { InfoTip } from "../InfoTip";
import { SegmentedControl } from "../shell/SegmentedControl";
import {
  checkInsOn,
  dayLabel,
  FILTERS,
  type Filter,
  groupByDay,
  matches,
  rowFor,
  sinceLabel,
} from "./log";
import { SessionDetail } from "./SessionDetail";
import { ACTIVITY_TIPS } from "./tips";

/**
 * The icon a log row shows, by the kind of entry. Award rows use the badge's
 * own centre icon instead (PRD B.10).
 */
const ROW_ICON = {
  "session-completed": CheckmarkCircle02Icon,
  "session-not-completed": CancelCircleIcon,
  "session-interrupted": PauseCircleIcon,
  "session-technical-issue": Alert02Icon,
  "session-extended": HourglassIcon,
  "routine-missed": Clock01Icon,
  "routine-skipped": Forward01Icon,
  "routine-created": Calendar03Icon,
  "routine-changed": Calendar03Icon,
  "routine-deleted": Calendar03Icon,
} as const;

/**
 * The activity log (PRD 9.12): everything the user has done, newest first,
 * grouped by day in their recorded zone, with a filter by kind. A session's
 * row opens its record; an award's row opens the award on Achievements.
 *
 * One column. The streak links to the check-in graph on the dashboard
 * (check-ins only live there), and each day carries its own check-in square.
 * Earlier entries are added below what is on screen, so nothing above moves.
 */
export function ActivityPage({
  items,
  sessions,
  summary,
  status,
  nextBefore,
  loadingMore,
  loadMoreFailed = false,
  buddyAvatar,
  onLoadEarlier,
  onRetry,
  onStart,
  onSeeCheckIns,
  onOpenAward,
}: {
  /** The whole log loaded so far, newest first. */
  items: readonly ActivityItem[];
  sessions: readonly ProgressSession[];
  summary: CheckInSummary | null;
  status: "loading" | "ready" | "error";
  nextBefore: boolean;
  loadingMore: boolean;
  loadMoreFailed?: boolean;
  buddyAvatar: BuddyAvatarChoice;
  onLoadEarlier: () => void;
  onRetry: () => void;
  onStart?: () => void;
  onSeeCheckIns?: () => void;
  onOpenAward?: (award: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | undefined>(undefined);

  const timeZone = summary?.timeZone ?? "UTC";
  const today = summary?.today ?? "";
  const sessionsById = useMemo(
    () => new Map(sessions.map((session) => [session.id, session])),
    [sessions],
  );
  const rowItems = useMemo(
    () =>
      items.map((item) => ({
        item,
        row: rowFor(item, sessionsById.get(item.entry.sessionId ?? ""), timeZone),
      })),
    [items, sessionsById, timeZone],
  );
  const matching = rowItems.filter(({ item }) => matches(item, filter)).map(({ row }) => row);
  const days = groupByDay(matching, timeZone);
  const oldest = items[items.length - 1];
  const open = rowItems.find(({ row }) => row.id === openId);
  const openItem = open?.item;
  const openSession = openItem?.entry.sessionId
    ? sessionsById.get(openItem.entry.sessionId)
    : undefined;

  return (
    <section aria-labelledby="act-title" className="page act">
      <header className="page__head">
        <h1 className="page__title" id="act-title" tabIndex={-1}>
          Activity
          <InfoTip content={ACTIVITY_TIPS.activity} label="Activity" />
        </h1>
        {summary ? (
          <Button className="act__streak" onPress={onSeeCheckIns} size="sm" variant="ghost">
            <StreakIcon streak={summary.streak} />
            {summary.streak} day streak
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
          </Button>
        ) : null}
      </header>

      {status === "loading" ? (
        <div className="act__status">
          <Spinner color="accent" size="lg" />
          <p>Loading your activity…</p>
        </div>
      ) : status === "error" ? (
        <div className="page-empty">
          <Eri pose="oops" size={136} />
          <h2 className="page-empty__title">Couldn&apos;t load your activity</h2>
          <p className="page-empty__text">Something stopped the log from loading.</p>
          <Button onPress={onRetry} size="lg" variant="primary">
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="page-empty">
          <Eri pose="think" size={136} />
          <h2 className="page-empty__title">Nothing here yet</h2>
          <p className="page-empty__text">Everything you do in Dakoro is logged here.</p>
          <Button onPress={onStart} size="lg" variant="primary">
            Start session
          </Button>
        </div>
      ) : (
        <div className="act__list">
          <SegmentedControl
            className="act__filter"
            label="Show"
            onChange={setFilter}
            options={FILTERS}
            value={filter}
          />

          {days.length === 0 ? (
            <EriEmpty
              pose="think"
              title={nextBefore ? `No ${filter} in what's loaded yet` : `No ${filter} yet`}
            >
              {nextBefore
                ? "Show earlier to keep looking through your log."
                : filter === "awards"
                  ? "Awards you earn show up here."
                  : "Nothing of this kind in your log yet."}
            </EriEmpty>
          ) : null}

          {days.map((group) => {
            const label = dayLabel(group.day, today);
            const count = checkInsOn(group.day, summary?.days ?? []);
            return (
              <section aria-label={label} className="act-day" key={group.day}>
                <h2 className="act-day__title">
                  <span
                    aria-label={`${count} completed`}
                    className="act-day__square"
                    data-level={Math.min(count, 3)}
                    role="img"
                  />
                  {label}
                </h2>
                <ul className="rows act-rows">
                  {group.entries.map((row) => (
                    <LogRow
                      key={row.id}
                      onOpen={() => {
                        if (row.opens === "session") setOpenId(row.id);
                        else if (row.opens === "award" && row.awardId) onOpenAward?.(row.awardId);
                      }}
                      row={row}
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          <p className="act__more">
            {nextBefore ? (
              <Button isPending={loadingMore} onPress={onLoadEarlier} variant="secondary">
                Show earlier
              </Button>
            ) : oldest ? (
              <span>That&apos;s everything since {sinceLabel(isoDay(oldest.at, timeZone))}.</span>
            ) : null}
            {loadMoreFailed ? (
              <span className="act__more-error" role="alert">
                Couldn&apos;t load earlier entries. Try again.
              </span>
            ) : null}
          </p>
        </div>
      )}

      <SessionDetail
        buddyAvatar={buddyAvatar}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpenId(undefined);
        }}
        row={openItem}
        session={openSession}
        timeZone={timeZone}
        today={today}
      />
    </section>
  );
}

function StreakIcon({ streak }: { streak: number }) {
  return streak > 0 ? (
    // The same fire as the dashboard's streak jump; it is decorative here.
    <Emoji name="fire" size={18} />
  ) : (
    <HugeiconsIcon icon={Calendar03Icon} size={18} strokeWidth={1.9} />
  );
}

/** One log row. Rows that open something are buttons; the rest are plain. */
function LogRow({ row, onOpen }: { row: ReturnType<typeof rowFor>; onOpen: () => void }) {
  const icon = ROW_ICON[row.kind as keyof typeof ROW_ICON];
  const body = (
    <>
      <span aria-hidden="true" className="rows__icon" data-tone={row.tone}>
        {row.kind === "award" && row.awardId ? (
          <AwardIcon id={row.awardId} size={28} />
        ) : icon ? (
          <HugeiconsIcon icon={icon} size={18} strokeWidth={1.9} />
        ) : null}
      </span>
      <span className="rows__main">
        <strong>{row.title}</strong>
        {row.detail ? <small>{row.detail}</small> : null}
      </span>
      <span className="rows__time">{row.time}</span>
    </>
  );
  if (!row.opens) {
    return (
      <li className="rows__item act-row" data-plain>
        {body}
        <span aria-hidden="true" className="act-row__go" />
      </li>
    );
  }
  return (
    <li>
      <Button className="rows__item act-row" fullWidth onPress={onOpen} variant="ghost">
        {body}
        <span aria-hidden="true" className="act-row__go">
          <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
        </span>
      </Button>
    </li>
  );
}
