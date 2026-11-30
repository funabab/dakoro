import {
  ComputerIcon,
  FocusPointIcon,
  Leaf01Icon,
  LockIcon,
  Timer02Icon,
  ViewOffSlashIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { InfoTip } from "../../../shared/InfoTip";
import type { SessionMode } from "../../dashboard/types";
import { factsTip } from "../tips";
import type { SessionSetup } from "../types";

const MODES: Record<SessionMode, { icon: IconSvgElement; label: string }> = {
  relaxed: { icon: Leaf01Icon, label: "Relaxed" },
  focused: { icon: FocusPointIcon, label: "Focused" },
  "locked-in": { icon: LockIcon, label: "Locked in" },
};

/**
 * The session's facts as icons with one or two words: how long, where, and
 * the mode. An offline session says "Not watching" here, once, in place of
 * the mode (PRD 9.5). `hidden` keeps the row's space and shows nothing,
 * for moments the facts don't belong to (the guest reminder). The info tip
 * after the row says what each fact means; it hangs outside the row, so
 * the facts stay centred where they were.
 */
export function SessionMeta({ setup, hidden = false }: { setup: SessionSetup; hidden?: boolean }) {
  const mode = MODES[setup.mode ?? "relaxed"];
  const facts: { icon: IconSvgElement; label: string }[] =
    setup.where === "offline"
      ? [
          { icon: Timer02Icon, label: `${setup.minutes} min` },
          { icon: ViewOffSlashIcon, label: "Not watching" },
        ]
      : [
          { icon: Timer02Icon, label: `${setup.minutes} min` },
          { icon: ComputerIcon, label: "This screen" },
          mode,
        ];
  return (
    <div aria-hidden={hidden || undefined} className="ses-facts" data-hidden={hidden || undefined}>
      <ul aria-label="This session" className="ses-meta" data-part="meta">
        {facts.map((fact) => (
          <li key={fact.label}>
            <HugeiconsIcon aria-hidden="true" icon={fact.icon} size={16} strokeWidth={1.8} />
            {fact.label}
          </li>
        ))}
      </ul>
      <span className="ses-tip-after">
        <InfoTip content={factsTip(setup)} label="this session" placement="right" />
      </span>
    </div>
  );
}
