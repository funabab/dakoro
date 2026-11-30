import { Button, Popover, Tooltip } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef, useSyncExternalStore } from "react";
import { UNSAFE_PortalProvider as PortalProvider } from "react-aria";

const TOUCH = "(hover: none)";

/** HeroUI's screen-sized overlay boxes: Modal, AlertDialog and Drawer. */
const OVERLAYS = ".modal__backdrop, .alert-dialog__backdrop, .drawer__backdrop";

/**
 * Tips open in a screen-sized layer of their own: a fixed box above the page
 * content, inside the overlay they were opened from. A body-level layer would
 * be inert while a dialog is open (React Aria makes everything outside the
 * dialog inert), so a tip there could not be hovered, tapped or read out.
 * Inside the backdrop it is a sibling of the dialog and above it.
 */
function tipLayer(button: HTMLElement | null): HTMLElement {
  const host = button?.closest<HTMLElement>(OVERLAYS) ?? document.body;
  for (const child of host.children) {
    if (child.classList.contains("info-tip-layer")) return child as HTMLElement;
  }
  const layer = document.createElement("div");
  layer.className = "info-tip-layer";
  // React Aria's own mark for a layer that must not be made inert.
  layer.dataset.reactAriaTopLayer = "true";
  host.append(layer);
  return layer;
}

/** One line of a structured tip: the label in bold, its explanation after it. */
export interface InfoTipItem {
  label: string;
  text: string;
}

/**
 * A tip's text: one or two short sentences, or a lead line with definition
 * lines (the owner's formatting rule, 2026-11-29). Sentences never break
 * words; the stylesheet pins `word-break` and `hyphens` for that.
 */
export type InfoTipContent = { text: string } | { lead?: string; items: readonly InfoTipItem[] };

/** The side a tip opens on. It flips when there is no room. */
export type InfoTipPlacement = "top" | "bottom" | "left" | "right";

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

function TipBody({ content }: { content: InfoTipContent }) {
  if ("text" in content) {
    return <p className="info-tip__text">{content.text}</p>;
  }
  return (
    <div className="info-tip__body">
      {content.lead ? <p className="info-tip__lead">{content.lead}</p> : null}
      <dl className="info-tip__list">
        {content.items.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The owner's info tip (2026-11-29): a small (i) button right after a label
 * that isn't self-explanatory. On a desktop it opens on hover and keyboard
 * focus; on touch it opens on tap, because tooltips don't work there.
 *
 * The tip adds detail to a label that stays visible; it never replaces one.
 * The text is plain and short, and words never break mid-word.
 */
export function InfoTip({
  label,
  content,
  placement = "top",
}: {
  label: string;
  content: InfoTipContent;
  /**
   * The side it opens on. Pick a side that leaves what it explains in view.
   * On touch a side has no room on a narrow screen and would flip over the
   * thing itself, so left and right open above.
   */
  placement?: InfoTipPlacement;
}) {
  const touch = useTouch();
  const name = `About ${label}`;
  const trigger = useRef<HTMLButtonElement>(null);
  const button = (
    <Button
      aria-label={name}
      className="info-tip"
      isIconOnly
      ref={trigger}
      size="sm"
      type="button"
      variant="ghost"
    >
      <HugeiconsIcon aria-hidden="true" icon={InformationCircleIcon} size={16} strokeWidth={2} />
    </Button>
  );

  if (touch) {
    return (
      <PortalProvider getContainer={() => tipLayer(trigger.current)}>
        <Popover>
          {button}
          <Popover.Content
            className="info-tip__pop"
            placement={placement === "bottom" ? "bottom" : "top"}
          >
            <Popover.Dialog aria-label={name}>
              <TipBody content={content} />
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      </PortalProvider>
    );
  }

  return (
    <PortalProvider getContainer={() => tipLayer(trigger.current)}>
      <Tooltip closeDelay={0} delay={150}>
        {button}
        <Tooltip.Content className="info-tip__tip" offset={8} placement={placement}>
          <TipBody content={content} />
        </Tooltip.Content>
      </Tooltip>
    </PortalProvider>
  );
}
