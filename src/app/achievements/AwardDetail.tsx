import { Button, Modal } from "@heroui/react";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { AWARD_SETS, type AwardDef, TIER_LABEL, TIERS } from "./catalog";
import { AwardFigure, AwardMeter } from "./parts";
import { type AwardState, formatDay, nextStep, tierNeeds, tierOf } from "./progress";

/**
 * One award, opened from its badge (PRD 9.14): the badge at full size,
 * how it is earned, and its history. A tiered award shows the four tiers
 * as a ladder, each with what it needs and the day it was reached; a
 * one-off award shows the day it was earned. Locked awards open too, so
 * what's left to earn can always be read.
 */
export function AwardDetail({
  award,
  state,
  onOpenChange,
}: {
  /** The award shown; `undefined` keeps the dialog closed. */
  award?: AwardDef;
  state?: AwardState;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal isOpen={Boolean(award)} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-labelledby="award-title" className="ach-detail">
            <Modal.CloseTrigger />
            {award ? <Body award={award} state={state} /> : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function Body({ award, state }: { award: AwardDef; state?: AwardState }) {
  const step = nextStep(award, state);
  const tier = tierOf(state);
  const set = AWARD_SETS.find((item) => item.id === award.set)?.label;
  return (
    <>
      <AwardFigure def={award} size={120} state={state} />
      <p className="ach-detail__set">{set}</p>
      <Modal.Heading className="setup-modal__title" id="award-title">
        {award.title}
        {tier ? <span className="sr-only">, {TIER_LABEL[tier]}</span> : null}
      </Modal.Heading>
      <p className="ach-detail__how">{award.how}</p>
      {award.tiers ? (
        <>
          <p className="ach-detail__label">
            Tiers
            <InfoTip about="Tiers">{TIPS.tiers}</InfoTip>
          </p>
          <ol className="ach-ladder">
            {TIERS.map((name, index) => {
              const on = state?.reached?.[index];
              const next = step?.tier === name;
              return (
                <li data-next={next || undefined} data-on={Boolean(on) || undefined} key={name}>
                  <AwardFigure def={award} locked={!on} size={40} tier={name} />
                  <span className="ach-ladder__main">
                    <strong>{TIER_LABEL[name]}</strong>
                    <small>{tierNeeds(award, index)}</small>
                  </span>
                  <span className="ach-ladder__when">
                    {on ? formatDay(on) : next && step ? step.left.replace(/ for .*/, "") : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p className="ach-detail__earned" data-on={Boolean(state?.earned) || undefined}>
          {state?.earned ? `Earned ${formatDay(state.earned)}` : "Not earned yet"}
        </p>
      )}
      {step ? <AwardMeter step={step} title={award.title} /> : null}
      <Button className="ach-detail__done" fullWidth slot="close" variant="secondary">
        Close
      </Button>
    </>
  );
}
