import { Label, ProgressBar } from "@heroui/react";
import { type AwardDefinition, TIER_LABEL, TIERS } from "~/lib/progress";
import { AwardImage } from "./Badge";
import type { NextStep } from "./progress";

/**
 * One badge from the approved art, with the locked look: the same image in
 * flat grey at low contrast. `tier` draws a given tier for the ladder.
 */
export function AwardFigure({
  def,
  tier,
  size,
  locked,
}: {
  def: AwardDefinition;
  tier: "one-off" | "bronze" | "silver" | "gold" | "diamond";
  size: number;
  locked?: boolean;
}) {
  return <AwardImage id={def.id} locked={locked} size={size} tier={tier} />;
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
