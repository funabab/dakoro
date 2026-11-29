import { Button, Chip, Link } from "@heroui/react";
import { ComputerIcon, GpuIcon, HardDriveIcon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

export const NANO_REQUIREMENTS_URL = "https://developer.chrome.com/docs/ai/get-started#hardware";

/** What Chrome (or our own checks) can name as missing. */
export type CannotRunReason = "storage" | "memory" | "graphics";

const REQUIREMENTS: {
  id: "storage" | "hardware" | "system";
  icon: IconSvgElement;
  text: string;
}[] = [
  { id: "storage", icon: HardDriveIcon, text: "22 GB free storage" },
  { id: "hardware", icon: GpuIcon, text: "4 GB+ graphics memory, or 16 GB RAM" },
  { id: "system", icon: ComputerIcon, text: "Windows, macOS 13+, Linux or Chromebook Plus" },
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
      <StepColumn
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
        eri="sleep"
        line={
          storage && !hardware
            ? "Free up space, then check again."
            : hardware
              ? "Dakoro needs a computer that meets these."
              : "Chrome didn't say why. It needs all three."
        }
        title="Gemini Nano can't run here"
        titleId="cannot-run-title"
      >
        <ul className="icon-rows">
          {REQUIREMENTS.map((item) => {
            const isMissing = missing(item.id);
            return (
              <li
                className="icon-rows__item"
                data-missing={isMissing || undefined}
                data-muted={(known && !isMissing) || undefined}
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
      </StepColumn>
    </OnboardingFrame>
  );
}
