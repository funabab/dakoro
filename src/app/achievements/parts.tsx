import "../awards/award-badge.css";
import { Label, ProgressBar } from "@heroui/react";
import { AwardBadge, type AwardTier } from "../awards/AwardBadge";
import { type AwardDef, TIER_LABEL, TIERS } from "./catalog";
import { type AwardState, badgeTier, isEarned, type NextStep } from "./progress";

/**
 * One badge: the approved stand-in (`AwardBadge`, PRD B.10) with the
 * set's calm centre colour, and the locked look: the same badge in flat
 * grey at low contrast. `tier` draws a given tier's rim, for the ladder.
 */
export function AwardFigure({
  def,
  state,
  size,
  tier,
  locked,
}: {
  def: AwardDef;
  state?: AwardState;
  size: number;
  tier?: AwardTier;
  locked?: boolean;
}) {
  return (
    <span
      className="ach-figure"
      data-locked={(locked ?? !isEarned(def, state)) || undefined}
      data-set={def.set}
    >
      <AwardBadge
        award={{ title: def.title, icon: def.icon, tier: tier ?? badgeTier(def, state) }}
        size={size}
      />
    </span>
  );
}

/** Four dots, one per tier, filled with the tier's rim colour once reached. */
export function TierPips({ reached }: { reached: number }) {
  const label =
    reached === 0 ? "No tier yet" : `${TIER_LABEL[TIERS[Math.min(reached, 4) - 1] ?? "bronze"]}`;
  return (
    <span aria-label={label} className="ach-pips" role="img">
      {TIERS.map((tier, index) => (
        <span data-on={index < reached || undefined} data-tier={tier} key={tier} />
      ))}
    </span>
  );
}

/** How far along the next tier or step is: a HeroUI ProgressBar with its count. */
export function AwardMeter({ step, title }: { step: NextStep; title: string }) {
  return (
    <ProgressBar
      aria-label={`${title}: ${step.label}`}
      className="ach-meter"
      size="sm"
      value={Math.round(step.fraction * 100)}
      valueLabel={step.label}
    >
      <Label className="sr-only">{title}</Label>
      <ProgressBar.Track>
        <ProgressBar.Fill />
      </ProgressBar.Track>
      <ProgressBar.Output className="ach-meter__count">{step.label}</ProgressBar.Output>
    </ProgressBar>
  );
}
