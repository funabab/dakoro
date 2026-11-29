import { Tooltip } from "@heroui/react";
import type { ReactNode } from "react";

/**
 * A disabled action that stays explainable. A disabled Button can't take
 * hover or focus, so the explanation lives on a focusable group around it:
 * keyboard users reach the group and hear why, pointer users see the
 * tooltip, and the control itself keeps its disabled semantics.
 */
export function SoonTooltip({
  label,
  className,
  placement = "right",
  children,
}: {
  /** The action's name, for the group's accessible name. */
  label: string;
  className?: string;
  placement?: "top" | "right" | "bottom" | "left";
  children: ReactNode;
}) {
  return (
    <Tooltip closeDelay={0} delay={150}>
      <Tooltip.Trigger aria-label={label} className={className} role="group">
        {children}
      </Tooltip.Trigger>
      <Tooltip.Content offset={12} placement={placement}>
        Coming soon
      </Tooltip.Content>
    </Tooltip>
  );
}
