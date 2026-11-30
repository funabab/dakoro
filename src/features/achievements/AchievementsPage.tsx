import { Button, Chip, Spinner } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import {
  AWARD_SETS,
  AWARDS,
  type AwardDefinition,
  type AwardHistory,
  type AwardView,
  awardById,
} from "~/lib/progress";
import { Eri } from "../../shared/Eri";
import { InfoTip } from "../../shared/InfoTip";
import { AwardDetail } from "./AwardDetail";
import { AwardFigure, AwardMeter, TierPips } from "./parts";
import { countEarned, earnedDay, type NextStep, nextStep, spoken, standing } from "./progress";
import { ACHIEVEMENT_TIPS } from "./tips";

interface TileProps {
  def: AwardDefinition;
  view: AwardView;
  step?: NextStep;
  day?: string;
  fresh: boolean;
  onOpen: (def: AwardDefinition) => void;
}

/** One award on the shelf: the badge, with its name and where it stands under it. */
function Tile({ def, view, step, day, fresh, onOpen }: TileProps) {
  return (
    <Button
      aria-label={spoken(view, def, step, day, fresh)}
      className="ach-tile"
      data-fresh={fresh || undefined}
      onPress={() => onOpen(def)}
      variant="ghost"
    >
      {fresh ? (
        <Chip className="ach-new" color="accent" size="sm" variant="primary">
          New
        </Chip>
      ) : null}
      <AwardFigure
        def={def}
        locked={!view.earned}
        size={88}
        tier={view.tier ?? (def.tiers ? "bronze" : "one-off")}
      />
      <strong className="ach-tile__title">{def.title}</strong>
      {def.tiers ? <TierPips reached={view.rank} /> : null}
      {step ? (
        <AwardMeter step={step} title={def.title} />
      ) : (
        <span className="ach-tile__line">{view.earned ? standing(view, def, day) : def.how}</span>
      )}
    </Button>
  );
}

/**
 * Achievements (PRD 9.14, Appendix B): every award, "Getting started" first,
 * then the other sets in the appendix's order. Earned badges are the approved
 * art in their tier's rim; locked ones are the same badge in grey, with what
 * is left to earn under them and a count where it can be counted. Pressing a
 * badge opens its detail. Awards that just arrived from the celebration
 * carry a "New" chip.
 */
export function AchievementsPage({
  awards,
  history,
  status,
  fresh = [],
  initial,
  onAwardClosed,
  onRetry,
}: {
  awards: readonly AwardView[];
  history: AwardHistory["items"];
  status: "loading" | "ready" | "error";
  /** Awards just earned or upgraded, by id: marked "New". */
  fresh?: readonly string[];
  /** Open on this award's detail (links from the activity log). */
  initial?: string;
  /** The linked detail closed: clear its link from the URL. */
  onAwardClosed?: () => void;
  onRetry: () => void;
}) {
  const [openId, setOpenId] = useState<string | undefined>(initial);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (initial) setOpenId(initial);
  }, [initial]);

  const byId = new Map(awards.map((award) => [award.id, award]));
  const openDef = openId ? awardById(openId) : undefined;
  const openView = openId ? byId.get(openId) : undefined;
  const freshIds = new Set(fresh);

  return (
    <section aria-labelledby="ach-title" className="page ach">
      <header className="page__head">
        <h1 className="page__title" id="ach-title" ref={titleRef} tabIndex={-1}>
          Achievements
          <InfoTip content={ACHIEVEMENT_TIPS.achievements} label="Achievements" />
        </h1>
        {status === "ready" ? (
          <p className="ach__count">
            <strong>{countEarned(awards)}</strong> of {awards.length} earned
          </p>
        ) : null}
      </header>

      {status === "loading" ? (
        <div className="ach__status">
          <Spinner color="accent" size="lg" />
          <p>Loading your awards…</p>
        </div>
      ) : status === "error" ? (
        <div className="page-empty">
          <Eri pose="oops" size={136} />
          <h2 className="page-empty__title">Couldn&apos;t load your awards</h2>
          <p className="page-empty__text">Something stopped the shelf from loading.</p>
          <Button onPress={onRetry} size="lg" variant="primary">
            Try again
          </Button>
        </div>
      ) : (
        AWARD_SETS.map((set) => {
          const defs = AWARDS.filter((award) => award.set === set.id);
          const views = defs.flatMap((def) => {
            const view = byId.get(def.id);
            return view ? [view] : [];
          });
          return (
            <section aria-labelledby={`ach-${set.id}`} className="ach-set" key={set.id}>
              <h2 className="ach-set__title" id={`ach-${set.id}`}>
                {set.label}
                <small>
                  {countEarned(views)} of {views.length}
                </small>
              </h2>
              <ul className="ach-set__items">
                {defs.map((def) => {
                  const view = byId.get(def.id);
                  if (!view) return null;
                  const step = nextStep(view, def);
                  const day = def.tiers
                    ? view.tier
                      ? earnedDay(history, def.id, view.tier)
                      : undefined
                    : earnedDay(history, def.id, null);
                  return (
                    <li key={def.id}>
                      <Tile
                        day={day}
                        def={def}
                        fresh={freshIds.has(def.id)}
                        onOpen={(award) => setOpenId(award.id)}
                        step={step}
                        view={view}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      <AwardDetail
        award={openDef}
        history={history}
        onOpenChange={(isOpen) => {
          if (isOpen) return;
          setOpenId(undefined);
          if (!initial) return;
          onAwardClosed?.();
          // A deep-linked detail has no trigger to return to. Wait out the
          // dialog's 100ms exit, whose focus trap would pull focus back.
          window.setTimeout(() => titleRef.current?.focus(), 150);
        }}
        view={openView}
      />
    </section>
  );
}
