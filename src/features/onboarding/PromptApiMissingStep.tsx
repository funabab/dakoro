import { Button, Link } from "@heroui/react";
import { ChromeIcon, ComputerIcon, RefreshIcon, ReloadIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

export const PROMPT_API_GUIDE_URL = "https://developer.chrome.com/docs/ai/get-started";
export const LATEST_CHROME_URL = "https://www.google.com/chrome/";

/**
 * Shown when Chrome has no Prompt API (PRD 9.1 step 1). The Prompt API ships
 * to web pages in stable Chrome 148 and newer on desktop; there are no flags
 * to turn on. The user can't go further: updating Chrome and checking again
 * are the only ways forward.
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
            <Link href={PROMPT_API_GUIDE_URL} rel="noopener noreferrer" target="_blank">
              Google&apos;s guide
              <Link.Icon />
            </Link>
          </>
        }
        eri="think"
        line="Dakoro's AI runs inside Chrome. This browser doesn't have it yet."
        title="Switch on Chrome's AI"
        titleId="prompt-api-title"
      >
        <ol className="icon-rows">
          <Row icon={ChromeIcon}>
            Chrome 148 or newer
            <Link
              aria-label="Get the latest Chrome (opens in a new tab)"
              href={LATEST_CHROME_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Get the latest Chrome
              <Link.Icon />
            </Link>
          </Row>
          <Row icon={ComputerIcon}>
            On a computer
            <span className="icon-rows__detail">
              Windows 10 or 11, macOS 13+, Linux or Chromebook Plus. Android, iOS and other ChromeOS
              aren&apos;t supported yet.
            </span>
          </Row>
          <Row icon={ReloadIcon}>Relaunch Chrome after updating</Row>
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
