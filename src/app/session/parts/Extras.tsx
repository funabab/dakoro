import {
  BrowserIcon,
  Cancel01Icon,
  ComputerIcon,
  Tick02Icon,
  WindowsOldIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

const SURFACES = [
  { icon: BrowserIcon, label: "Tab", ok: false },
  { icon: WindowsOldIcon, label: "Window", ok: false },
  { icon: ComputerIcon, label: "Entire screen", ok: true },
] as const;

/**
 * Shown after a wrong share or a cancelled prompt (PRD 9.6): the three
 * choices in Chrome's picker, with the one Buddy needs marked. The picture
 * does the explaining, so Buddy's words stay short.
 */
export function ShareGuide() {
  return (
    <ul aria-label="Choose Entire screen in Chrome's prompt" className="ses-guide">
      {SURFACES.map((surface) => (
        <li data-ok={surface.ok || undefined} key={surface.label}>
          <HugeiconsIcon aria-hidden="true" icon={surface.icon} size={22} strokeWidth={1.8} />
          <span>{surface.label}</span>
          <i aria-hidden="true">
            <HugeiconsIcon
              icon={surface.ok ? Tick02Icon : Cancel01Icon}
              size={12}
              strokeWidth={3.2}
            />
          </i>
        </li>
      ))}
    </ul>
  );
}
