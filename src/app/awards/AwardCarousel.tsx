import { Button, Modal } from "@heroui/react";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef, useState } from "react";
import { AwardBadge, type AwardTier, type EarnedAward } from "./AwardBadge";
import { useAwardConfetti } from "./confetti";

const TIER_LABEL: Record<AwardTier, string> = {
  "one-off": "",
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  diamond: "Diamond",
};

/** A sideways drag longer than this is a swipe. */
const SWIPE = 44;

/**
 * The celebration the award card's "See" opens (owner, 2026-11-29): one
 * dialog however many awards arrived, never a stack of them. It steps
 * through the awards one at a time: the badge, its name and tier, and
 * what earned it. Back and Next, the arrow keys and a swipe all move it;
 * the last award's button is Done. A single award is the same dialog
 * with only Done.
 *
 * Every award is laid out in the same cell, so the dialog is as tall as
 * the tallest one and nothing moves between them. Back is switched off
 * on the first award, not removed. The slide is a short fade and shift;
 * with reduced motion the swap is instant. Opening it plays one confetti
 * burst behind the dialog (`useAwardConfetti`), once however many awards.
 */
export function AwardCarousel({
  awards,
  isOpen,
  onOpenChange,
  onDone,
}: {
  awards: readonly EarnedAward[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog
            aria-label={awards.length > 1 ? "New awards" : "New award"}
            className="ach-carousel"
          >
            <Modal.CloseTrigger />
            {/* Mounted with the dialog, so every opening starts on the first award. */}
            <Slides awards={awards} onDone={onDone} />
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function Slides({ awards, onDone }: { awards: readonly EarnedAward[]; onDone?: () => void }) {
  const [at, setAt] = useState(0);
  const [back, setBack] = useState(false);
  const drag = useRef<number | undefined>(undefined);
  // Once per opening, not per award: this component mounts with the dialog.
  const body = useAwardConfetti<HTMLDivElement>(".modal__backdrop");
  const many = awards.length > 1;
  const last = at === awards.length - 1;

  function go(next: number) {
    if (next < 0 || next >= awards.length || next === at) return;
    setBack(next < at);
    setAt(next);
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys and swipe are extras; the buttons do the same
    <div
      className="ach-carousel__body"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") go(at + 1);
        if (event.key === "ArrowLeft") go(at - 1);
      }}
      onPointerCancel={() => {
        drag.current = undefined;
      }}
      onPointerDown={(event) => {
        drag.current = event.clientX;
      }}
      onPointerUp={(event) => {
        const from = drag.current;
        drag.current = undefined;
        if (from === undefined || !many) return;
        const moved = event.clientX - from;
        if (Math.abs(moved) > SWIPE) go(moved < 0 ? at + 1 : at - 1);
      }}
      ref={body}
    >
      <p className="app-eyebrow">new award</p>
      <ul aria-live="polite" className="ach-carousel__slides" data-back={back || undefined}>
        {awards.map((award, index) => {
          const tier = TIER_LABEL[award.tier];
          return (
            <li
              aria-hidden={index !== at}
              aria-label={many ? `${index + 1} of ${awards.length}` : undefined}
              className="ach-carousel__slide"
              data-on={index === at || undefined}
              key={award.title}
            >
              <AwardBadge award={award} size={128} />
              <h2 className="ach-carousel__title">{award.title}</h2>
              <p className="ach-carousel__tier">{tier}</p>
              <p className="ach-carousel__fact">{award.detail}</p>
            </li>
          );
        })}
      </ul>
      {many ? (
        <>
          <p className="ach-carousel__count">
            <span aria-hidden="true" className="ach-carousel__dots">
              {awards.map((award, index) => (
                <span data-on={index === at || undefined} key={award.title} />
              ))}
            </span>
            {at + 1} of {awards.length}
          </p>
          <div className="ach-carousel__nav">
            <Button isDisabled={at === 0} onPress={() => go(at - 1)} variant="secondary">
              <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
              Back
            </Button>
            {last ? (
              <Button onPress={onDone} slot="close" variant="primary">
                Done
              </Button>
            ) : (
              <Button onPress={() => go(at + 1)} variant="primary">
                Next
                <HugeiconsIcon icon={ArrowRight01Icon} size={18} strokeWidth={2} />
              </Button>
            )}
          </div>
        </>
      ) : (
        <Button
          className="ach-carousel__done"
          fullWidth
          onPress={onDone}
          slot="close"
          variant="primary"
        >
          Done
        </Button>
      )}
    </div>
  );
}
