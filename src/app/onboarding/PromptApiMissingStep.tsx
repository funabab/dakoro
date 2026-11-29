import { Button, Chip, Link } from "@heroui/react";
import {
  ArrowRight01Icon,
  ChromeIcon,
  Copy01Icon,
  Flag02Icon,
  RefreshIcon,
  ReloadIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { type ReactNode, useState } from "react";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

export const PROMPT_API_GUIDE_URL = "https://developer.chrome.com/docs/ai/get-started";

/**
 * Shown when Chrome has no Prompt API (PRD 9.1 step 1). The user can't go
 * further: the only ways forward are fixing Chrome and checking again.
 * The four things to do are icon rows with as few words as they need.
 */
export function PromptApiMissingStep({
  checking = false,
  onCheckAgain,
}: {
  checking?: boolean;
  onCheckAgain?: () => void;
}) {
  return (
    <OnboardingFrame>
      <StepColumn
        actions={
          <>
            <Button isPending={checking} onPress={onCheckAgain} size="lg" variant="primary">
              <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
              {checking ? "Checking…" : "Check again"}
            </Button>
            <Link href={PROMPT_API_GUIDE_URL} rel="noreferrer" target="_blank">
              Google's guide
              <Link.Icon />
            </Link>
          </>
        }
        eri="think"
        line="Dakoro's AI runs inside Chrome. It's off in this one."
        title="Switch on Chrome's AI"
        titleId="prompt-api-title"
      >
        <ol className="icon-rows">
          <Row icon={ChromeIcon}>Chrome 158 or newer</Row>
          <Row icon={Flag02Icon}>
            <FlagAddress address="chrome://flags/#prompt-api-for-gemini-nano" />
          </Row>
          <Row icon={Flag02Icon}>
            <FlagAddress address="chrome://flags/#optimization-guide-on-device-model" />
          </Row>
          <Row icon={ReloadIcon}>Relaunch Chrome</Row>
        </ol>
      </StepColumn>
    </OnboardingFrame>
  );
}

function Row({ icon, children }: { icon: IconSvgElement; children: ReactNode }) {
  return (
    <li className="icon-rows__item">
      <span aria-hidden="true" className="icon-rows__icon">
        <HugeiconsIcon icon={icon} size={20} strokeWidth={1.8} />
      </span>
      <span className="icon-rows__body">{children}</span>
    </li>
  );
}

/** chrome:// pages can't be linked from a website, so offer a copy button. */
function FlagAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <span className="flag-address">
        <code className="app-mono">{address}</code>
        <Button
          aria-label={copied ? "Copied" : "Copy address"}
          isIconOnly
          onPress={() => {
            void navigator.clipboard?.writeText(address).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            });
          }}
          size="sm"
          variant="ghost"
        >
          <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={16} strokeWidth={2} />
        </Button>
      </span>
      <span className="flag-address__set">
        <HugeiconsIcon aria-hidden="true" icon={ArrowRight01Icon} size={16} strokeWidth={2} />
        <Chip color="accent" size="sm" variant="soft">
          Enabled
        </Chip>
      </span>
    </>
  );
}
