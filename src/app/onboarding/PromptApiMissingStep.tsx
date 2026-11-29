import { Button, Link } from "@heroui/react";
import { Copy01Icon, RefreshIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";
import { OnboardingFrame, StepLayout } from "./OnboardingFrame";
import { StageCard } from "./StageCard";

export const PROMPT_API_GUIDE_URL = "https://developer.chrome.com/docs/ai/get-started";

/**
 * Shown when Chrome has no Prompt API (PRD 9.1 step 1). The user can't go
 * further: the only ways forward are fixing Chrome and checking again.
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
      <StepLayout
        actions={
          <>
            <Button isPending={checking} onPress={onCheckAgain} size="lg" variant="primary">
              <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
              {checking ? "Checking…" : "Check again"}
            </Button>
            <Link href={PROMPT_API_GUIDE_URL} rel="noreferrer" target="_blank">
              Google's setup guide
              <Link.Icon />
            </Link>
          </>
        }
        eyebrow="one quick fix"
        lead={
          <p>
            Dakoro runs its AI inside Chrome, so your screen never leaves this computer. This Chrome
            doesn't have that switched on yet.
          </p>
        }
        stage={
          <StageCard
            eri={{ pose: "think", bubble: "I'll wait right here." }}
            title="Turn it on in four steps"
          >
            <ol className="howto">
              <HowTo n={1} title="Use Chrome 158 or newer on a computer">
                Check in the Chrome menu, under Help, then About Google Chrome.
              </HowTo>
              <HowTo n={2} title="Turn on the Prompt API">
                <FlagAddress address="chrome://flags/#prompt-api-for-gemini-nano" />
                Paste it in the address bar and set it to <strong>Enabled</strong>.
              </HowTo>
              <HowTo n={3} title="Turn on the on-device model">
                <FlagAddress address="chrome://flags/#optimization-guide-on-device-model" />
                Set this one to <strong>Enabled</strong> too.
              </HowTo>
              <HowTo n={4} title="Relaunch Chrome">
                Then come back to this page and check again.
              </HowTo>
            </ol>
          </StageCard>
        }
        title="Switch on Chrome's built-in AI"
        titleId="prompt-api-title"
      />
    </OnboardingFrame>
  );
}

function HowTo({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="howto__item">
      <span aria-hidden="true" className="howto__n">
        {n}
      </span>
      <div className="howto__body">
        <p className="howto__title">{title}</p>
        <div className="howto__text">{children}</div>
      </div>
    </li>
  );
}

/** chrome:// pages can't be linked from a website, so offer a copy button. */
function FlagAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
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
  );
}
