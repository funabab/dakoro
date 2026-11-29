import { Button, Chip, Link } from "@heroui/react";
import { ComputerIcon, GpuIcon, HardDriveIcon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { OnboardingFrame, StepLayout } from "./OnboardingFrame";
import { StageCard } from "./StageCard";

export const NANO_REQUIREMENTS_URL = "https://developer.chrome.com/docs/ai/get-started#hardware";

/** What Chrome (or our own checks) can name as missing. */
export type CannotRunReason = "storage" | "memory" | "graphics";

const REQUIREMENTS: {
  id: "storage" | "hardware" | "system";
  icon: IconSvgElement;
  title: string;
  text: string;
}[] = [
  {
    id: "storage",
    icon: HardDriveIcon,
    title: "Free storage",
    text: "At least 22 GB free on the drive Chrome uses.",
  },
  {
    id: "hardware",
    icon: GpuIcon,
    title: "Graphics or memory",
    text: "A graphics card with more than 4 GB of memory, or 16 GB of RAM and 4 CPU cores.",
  },
  {
    id: "system",
    icon: ComputerIcon,
    title: "Computer",
    text: "Windows 10 or 11, macOS 13 or newer, Linux, or a Chromebook Plus.",
  },
];

/**
 * Chrome has the Prompt API but says Gemini Nano can't run here (PRD 9.1).
 * Names what's missing when known, otherwise lists every requirement. The
 * user can't go further; storage is the one case they can fix themselves.
 */
export function CannotRunNanoStep({
  reasons,
  checking = false,
  onCheckAgain,
}: {
  reasons: readonly CannotRunReason[];
  checking?: boolean;
  onCheckAgain?: () => void;
}) {
  const storage = reasons.includes("storage");
  const hardware = reasons.includes("memory") || reasons.includes("graphics");
  const known = storage || hardware;
  const missing = (id: string) => (id === "storage" && storage) || (id === "hardware" && hardware);

  return (
    <OnboardingFrame>
      <StepLayout
        actions={
          <>
            <Button
              isPending={checking}
              onPress={onCheckAgain}
              size="lg"
              variant={hardware && !storage ? "secondary" : "primary"}
            >
              <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
              {checking ? "Checking…" : "Check again"}
            </Button>
            <Link href={NANO_REQUIREMENTS_URL} rel="noreferrer" target="_blank">
              Chrome's requirements
              <Link.Icon />
            </Link>
          </>
        }
        eyebrow="not this one"
        lead={
          storage && !hardware ? (
            <p>
              Chrome needs more free space to install Gemini Nano, the AI Dakoro runs on. Free some
              up, then check again.
            </p>
          ) : hardware ? (
            <p>
              Gemini Nano, the AI Dakoro runs on, needs more memory or a stronger graphics card than
              this computer has. Dakoro will work on a computer that meets the list.
            </p>
          ) : (
            <p>
              Chrome says Gemini Nano, the AI Dakoro runs on, can't run here, but not why. It needs
              all of these:
            </p>
          )
        }
        stage={
          <StageCard eri={{ pose: "sleep" }} title="What Gemini Nano needs">
            <ul className="needs">
              {REQUIREMENTS.map((item) => {
                const isMissing = missing(item.id);
                return (
                  <li
                    className="needs__item"
                    data-missing={isMissing || undefined}
                    data-muted={(known && !isMissing) || undefined}
                    key={item.id}
                  >
                    <span aria-hidden="true" className="needs__icon">
                      <HugeiconsIcon icon={item.icon} size={22} strokeWidth={1.8} />
                    </span>
                    <span className="needs__body">
                      <span className="needs__title">
                        {item.title}
                        {isMissing ? (
                          <Chip color="danger" size="sm" variant="soft">
                            Missing
                          </Chip>
                        ) : null}
                      </span>
                      <span className="needs__text">{item.text}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </StageCard>
        }
        title="This computer can't run Gemini Nano"
        titleId="cannot-run-title"
      />
    </OnboardingFrame>
  );
}
