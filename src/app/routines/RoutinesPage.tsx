import { Button } from "@heroui/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Eri } from "../Eri";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { type RoutineActions, RoutineCards, RoutineList } from "./RoutineRows";
import type { RoutineListing } from "./types";

/**
 * The routines page (PRD 9.11): every routine with its next start, the
 * one that is due on top. New routine sits in the page's own heading, and
 * each routine carries its own actions. With no routines the page is Eri
 * and one button.
 */
export function RoutinesPage({
  routines,
  today,
  layout = "list",
  onNew,
  ...actions
}: {
  /** In the order to show them: due first, then by next start. */
  routines: readonly RoutineListing[];
  /** Today, as an ISO date in the user's recorded time zone. */
  today: string;
  /** The two layouts shown to the owner: rows (A) or cards (B). */
  layout?: "list" | "cards";
  onNew?: () => void;
} & RoutineActions) {
  const empty = routines.length === 0;
  return (
    <section aria-labelledby="routines-title" className="page">
      <header className="page__head">
        <h1 className="page__title" id="routines-title">
          Routines
          <InfoTip about="Routines">{TIPS.routines}</InfoTip>
        </h1>
        {empty ? null : (
          <Button isDisabled={actions.offline} onPress={onNew} variant="primary">
            <HugeiconsIcon icon={Add01Icon} size={18} strokeWidth={2.2} />
            New routine
          </Button>
        )}
      </header>
      {empty ? (
        <div className="page-empty">
          <Eri pose="sleep" size={136} />
          <h2 className="page-empty__title">No routines yet</h2>
          <p className="page-empty__text">A routine is a session on a schedule.</p>
          <Button isDisabled={actions.offline} onPress={onNew} size="lg" variant="primary">
            <HugeiconsIcon icon={Add01Icon} size={20} strokeWidth={2.2} />
            New routine
          </Button>
        </div>
      ) : layout === "cards" ? (
        <RoutineCards routines={routines} today={today} {...actions} />
      ) : (
        <RoutineList routines={routines} {...actions} />
      )}
    </section>
  );
}
