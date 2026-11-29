import { Button, Card } from "@heroui/react";
import { Add01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, useSyncExternalStore } from "react";
import { Emoji } from "../../design-system/Emoji";
import type { BuddyAvatarChoice } from "../buddy/avatar";
import { EriEmpty } from "../dashboard/EriEmpty";
import { StreakCard } from "../dashboard/StreakCard";
import { Eri } from "../Eri";
import { InfoTip } from "../shell/InfoTip";
import { SegmentedControl } from "../shell/SegmentedControl";
import { TIPS } from "../shell/tips";
import {
  checkInsOn,
  dayLabel,
  FILTERS,
  type Filter,
  groupByDay,
  type LogEntry,
  matches,
  rowText,
} from "./log";
import { SessionDetail, SessionFacts } from "./SessionDetail";

export type ActivityLayout = "log" | "split";

type SessionEntry = Extract<LogEntry, { kind: "session" | "extended" }>;

function isSession(entry: LogEntry | undefined): entry is SessionEntry {
  return entry?.kind === "session" || entry?.kind === "extended";
}

const WIDE = "(min-width: 1081px)";

/** Whether the side panel fits; tests have no `matchMedia` and count as narrow. */
function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * The activity log (PRD 9.12): everything the user has done, newest
 * first, grouped by day in their recorded time zone, with a filter by
 * kind. Rows are the dashboard's recent activity rows. A session's row
 * opens its record; an award's row opens the award.
 *
 * Two layouts. "log" is one column: the streak links to the check-in
 * graph on the dashboard, each day carries its own check-in square, and a
 * session opens in a small dialog. "split" keeps the graph and the open
 * session beside the list on wide screens.
 *
 * Long logs are shown a page at a time. Earlier entries are added below
 * what is on screen, so nothing above moves.
 */
export function ActivityPage({
  entries,
  today,
  streak,
  doneToday,
  checkIns,
  buddyAvatar,
  layout = "log",
  pageSize = 40,
  since,
  initialFilter = "all",
  initialOpen,
  onStart,
  onSeeCheckIns,
  onOpenAward,
}: {
  /** The whole log loaded so far, newest first. */
  entries: readonly LogEntry[];
  today: string;
  streak: number;
  doneToday: boolean;
  /** Completed sessions per day, oldest first, ending today. */
  checkIns: readonly number[];
  buddyAvatar: BuddyAvatarChoice;
  layout?: ActivityLayout;
  pageSize?: number;
  /** When the log began, said at its end: "2 September 2026". */
  since?: string;
  initialFilter?: Filter;
  /** Open on this entry's record (previews). */
  initialOpen?: string;
  onStart?: () => void;
  onSeeCheckIns?: () => void;
  onOpenAward?: (award: string) => void;
}) {
  const wide = useWide();
  const split = layout === "split";
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [shown, setShown] = useState(pageSize);
  const start = entries.find((entry) => entry.id === initialOpen);
  const [open, setOpen] = useState<SessionEntry | undefined>(isSession(start) ? start : undefined);

  const matching = entries.filter((entry) => matches(entry, filter));
  const days = groupByDay(matching.slice(0, shown));
  // The side panel is never empty: it starts on the newest session.
  const inPanel = split && wide;
  const selected = inPanel ? (open ?? entries.find(isSession)) : undefined;

  if (entries.length === 0) {
    return (
      <section aria-labelledby="act-title" className="page act">
        <header className="page__head">
          <h1 className="page__title" id="act-title">
            Activity
          </h1>
        </header>
        <div className="page-empty">
          <Eri pose="think" size={136} />
          <h2 className="page-empty__title">Nothing here yet</h2>
          <p className="page-empty__text">Everything you do in Dakoro is logged here.</p>
          <Button onPress={onStart} size="lg" variant="primary">
            <HugeiconsIcon icon={Add01Icon} size={20} strokeWidth={2.2} />
            Start session
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="act-title" className="page act" data-layout={layout}>
      <header className="page__head">
        <h1 className="page__title" id="act-title">
          Activity
          <InfoTip about="Activity">{TIPS.activity}</InfoTip>
        </h1>
        {split ? null : (
          <Button className="act__streak" onPress={onSeeCheckIns} size="sm" variant="ghost">
            <Emoji name="fire" size={18} />
            {streak} day streak
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
          </Button>
        )}
      </header>

      <div className="act__cols">
        <div className="act__list">
          <SegmentedControl
            className="act__filter"
            label="Show"
            onChange={(next) => {
              setFilter(next);
              setShown(pageSize);
            }}
            options={FILTERS}
            value={filter}
          />

          {days.length === 0 ? (
            <EriEmpty pose="think" title={`No ${filter} yet`}>
              {filter === "awards"
                ? "Awards you earn show up here."
                : "Nothing of this kind in your log yet."}
            </EriEmpty>
          ) : null}

          {days.map((group) => {
            const label = dayLabel(group.day, today);
            const count = checkInsOn(group.day, today, checkIns);
            return (
              <section aria-label={label} className="act-day" key={group.day}>
                <h2 className="act-day__title">
                  {split ? null : (
                    <span
                      aria-label={`${count} completed`}
                      className="act-day__square"
                      data-level={Math.min(count, 3)}
                      role="img"
                    />
                  )}
                  {label}
                </h2>
                <ul className="rows act-rows">
                  {group.entries.map((entry) => (
                    <LogRow
                      entry={entry}
                      key={entry.id}
                      onOpen={() => {
                        if (isSession(entry)) setOpen(entry);
                        else if (entry.kind === "award") onOpenAward?.(entry.award);
                      }}
                      selected={selected?.id === entry.id}
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          <p className="act__more">
            {matching.length > shown ? (
              <Button onPress={() => setShown(shown + pageSize)} variant="secondary">
                Show earlier
              </Button>
            ) : days.length > 0 && since ? (
              <span>That's everything since {since}.</span>
            ) : null}
          </p>
        </div>

        {split ? (
          <aside aria-label="Check-ins and session" className="act__side">
            <StreakCard checkIns={checkIns} doneToday={doneToday} streak={streak} today={today} />
            {selected ? (
              <Card aria-live="polite" className="act-panel">
                <Card.Content>
                  <SessionFacts
                    buddyAvatar={buddyAvatar}
                    entry={selected}
                    headingId="session-panel-title"
                    today={today}
                  />
                </Card.Content>
              </Card>
            ) : null}
          </aside>
        ) : null}
      </div>

      <SessionDetail
        buddyAvatar={buddyAvatar}
        entry={inPanel ? undefined : open}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(undefined);
        }}
        today={today}
      />
    </section>
  );
}

/** One log row. Sessions and awards open something, so they are buttons. */
function LogRow({
  entry,
  selected,
  onOpen,
}: {
  entry: LogEntry;
  selected: boolean;
  onOpen: () => void;
}) {
  const row = rowText(entry);
  const body = (
    <>
      <span aria-hidden="true" className="rows__icon" data-tone={row.tone}>
        <HugeiconsIcon icon={row.icon} size={18} strokeWidth={1.9} />
      </span>
      <span className="rows__main">
        <strong>{row.title}</strong>
        {row.detail ? <small>{row.detail}</small> : null}
      </span>
      <span className="rows__time">{entry.time}</span>
    </>
  );
  const opens = isSession(entry) || entry.kind === "award";
  if (!opens) {
    return (
      <li className="rows__item act-row" data-plain>
        {body}
        <span aria-hidden="true" className="act-row__go" />
      </li>
    );
  }
  return (
    <li>
      <Button
        aria-current={selected ? "true" : undefined}
        className="rows__item act-row"
        fullWidth
        onPress={onOpen}
        variant="ghost"
      >
        {body}
        <span aria-hidden="true" className="act-row__go">
          <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
        </span>
      </Button>
    </li>
  );
}
