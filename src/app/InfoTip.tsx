import { Button, Popover, Tooltip } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSyncExternalStore } from "react";

const TOUCH = "(hover: none)";

/**
 * Whether the main pointer can't hover: a phone or tablet, where a HeroUI
 * Tooltip never opens. The query is read live so a convertible laptop reacts
 * when its keyboard is detached.
 */
function useTouch(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TOUCH);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(TOUCH).matches,
    // Render the desktop form first: overlays are client-only anyway, and a
    // tooltip is the safer default for a screen reader.
    () => false,
  );
}

/**
 * The owner's info tip (2026-11-29): a small (i) button right after a label
 * that isn't self-explanatory. On a desktop it opens on hover and keyboard
 * focus; on touch it opens on tap, because tooltips don't work there.
 *
 * The tip adds detail to a label that stays visible; it never replaces one.
 * The text is one or two plain sentences (about 200 characters at most).
 */
export function InfoTip({ label, children }: { label: string; children: string }) {
  const touch = useTouch();
  const name = `About ${label}`;
  const button = (
    <Button
      aria-label={name}
      className="info-tip"
      isIconOnly
      size="sm"
      variant="ghost"
      // The label beside the tip already names the subject; the tip repeats it
      // for screen readers through its own accessible name.
      type="button"
    >
      <HugeiconsIcon aria-hidden="true" icon={InformationCircleIcon} size={16} strokeWidth={2} />
    </Button>
  );

  if (touch) {
    return (
      <Popover>
        {button}
        <Popover.Content className="info-tip__pop" placement="top">
          <Popover.Dialog aria-label={name}>
            <p className="info-tip__text">{children}</p>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    );
  }

  return (
    <Tooltip closeDelay={0} delay={150}>
      {button}
      <Tooltip.Content className="info-tip__tip" offset={8} placement="top">
        <p className="info-tip__text">{children}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}
