import { Button, Chip, Link } from "@heroui/react";
import {
  ChromeIcon,
  ComputerIcon,
  GpuIcon,
  HardDriveIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { CopyAddress } from "./CopyAddress";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

export const NANO_REQUIREMENTS_URL = "https://developer.chrome.com/docs/ai/get-started#hardware";

/**
 * Chrome's requirements, as the screen lists them. Only the platform row can
 * ever be marked: browsers expose no free disk space, no RAM above 8 GB and no
 * GPU memory, and `availability()` returns `unavailable` with no reason, so
 * claiming storage or memory is the cause would be a guess.
 */
const REQUIREMENTS: {
  id: "storage" | "hardware" | "system";
  icon: IconSvgElement;
  text: string;
}[] = [
  { id: "storage", icon: HardDriveIcon, text: "22 GB free storage" },
  { id: "hardware", icon: GpuIcon, text: "4 GB+ graphics memory, or 16 GB RAM and 4 CPU cores" },
  {
    id: "system",
    icon: ComputerIcon,
    text: "Windows 10 or 11, macOS 13+, Linux or Chromebook Plus",
  },
];

/**
 * Whether the browser is on a platform Chrome documents as unsupported for
 * Gemini Nano. Only clearly unsupported platforms may be marked: ChromeOS
 * cannot be told apart from Chromebook Plus, macOS' version is frozen in the
 * user agent, and Windows/Linux versions are not needed by the requirement.
 */
export function isClearlyUnsupportedPlatform(
  userAgent: string,
  uaPlatform = "",
  maxTouchPoints = 0,
): boolean {
  const platform = uaPlatform.toLowerCase();
  if (platform === "android" || /Android/i.test(userAgent)) return true;
  if (platform === "ios" || /iPhone|iPad|iPod/i.test(userAgent)) return true;
  // iPadOS reports a Macintosh user agent; a Mac has no multi-touch points.
  return maxTouchPoints > 1 && /Macintosh/i.test(userAgent);
}

/** The current browser's platform, read only where the browser exposes it. */
function unsupportedPlatform(): boolean {
  const navigatorWithData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return isClearlyUnsupportedPlatform(
    navigator.userAgent,
    navigatorWithData.userAgentData?.platform,
    navigator.maxTouchPoints,
  );
}

/**
 * Chrome has the Prompt API but says Gemini Nano can't run here (PRD 9.1).
 * It names all three requirements rather than guessing which one failed, and
 * offers a copy of the on-device internals address for Chrome's own reason.
 * `reasons` stays in the API for the day Chrome exposes one.
 */
export function CannotRunNanoStep(props: {
  /** Reserved: Chrome does not expose a reason today. */
  reasons?: readonly string[];
  checking?: boolean;
  onCheckAgain?: () => void;
}) {
  const { checking = false, onCheckAgain } = props;
  const systemMissing = unsupportedPlatform();

  return (
    <OnboardingFrame>
      <StepColumn
        actions={
          <>
            <Button isPending={checking} onPress={onCheckAgain} size="lg" variant="primary">
              <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
              {checking ? "Checking…" : "Check again"}
            </Button>
            <Link href={NANO_REQUIREMENTS_URL} rel="noopener noreferrer" target="_blank">
              Chrome&apos;s requirements
              <Link.Icon />
            </Link>
          </>
        }
        eri="sleep"
        line="Chrome didn't say why. It needs all three."
        title="Gemini Nano can't run here"
        titleId="cannot-run-title"
      >
        <ul className="icon-rows">
          {REQUIREMENTS.map((item) => {
            const isMissing = item.id === "system" && systemMissing;
            return (
              <li
                className="icon-rows__item"
                data-missing={isMissing || undefined}
                data-muted={(systemMissing && !isMissing) || undefined}
                key={item.id}
              >
                <span aria-hidden="true" className="icon-rows__icon">
                  <HugeiconsIcon icon={item.icon} size={20} strokeWidth={1.8} />
                </span>
                <span className="icon-rows__body">
                  {item.text}
                  {isMissing ? (
                    <Chip color="danger" size="sm" variant="soft">
                      Missing
                    </Chip>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="cannot-run__internals">
          <HugeiconsIcon aria-hidden="true" icon={ChromeIcon} size={16} strokeWidth={1.8} />
          Chrome&apos;s own reason:
          <CopyAddress address="chrome://on-device-internals" />
        </p>
      </StepColumn>
    </OnboardingFrame>
  );
}
