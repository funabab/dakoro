import { Button } from "@heroui/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { RoutineListing } from "~/lib/routines/api";
import { Eri } from "../../shared/Eri";
import { InfoTip } from "../../shared/InfoTip";
import type { RoutineActions } from "./RoutineRows";
import { RoutineList } from "./RoutineRows";
import { routineRow, sortRows } from "./rows";
import { ROUTINE_TIPS } from "./tips";

export interface RoutinesPageProps extends RoutineActions {
  status: "loading" | "ready" | "error";
  listings: readonly RoutineListing[];
  /** The trusted clock's now, in milliseconds. */
  now: number;
  /** What to say when the list couldn't be read. */
  error?: string | null;
  /** A skip or a calendar action failed. */
  actionError?: string | null;
  onNew?: () => void;
  onRetry?: () => void;
}

/**
 * The routines page (PRD 9.11): every routine with its next start, the one
 * that is due on top. New routine sits in the page's own heading, and each
 * routine carries its own actions. With no routines the page is Eri and one
 * button; while loading and when a read fails it says which, never an empty
 * page that isn't true.
 */
export function RoutinesPage({
  status,
  listings,
  now,
  error,
  actionError,
  onNew,
  onRetry,
  ...actions
}: RoutinesPageProps) {
  const rows = sortRows(listings.map((listing) => routineRow(listing, now)));
  const empty = status === "ready" && rows.length === 0;
  const failed = status === "error" && rows.length === 0;

  return (
    <section aria-labelledby="routines-title" className="page">
      <header className="page__head">
        <h1 className="page__title" id="routines-title" tabIndex={-1}>
          <span className="info-line">
            <span>Routines</span>
            <InfoTip content={ROUTINE_TIPS.routines} label="Routines" />
          </span>
        </h1>
        {status === "ready" && rows.length > 0 ? (
          <Button isDisabled={actions.offline} onPress={onNew} variant="primary">
            <HugeiconsIcon icon={Add01Icon} size={18} strokeWidth={2.2} />
            New routine
          </Button>
        ) : null}
      </header>

      {/*
        Always rendered: the note keeps its line (or its two lines on a
        phone) whether the app is online or not, so going offline never
        pushes the rows down. Hidden from view and from assistive tech
        while there is nothing to say.
      */}
      <p
        aria-hidden={actions.offline ? undefined : true}
        className="routine-note"
        data-reserved={actions.offline ? undefined : true}
        role={actions.offline ? "status" : undefined}
      >
        You're offline. Joining, skipping, creating and editing wait until you're back online.
      </p>

      {failed ? (
        <div className="page-empty">
          <Eri pose="oops" size={136} />
          <h2 className="page-empty__title">Couldn't load your routines</h2>
          <p className="page-empty__text">{error ?? "Check your connection and try again."}</p>
          <Button onPress={onRetry} variant="primary">
            Try again
          </Button>
        </div>
      ) : empty ? (
        <div className="page-empty">
          <Eri pose="sleep" size={136} />
          <h2 className="page-empty__title">No routines yet</h2>
          <p className="page-empty__text">A routine is a session on a schedule.</p>
          <Button isDisabled={actions.offline} onPress={onNew} size="lg" variant="primary">
            <HugeiconsIcon icon={Add01Icon} size={20} strokeWidth={2.2} />
            New routine
          </Button>
        </div>
      ) : null}

      {status === "loading" ? (
        <p className="routine-note" role="status">
          Getting your routines…
        </p>
      ) : null}

      {status === "error" && rows.length > 0 ? (
        <p className="routine-note routine-note--error" role="alert">
          {error ?? "Couldn't refresh your routines."}{" "}
          <Button onPress={onRetry} size="sm" variant="ghost">
            Try again
          </Button>
        </p>
      ) : null}

      {actionError ? (
        <p className="routine-note routine-note--error" role="alert">
          {actionError}
        </p>
      ) : null}

      {rows.length > 0 ? <RoutineList rows={rows} {...actions} /> : null}
    </section>
  );
}
