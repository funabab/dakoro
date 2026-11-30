import { Button, Modal } from "@heroui/react";
import {
  AWARD_SETS,
  type AwardDefinition,
  type AwardHistory,
  type AwardView,
  TIER_LABEL,
  TIERS,
} from "~/lib/progress";
import { InfoTip } from "../../shared/InfoTip";
import { AwardFigure, AwardMeter } from "./parts";
import { earnedDay, formatDay, nextStep, tierDay, tierNeeds } from "./progress";
import { ACHIEVEMENT_TIPS } from "./tips";

/**
 * One award, opened from its badge (PRD 9.14): the badge at full size, how
 * it is earned, and its history. A tiered award shows the four tiers as a
 * ladder, each with what it needs and the day it was reached; a one-off
 * award shows the day it was earned. Locked awards open too, so what's left
 * to earn can always be read.
 */
export function AwardDetail({
  award,
  view,
  history,
  onOpenChange,
}: {
  /** The award shown; `undefined` keeps the dialog closed. */
  award?: AwardDefinition;
  view?: AwardView;
  history: AwardHistory["items"];
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal isOpen={Boolean(award && view)} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-labelledby="award-title" className="ach-detail">
            <Modal.CloseTrigger />
            {award && view ? <Body award={award} history={history} view={view} /> : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function Body({
  award,
  view,
  history,
}: {
  award: AwardDefinition;
  view: AwardView;
  history: AwardHistory["items"];
}) {
  const step = nextStep(view, award);
  const tier = view.tier;
  const set = AWARD_SETS.find((item) => item.id === award.set)?.label;
  const oneOffDay = earnedDay(history, award.id, null);
  return (
    <>
      <AwardFigure
        def={award}
        locked={!view.earned}
        size={128}
        tier={tier ?? (award.tiers ? "bronze" : "one-off")}
      />
      <p className="ach-detail__set">{set}</p>
      <Modal.Heading className="setup-modal__title" id="award-title">
        {award.title}
        {tier ? <span className="sr-only">, {TIER_LABEL[tier]}</span> : null}
      </Modal.Heading>
      <p className="ach-detail__how">{award.how}</p>
      {award.tiers ? (
        <>
          <p className="ach-detail__label">
            <span className="info-line">
              <span>Tiers</span>
              <InfoTip content={ACHIEVEMENT_TIPS.tiers} label="Tiers" />
            </span>
          </p>
          <ol className="ach-ladder">
            {TIERS.map((name, index) => {
              const on = index < view.rank;
              const day = on ? tierDay(history, award.id, index) : undefined;
              const next = step?.tier === name;
              return (
                <li data-next={next || undefined} data-on={on || undefined} key={name}>
                  <AwardFigure def={award} locked={!on} size={40} tier={name} />
                  <span className="ach-ladder__main">
                    <strong>{TIER_LABEL[name]}</strong>
                    <small>{tierNeeds(award, index)}</small>
                  </span>
                  <span className="ach-ladder__when">
                    {day ? formatDay(day) : next && step ? step.left.replace(/ for .*/, "") : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p className="ach-detail__earned" data-on={Boolean(view.earned) || undefined}>
          {view.earned
            ? oneOffDay
              ? `Earned ${formatDay(oneOffDay)}`
              : "Earned"
            : "Not earned yet"}
        </p>
      )}
      {step ? <AwardMeter step={step} title={award.title} /> : null}
      <Button className="ach-detail__done" fullWidth slot="close" variant="secondary">
        Close
      </Button>
    </>
  );
}
