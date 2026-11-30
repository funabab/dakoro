import { Button, Card } from "@heroui/react";
import { Emoji } from "../../shared/Emoji";
import { InfoTip } from "../../shared/InfoTip";
import { EriEmpty } from "./EriEmpty";
import { Waiting } from "./Waiting";

const WEEKS = 20;
const DAY_MS = 86_400_000;

/** Monday-first weekday index (0 to 6) of a UTC date. */
function weekday(date: Date) {
  return (date.getUTCDay() + 6) % 7;
}

/**
 * Lays the daily counts out as whole weeks ending in today's week, with a
 * month label over each week that starts a new month.
 */
function layout(checkIns: readonly number[], todayIso: string) {
  const today = new Date(`${todayIso}T00:00:00Z`);
  const lastCell = WEEKS * 7 - (6 - weekday(today)) - 1;
  const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
  const cells = Array.from({ length: WEEKS * 7 }, (_, index) => {
    const daysAgo = lastCell - index;
    const date = new Date(today.getTime() - daysAgo * DAY_MS);
    const count = daysAgo < 0 ? null : (checkIns[checkIns.length - 1 - daysAgo] ?? 0);
    return { key: date.toISOString().slice(0, 10), date, count, today: daysAgo === 0 };
  });
  const months = Array.from({ length: WEEKS }, (_, week) => {
    const first = cells[week * 7]?.date;
    const before = cells[(week - 1) * 7]?.date;
    if (!first || (before && before.getUTCMonth() === first.getUTCMonth())) return "";
    return month.format(first);
  });
  // A partial first month would crowd the next label: keep the later one.
  const spaced = months.map((label, week) => (months[week + 1] || months[week + 2] ? "" : label));
  return { cells, months: spaced };
}

/**
 * Streak and the check-in graph (PRD 9.13): one square per day, darker for
 * more completed sessions. Only completed sessions ever appear.
 */
export function StreakCard({
  streak,
  doneToday,
  checkIns,
  today,
  status = "ready",
  onRetry,
}: {
  /** The first read is running, or it failed (PRD 9.3). */
  status?: "loading" | "ready" | "error";
  onRetry?: () => void;
  streak: number;
  doneToday: boolean;
  checkIns: readonly number[];
  today: string;
}) {
  const { cells, months } = layout(checkIns, today);
  const sessions = checkIns.reduce((sum, count) => sum + count, 0);
  const days = checkIns.filter((count) => count > 0).length;
  const empty = sessions === 0;
  const settled = status === "ready";
  return (
    <Card className="dash-streak" id="check-ins" tabIndex={-1}>
      <Card.Header className="dash-card__head">
        <Card.Title>
          <span className="info-line">
            <span>Check-ins</span>
            <InfoTip
              content={{
                text: "One square per day. Darker squares mean more completed sessions. Only completed sessions count toward your streak.",
              }}
              label="Check-ins"
            />
          </span>
        </Card.Title>
        {empty || !settled ? null : (
          <p className="dash-streak__count">
            <Emoji name="fire" size={24} />
            <strong>{streak}</strong> day streak
          </p>
        )}
      </Card.Header>
      <Card.Content>
        {status === "loading" ? (
          <Waiting label="Getting your check-ins…">
            <FirstSquare />
          </Waiting>
        ) : status === "error" ? (
          <div role="alert">
            <EriEmpty
              action={
                <Button onPress={onRetry} size="sm" variant="secondary">
                  Try again
                </Button>
              }
              pose="oops"
              title="Couldn't load your check-ins"
            >
              Check your connection and try again.
            </EriEmpty>
          </div>
        ) : empty ? (
          <FirstSquare />
        ) : (
          <p className="dash-streak__hint">
            {doneToday
              ? "Today's done. See you tomorrow."
              : "No session yet today. One keeps it going."}
          </p>
        )}
        <div
          aria-label={
            !settled
              ? "Check-in graph"
              : empty
                ? `Check-in graph for the last ${WEEKS} weeks: no completed sessions yet.`
                : `Check-in graph for the last ${WEEKS} weeks: ${sessions} completed sessions on ${days} days.`
          }
          className="graph"
          role="img"
        >
          <div aria-hidden="true" className="graph__months">
            {months.map((label, week) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed week columns
              <span key={week}>{label}</span>
            ))}
          </div>
          <div aria-hidden="true" className="graph__days">
            {cells.map((cell) => (
              <span
                data-future={cell.count === null || undefined}
                data-level={Math.min(cell.count ?? 0, 3)}
                data-today={cell.today || undefined}
                key={cell.key}
              />
            ))}
          </div>
          <p aria-hidden="true" className="graph__legend">
            Fewer
            <span data-level="0" />
            <span data-level="1" />
            <span data-level="2" />
            <span data-level="3" />
            More
          </p>
        </div>
      </Card.Content>
    </Card>
  );
}

function FirstSquare() {
  return (
    <EriEmpty pose="sleep" title="Your first square is waiting">
      Finish a session and today lights up.
    </EriEmpty>
  );
}
