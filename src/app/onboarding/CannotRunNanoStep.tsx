import { Button, Chip, Link } from "@heroui/react";
import { ComputerIcon, GpuIcon, HardDriveIcon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { OnboardingFrame, StepColumn } from "./OnboardingFrame";

export const NANO_REQUIREMENTS_URL = "https://developer.chrome.com/docs/ai/get-started#hardware";

/** The requirement rows Chrome's own words can name. */
export type CannotRunReason = "storage" | "hardware";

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
 * Chrome's `unavailable` normally carries no detail (`availability()` just
 * resolves with the word), but a rejected call does name something. Map the
 * words it can use onto the requirement rows; anything else is shown in
 * Chrome's own words rather than guessed at.
 */
export function classifyCannotRunReasons(reasons: readonly string[]): CannotRunReason[] {
  const text = reasons.join(" ").toLowerCase();
  if (!text) return [];
  const found: CannotRunReason[] = [];
  if (/storage|disk|space/.test(text)) found.push("storage");
  if (/graphics|gpu|memory|ram/.test(text)) found.push("hardware");
  return found;
}

/**
 * Chrome has the Prompt API but says Gemini Nano can't run here (PRD 9.1).
 * Names what's missing when Chrome names it, otherwise lists every
 * requirement. The user can't go further; storage is the one case they can
 * fix themselves.
 */
export function CannotRunNanoStep({
  reasons,
  checking = false,
  onCheckAgain,
}: {
  /** Chrome's reasons, as it worded them. */
  reasons: readonly string[];
  checking?: boolean;
  onCheckAgain?: () => void;
}) {
  const named = classifyCannotRunReasons(reasons);
  const storage = named.includes("storage");
  const hardware = named.includes("hardware");
  const known = storage || hardware;
  const missing = (id: string) => (id === "storage" && storage) || (id === "hardware" && hardware);
  const chromeSaid = reasons.map((reason) => reason.trim()).filter(Boolean);

  const line =
    storage && !hardware
      ? "Free up space, then check again."
      : hardware
        ? "Dakoro needs a computer that meets these."
        : chromeSaid.length > 0
          ? chromeSaid.join(" ")
          : "Chrome didn't say why. It needs all three.";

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
        line={line}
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
