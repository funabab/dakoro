import { Button, Popover, Tooltip } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

const TOUCH = "(hover: none)";

/**
 * Where a tip with no overlay of its own is portalled. React Aria places a
 * tooltip or popover with an absolute offset against the viewport, so the
 * container must be exactly the viewport: on a page taller than the screen,
 * a plain `body` host puts the tip near the bottom of the document, off
 * screen. The host never takes pointer events itself; the tip does.
 */
const VIEWPORT_PORTAL = "info-tip-portal";

function viewportPortal(): HTMLElement {
  let host = document.getElementById(VIEWPORT_PORTAL);
  if (!host) {
    host = document.createElement("div");
    host.id = VIEWPORT_PORTAL;
    host.className = "info-tip-portal";
    document.body.append(host);
  }
  return host;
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
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  // A tip opened inside a modal, drawer or popover belongs to that overlay's
  // own layer; a body-level portal would sit under its backdrop (owner bug).
  useLayoutEffect(() => {
    setPortal(
      trigger.current?.closest<HTMLElement>('.popover, [class*="__popover"], [role="dialog"]') ??
        viewportPortal(),
    );
  }, []);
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
      <Popover>
        {button}
        <Popover.Content
          UNSTABLE_portalContainer={portal ?? undefined}
          className="info-tip__pop"
          placement={placement === "bottom" ? "bottom" : "top"}
        >
          <Popover.Dialog aria-label={name}>
            <TipBody content={content} />
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    );
  }

  return (
    <Tooltip closeDelay={0} delay={150}>
      {button}
      <Tooltip.Content
        UNSTABLE_portalContainer={portal ?? undefined}
        className="info-tip__tip"
        offset={8}
        placement={placement}
      >
        <TipBody content={content} />
      </Tooltip.Content>
    </Tooltip>
  );
}
