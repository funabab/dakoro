import { Button, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { Eri } from "../../shared/Eri";
import { InfoTip } from "../../shared/InfoTip";
import type { Occurrence } from "./types";
import { Waiting } from "./Waiting";

const DAY_MS = 86_400_000;
const utc = { timeZone: "UTC" } as const;
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", ...utc });
const TITLE = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  ...utc,
});
const FULL = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  ...utc,
});

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Upcoming routine occurrences (PRD 9.11), as a day view: the date, a
 * strip of seven days starting today, and one full-width row per
 * occurrence. Join shows from the start time until the join window
 * closes; Skip only before the start. Both need trusted time, so they
 * pause offline (PRD 9.18).
 */
export function Upcoming({
  upcoming,
  today,
  offline = false,
  locked = false,
  status = "ready",
  weeks = 4,
  skipping,
  error,
  onJoin,
  onSkip,
  onRetry,
  onNewRoutine,
}: {
  upcoming: readonly Occurrence[];
  /** The first read is running, or it failed (PRD 9.3). */
  status?: "loading" | "ready" | "error";
  /** How many weeks of occurrences were loaded; the strip pages no further. */
  weeks?: number;
  /** The occurrence whose skip is being recorded. */
  skipping?: string;
  /** A join or a skip was refused. */
  error?: string | null;
  /** Today, as an ISO date in the user's recorded time zone. */
  today: string;
  offline?: boolean;
  /** A session is in progress: nothing can be joined. */
  locked?: boolean;
  onJoin?: (occurrence: Occurrence) => void;
  onSkip?: (occurrence: Occurrence) => void;
  onRetry?: () => void;
  onNewRoutine?: () => void;
}) {
  const [week, setWeek] = useState(0);
  const [day, setDay] = useState(today);
  const first = new Date(`${today}T00:00:00Z`).getTime() + week * 7 * DAY_MS;
  const days = Array.from({ length: 7 }, (_, index) => new Date(first + index * DAY_MS));
  const selected = new Date(`${day}T00:00:00Z`);
  const rows = upcoming.filter((item) => item.day === day);
  const busy = new Set(upcoming.map((item) => item.day));

  function move(by: number) {
    setWeek(week + by);
    setDay(isoDay(new Date(first + by * 7 * DAY_MS)));
  }

  return (
    <section aria-labelledby="up-title" className="up" id="upcoming">
      <header className="up__head">
        <h2 className="up__title" id="up-title">
          <HugeiconsIcon aria-hidden="true" icon={Calendar03Icon} size={22} strokeWidth={1.9} />
          <span className="sr-only">Upcoming sessions, </span>
          <span className="info-line">
            <span>{TITLE.format(selected)}</span>
            <InfoTip
              content={{
                text: "Your routines' next sessions. Join opens from the start time until 10 minutes after; skip before it starts.",
              }}
              label="Upcoming"
            />
          </span>
        </h2>
        {status === "ready" && upcoming.length > 0 ? (
          <div className="up__week">
            <Button
              aria-label="Earlier days"
              isDisabled={week === 0}
              isIconOnly
              onPress={() => move(-1)}
              size="sm"
              variant="ghost"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
            </Button>
            <ToggleButtonGroup
              aria-label="Day"
              className="up__days"
              disallowEmptySelection
              onSelectionChange={(keys) => {
                const next = [...keys][0];
                if (next) setDay(String(next));
              }}
              selectedKeys={[day]}
              selectionMode="single"
            >
              {days.map((date) => {
                const iso = isoDay(date);
                return (
                  <ToggleButton
                    aria-label={`${FULL.format(date)}${busy.has(iso) ? ", has sessions" : ""}`}
                    className="up__day"
                    data-busy={busy.has(iso) || undefined}
                    data-today={iso === today || undefined}
                    id={iso}
                    key={iso}
                    variant="ghost"
                  >
                    <small>{WEEKDAY.format(date)}</small>
                    <strong>{date.getUTCDate()}</strong>
                  </ToggleButton>
                );
              })}
            </ToggleButtonGroup>
            <Button
              aria-label="Later days"
              isDisabled={week >= weeks - 1}
              isIconOnly
              onPress={() => move(1)}
              size="sm"
              variant="ghost"
            >
              <HugeiconsIcon icon={ArrowRight01Icon} size={18} strokeWidth={2} />
            </Button>
          </div>
        ) : null}
      </header>
      {status === "loading" ? (
        <Waiting className="up-row up-row--empty" label="Getting your routines…">
          <NoRoutines />
        </Waiting>
      ) : status === "error" ? (
        <div className="up-row up-row--empty" role="alert">
          <Eri flip pose="oops" size={72} />
          <p className="up-row__main">
            <strong>Couldn&apos;t load your routines</strong>
            <span>Check your connection and try again.</span>
          </p>
          <Button onPress={onRetry} variant="secondary">
            Try again
          </Button>
        </div>
      ) : upcoming.length === 0 ? (
        <div className="up-row up-row--empty">
          <NoRoutines onNewRoutine={onNewRoutine} />
        </div>
      ) : (
        <ul className="up__rows">
          {rows.map((item) => (
            <li className="up-row" data-due={item.due || undefined} key={item.id}>
              <p className="up-row__main">
                <span>
                  {item.due ? (
                    <b>Now · {item.closesIn} min left</b>
                  ) : (
                    <b>
                      {item.start} – {item.end}
                    </b>
                  )}
                  <i aria-hidden="true">{"\u00A0· "}</i>
                  {item.setup}
                </span>
                <strong>{item.name}</strong>
              </p>
              {item.due ? (
                <Button
                  aria-label={`Join ${item.name}`}
                  isDisabled={offline || locked}
                  onPress={() => onJoin?.(item)}
                  variant="primary"
                >
                  Join
                </Button>
              ) : (
                <Button
                  aria-label={`Skip ${item.name}, ${item.start}`}
                  isDisabled={offline || skipping !== undefined}
                  isPending={skipping === item.id}
                  onPress={() => onSkip?.(item)}
                  variant="ghost"
                >
                  Skip
                </Button>
              )}
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="up-row up-row--quiet">
              <p className="up-row__main">
                <span>Nothing scheduled</span>
              </p>
            </li>
          ) : null}
          {error ? (
            <li className="up__error" role="alert">
              {error}
            </li>
          ) : null}
          <li>
            <Button className="up__add" onPress={onNewRoutine} size="sm" variant="ghost">
              <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2.2} />
              New routine
            </Button>
          </li>
        </ul>
      )}
    </section>
  );
}

/** A first visit: Eri, what a routine is, and the one button. */
function NoRoutines({ onNewRoutine }: { onNewRoutine?: () => void }) {
  return (
    <>
      <Eri flip pose="point" size={72} />
      <p className="up-row__main">
        <strong>No routines yet</strong>
        <span>A routine is a session on a schedule.</span>
      </p>
      <Button onPress={onNewRoutine} variant="secondary">
        <HugeiconsIcon icon={Add01Icon} size={18} strokeWidth={2.2} />
        New routine
      </Button>
    </>
  );
}
