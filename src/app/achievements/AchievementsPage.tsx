import { Button, Chip } from "@heroui/react";
import { useState } from "react";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { AwardDetail } from "./AwardDetail";
import { AWARD_SETS, AWARDS, type AwardDef, awardById, TIER_LABEL } from "./catalog";
import { AwardFigure, AwardMeter, TierPips } from "./parts";
import {
  type AwardState,
  type AwardStates,
  countEarned,
  formatDay,
  isEarned,
  nextStep,
  tierOf,
} from "./progress";

export type AchievementsLayout = "shelf" | "list";

/** The one quiet line under a title: where the award stands. */
function standing(def: AwardDef, state: AwardState | undefined) {
  if (def.tiers) {
    const tier = tierOf(state);
    if (!tier) return "Not earned yet";
    return nextStep(def, state) ? TIER_LABEL[tier] : "Diamond, the top tier";
  }
  return state?.earned ? `Earned ${formatDay(state.earned)}` : "Not earned yet";
}

/** What a screen reader hears for one award. */
function spoken(def: AwardDef, state: AwardState | undefined, fresh: boolean) {
  const step = nextStep(def, state);
  return [fresh ? "New" : "", def.title, standing(def, state), step?.label ?? ""]
    .filter(Boolean)
    .join(", ");
}

interface ItemProps {
  def: AwardDef;
  state?: AwardState;
  fresh: boolean;
  onOpen: (def: AwardDef) => void;
}

/** Layout A: the badge is the thing, with its name and where it stands under it. */
function Tile({ def, state, fresh, onOpen }: ItemProps) {
  const step = nextStep(def, state);
  const earned = isEarned(def, state);
  return (
    <Button
      aria-label={spoken(def, state, fresh)}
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
      <AwardFigure def={def} size={88} state={state} />
      <strong className="ach-tile__title">{def.title}</strong>
      {def.tiers ? <TierPips reached={state?.reached?.length ?? 0} /> : null}
      {step ? (
        <AwardMeter step={step} title={def.title} />
      ) : (
        <span className="ach-tile__line">{earned ? standing(def, state) : def.how}</span>
      )}
    </Button>
  );
}

/** Layout B: one row per award, with how to earn it always in view. */
function Row({ def, state, fresh, onOpen }: ItemProps) {
  const step = nextStep(def, state);
  return (
    <Button
      aria-label={spoken(def, state, fresh)}
      className="ach-row"
      data-fresh={fresh || undefined}
      fullWidth
      onPress={() => onOpen(def)}
      variant="ghost"
    >
      <AwardFigure def={def} size={64} state={state} />
      <span className="ach-row__main">
        <strong>
          {def.title}
          {fresh ? (
            <Chip className="ach-new" color="accent" size="sm" variant="primary">
              New
            </Chip>
          ) : null}
        </strong>
        <small>{def.how}</small>
      </span>
      <span className="ach-row__state">
        {def.tiers ? <TierPips reached={state?.reached?.length ?? 0} /> : null}
        {step ? (
          <AwardMeter step={step} title={def.title} />
        ) : (
          <span className="ach-tile__line">{standing(def, state)}</span>
        )}
      </span>
    </Button>
  );
}

/**
 * Achievements (PRD 9.14, Appendix B): every award, "Getting started"
 * first, then the other sets in the appendix's order. Earned badges are
 * drawn in their tier's rim; locked ones are the same badge in grey, with
 * what's left to earn under them and a count where it can be counted.
 * Pressing a badge opens its detail. Awards that just arrived from the
 * celebration card carry a "New" chip.
 */
export function AchievementsPage({
  states,
  layout = "shelf",
  fresh = [],
  initial,
}: {
  states: AwardStates;
  layout?: AchievementsLayout;
  /** Awards just earned or upgraded, by id: marked "New". */
  fresh?: readonly string[];
  /** Open on this award's detail (previews, and links from the activity log). */
  initial?: string;
}) {
  const [open, setOpen] = useState<AwardDef | undefined>(initial ? awardById(initial) : undefined);
  const Item = layout === "list" ? Row : Tile;
  return (
    <section aria-labelledby="ach-title" className="page ach" data-layout={layout}>
      <header className="page__head">
        <h1 className="page__title" id="ach-title">
          Achievements
          <InfoTip about="Achievements">{TIPS.achievements}</InfoTip>
        </h1>
        <p className="ach__count">
          <strong>{countEarned(AWARDS, states)}</strong> of {AWARDS.length} earned
        </p>
      </header>
      {AWARD_SETS.map((set) => {
        const awards = AWARDS.filter((award) => award.set === set.id);
        return (
          <section aria-labelledby={`ach-${set.id}`} className="ach-set" key={set.id}>
            <h2 className="ach-set__title" id={`ach-${set.id}`}>
              {set.label}
              <small>
                {countEarned(awards, states)} of {awards.length}
              </small>
            </h2>
            <ul className="ach-set__items">
              {awards.map((def) => (
                <li key={def.id}>
                  <Item
                    def={def}
                    fresh={fresh.includes(def.id)}
                    onOpen={setOpen}
                    state={states[def.id]}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <AwardDetail
        award={open}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(undefined);
        }}
        state={open ? states[open.id] : undefined}
      />
    </section>
  );
}
