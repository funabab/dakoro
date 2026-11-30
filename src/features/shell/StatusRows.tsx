import { Spinner, Tooltip } from "@heroui/react";
import { WifiDisconnected01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { InfoTip } from "../../shared/InfoTip";
import type { ModelStatus } from "./model-status";

/**
 * A status row in the sidebar's foot. On the collapsed rail only its icon
 * shows, and the words move to a tooltip that keyboard focus can reach.
 */
function StatusRow({
  collapsed,
  icon,
  title,
  detail,
  tone,
  tip,
}: {
  collapsed: boolean;
  icon: ReactNode;
  title: string;
  detail: string;
  tone: "quiet" | "ready" | "warning";
  /** A short explanation beside the title (owner's info tips). */
  tip?: string;
}) {
  const row = (
    <span className="side__status-icon" aria-hidden="true">
      {icon}
    </span>
  );
  if (collapsed) {
    return (
      <Tooltip closeDelay={0} delay={150}>
        <Tooltip.Trigger
          aria-label={`${title}. ${detail}`}
          className="side__status"
          data-tone={tone}
          role="status"
          tabIndex={0}
        >
          {row}
        </Tooltip.Trigger>
        <Tooltip.Content offset={14} placement="right">
          <strong>{title}</strong>
          <br />
          {detail}
        </Tooltip.Content>
      </Tooltip>
    );
  }
  return (
    <div className="side__status" data-tone={tone} role="status">
      {row}
      <span className="side__status-text">
        <span className="info-line">
          <strong>{title}</strong>
          {tip ? <InfoTip content={{ text: tip }} label={title} /> : null}
        </span>
        <small>{detail}</small>
      </span>
    </div>
  );
}

const MODEL_TIP =
  "Buddy's AI runs on this computer. This shows whether it's loaded and ready for a session.";

/**
 * PRD 9.10: whether the on-device models are loaded. `idle` is not an error:
 * with "When a session starts", or after they were unloaded, they load the
 * moment the user begins setting a session up.
 */
export function ModelIndicator({ status, collapsed }: { status: ModelStatus; collapsed: boolean }) {
  if (status === "loading") {
    return (
      <StatusRow
        collapsed={collapsed}
        detail="Loading on this computer"
        icon={<Spinner color="current" size="sm" />}
        tip={MODEL_TIP}
        title="Getting Buddy ready…"
        tone="quiet"
      />
    );
  }
  if (status === "idle") {
    return (
      <StatusRow
        collapsed={collapsed}
        detail="Loads when you start a session"
        icon={<span className="side__dot" data-idle />}
        tip={MODEL_TIP}
        title="Buddy is resting"
        tone="quiet"
      />
    );
  }
  return (
    <StatusRow
      collapsed={collapsed}
      detail="Models loaded on this computer"
      icon={<span className="side__dot" />}
      tip={MODEL_TIP}
      title="Buddy is ready"
      tone="ready"
    />
  );
}

/** PRD 9.18: the app is offline and time-based actions are paused. */
export function OfflineNotice({ collapsed }: { collapsed: boolean }) {
  return (
    <StatusRow
      collapsed={collapsed}
      detail="Sessions and routines wait until you're back online."
      icon={<HugeiconsIcon icon={WifiDisconnected01Icon} size={18} strokeWidth={1.8} />}
      title="You're offline"
      tone="warning"
    />
  );
}
