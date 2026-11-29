import { Button, CloseButton } from "@heroui/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type Award, AwardBadge, type AwardTier } from "./AwardBadge";

/** An award the user just earned, with the fact that earned it. */
export type EarnedAward = Award & {
  /** What earned it, in a few words: "7 days in a row". */
  detail: string;
};

const TIER_LABEL: Record<AwardTier, string> = {
  "one-off": "",
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  diamond: "Diamond",
};

/** Badges drawn before the rest become a count. */
const SHOWN = 3;

function nameOf(award: EarnedAward) {
  const tier = TIER_LABEL[award.tier];
  return tier ? `${award.title}, ${tier}` : award.title;
}

/**
 * Awards earned outside a session, celebrated on the dashboard when the
 * app opens (PRD 9.3): a check-in streak, a routine award. One card for
 * all of them, pinned to the bottom middle of the window, clear of the
 * composer above it and of the Join buttons at the right edge, so it never
 * covers or pushes them and nothing on the page moves when it
 * comes or goes. It is not a dialog: it takes no focus and blocks
 * nothing. It stays until the user dismisses it or goes to see the
 * awards, because a celebration that leaves by itself can be missed.
 * When it is dismissed the host moves focus to the composer, so keyboard
 * focus is never left on nothing.
 *
 * One award shows its badge, name and what earned it. Several show up to
 * three badges fanned out, a count, and the names. The badges pop in one
 * after another; with reduced motion the card simply appears.
 */
export function AwardMoment({
  awards,
  onSee,
  onDismiss,
}: {
  awards: readonly EarnedAward[];
  onSee?: () => void;
  onDismiss?: () => void;
}) {
  const first = awards[0];
  if (!first) return null;
  const many = awards.length > 1;
  const extra = awards.length - SHOWN;
  return (
    <aside aria-label={many ? "New awards" : "New award"} className="award-moment" role="status">
      <div className="award-moment__badges" data-count={Math.min(awards.length, SHOWN)}>
        {awards.slice(0, SHOWN).map((award) => (
          <AwardBadge award={award} key={award.title} size={many ? 52 : 64} />
        ))}
        {extra > 0 ? (
          <span aria-hidden="true" className="award-moment__extra">
            +{extra}
          </span>
        ) : null}
      </div>
      <div className="award-moment__copy">
        {many ? null : <p className="app-eyebrow">new award</p>}
        <p className="award-moment__title">
          {many ? `${awards.length} new awards` : nameOf(first)}
        </p>
        <p className="award-moment__detail">
          {many ? awards.map(nameOf).join(" · ") : first.detail}
        </p>
      </div>
      <Button
        aria-label={many ? "See the new awards" : "See the new award"}
        className="award-moment__see"
        onPress={onSee}
        size="sm"
        variant="secondary"
      >
        See
        <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
      </Button>
      <CloseButton aria-label="Dismiss" className="award-moment__close" onPress={onDismiss} />
    </aside>
  );
}
