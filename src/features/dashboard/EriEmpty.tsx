import { EmptyState } from "@heroui/react";
import type { ReactNode } from "react";
import { Eri, type EriPose } from "../../shared/Eri";

/**
 * An empty state with Eri: a pose that fits the card, one line of title,
 * a sentence on what will appear, and at most one action. Never a grey
 * "No data".
 */
export function EriEmpty({
  pose,
  title,
  children,
  action,
  flip,
}: {
  pose: EriPose;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  flip?: boolean;
}) {
  return (
    <EmptyState className="eri-empty">
      <Eri flip={flip} pose={pose} size={88} />
      <div className="eri-empty__copy">
        <p className="eri-empty__title">{title}</p>
        <p className="eri-empty__text">{children}</p>
        {action ? <div className="eri-empty__action">{action}</div> : null}
      </div>
    </EmptyState>
  );
}
