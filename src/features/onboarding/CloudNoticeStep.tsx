import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  CloudUploadIcon,
  ComputerIcon,
  UserIcon,
  ViewOffSlashIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";
import { InfoTip } from "../../shared/InfoTip";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

/** What the redactor takes out, for the tip beside the row that says so. */
export const REDACTED_KINDS_TIP =
  "Taken out before anything is sent: email addresses, phone numbers, card, bank and ID numbers, passwords, one-time codes, keys and tokens, street addresses, licence plates, dates of birth, IP addresses, the private parts of links, amounts beside a balance or salary label, and names it can recognise.";

/**
 * The notice a person acknowledges before their first session on a device
 * without Gemini Nano (PRD 9.1, 8.2). It is not a choice: this browser can't
 * read the screen with an on-device model, so Dakoro reads the screen's text
 * on the device and sends that text, redacted, to the cloud. The four rows
 * say what stays, what goes, what redaction can't remove and what Buddy
 * therefore doesn't do, in the order a person would ask.
 */
export function CloudNoticeStep({
  onAcknowledge,
  chosen = false,
}: {
  onAcknowledge?: () => void;
  /**
   * Gemini Nano could run here, but its download was skipped in this browser
   * (by this person or another account): the first line must not say the
   * browser can't run it.
   */
  chosen?: boolean;
}) {
  return (
    <OnboardingFrame>
      <StepColumn
        actions={
          <Button onPress={onAcknowledge} size="lg" variant="primary">
            I understand
            <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
          </Button>
        }
        eri="think"
        line={
          chosen
            ? "Gemini Nano isn't set up in this browser, so Buddy checks your screen a different way."
            : "This browser can't run Chrome's built-in AI, so Buddy checks your screen a different way."
        }
        title="How Buddy reads your screen here"
        titleId="cloud-notice-title"
      >
        <CloudNoticeRows />
      </StepColumn>
    </OnboardingFrame>
  );
}

/**
 * The four facts of the notice. The Skip on the Gemini Nano download shows
 * the same ones in its dialog, so the two can never say different things.
 */
export function CloudNoticeRows() {
  return (
    <ul className="icon-rows">
      <Row icon={ComputerIcon} title="Your screen stays on this computer">
        The words on it are read here. No picture of your screen is ever sent.
      </Row>
      <Row
        icon={CloudUploadIcon}
        tip={REDACTED_KINDS_TIP}
        tipLabel="What is taken out"
        title="The words go to Google's Gemini, as text"
      >
        Private details Dakoro can spot are taken out first. The rest is sent to check you&apos;re
        on task.
      </Row>
      <Row icon={ViewOffSlashIcon} title="Some things can't be taken out">
        What you&apos;re reading or writing, amounts, and names Dakoro doesn&apos;t recognise are
        sent as they appear.
      </Row>
      <Row icon={UserIcon} title="Buddy doesn't chat here">
        Nothing you say or type to Buddy is sent, so Buddy won&apos;t ask about your plan.
      </Row>
    </ul>
  );
}

function Row({
  icon,
  title,
  tip,
  tipLabel,
  children,
}: {
  icon: IconSvgElement;
  title: string;
  tip?: string;
  tipLabel?: string;
  children: ReactNode;
}) {
  return (
    <li className="icon-rows__item">
      <span aria-hidden="true" className="icon-rows__icon">
        <HugeiconsIcon icon={icon} size={20} strokeWidth={1.8} />
      </span>
      <span className="icon-rows__body">
        {tip ? (
          <span className="info-line">
            <span>{title}</span>
            <InfoTip content={{ text: tip }} label={tipLabel ?? title} />
          </span>
        ) : (
          title
        )}
        <span className="icon-rows__detail">{children}</span>
      </span>
    </li>
  );
}
