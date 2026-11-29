import { Button, Popover, Tooltip } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSyncExternalStore } from "react";
import { UNSAFE_PortalProvider as PortalProvider } from "react-aria";
import type { Tip } from "./tips";

const TOUCH = "(hover: none)";

/** No hover means touch. Test environments have no `matchMedia`: treat them as a mouse. */
function isTouch() {
  return typeof window.matchMedia === "function" && window.matchMedia(TOUCH).matches;
}

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(TOUCH);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Tips open in their own layer: a fixed box the size of the screen. The
 * paper grain makes `body` a positioned box as tall as the page, and
 * React Aria measures a tip placed above its button against the screen's
 * height, so on a page taller than the screen the tip landed that much
 * too low. Inside a screen-sized layer the two always agree.
 */
function tipLayer() {
  const existing = document.getElementById("info-tip-layer");
  if (existing) return existing;
  const layer = document.createElement("div");
  layer.id = "info-tip-layer";
  layer.className = "info-tip-layer";
  document.body.append(layer);
  return layer;
}

/**
 * A small (i) after a label that isn't self-explanatory (owner, round
 * 10): one or two plain sentences on what the thing is and why it
 * matters. With a mouse or keyboard it is a tooltip on hover and focus;
 * on touch, where tooltips don't open, a tap shows the same words in a
 * popover. The label stays; the tip only adds to it. Words never break
 * across lines (owner: "never" was split as "ne/ver").
 */
export function InfoTip({
  about,
  children,
}: {
  /** The label it sits after: the button is named "About <label>". */
  about: string;
  /** The tip, at most about 200 characters: a sentence or two, or a lead line and named lines. */
  children: Tip;
}) {
  const touch = useSyncExternalStore(subscribe, isTouch, () => false);
  const text =
    typeof children === "string" ? (
      children
    ) : (
      <>
        {children.lead ? <span className="info-tip__lead">{children.lead}</span> : null}
        <span className="info-tip__list">
          {children.items.map(([label, line]) => (
            <span key={label}>
              <b>{label}</b> {line}
            </span>
          ))}
        </span>
      </>
    );
  const button = (
    <Button aria-label={`About ${about}`} className="info-tip" isIconOnly size="sm" variant="ghost">
      <HugeiconsIcon icon={InformationCircleIcon} size={16} strokeWidth={1.8} />
    </Button>
  );
  if (touch) {
    return (
      <PortalProvider getContainer={tipLayer}>
        <Popover>
          {button}
          <Popover.Content className="info-tip__text" placement="top">
            <Popover.Dialog aria-label={`About ${about}`}>{text}</Popover.Dialog>
          </Popover.Content>
        </Popover>
      </PortalProvider>
    );
  }
  return (
    <PortalProvider getContainer={tipLayer}>
      <Tooltip closeDelay={0} delay={150}>
        {button}
        <Tooltip.Content className="info-tip__text" placement="top">
          {text}
        </Tooltip.Content>
      </Tooltip>
    </PortalProvider>
  );
}
