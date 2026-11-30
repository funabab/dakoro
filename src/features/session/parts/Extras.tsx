import {
  BrowserIcon,
  Cancel01Icon,
  ComputerIcon,
  Tick02Icon,
  WindowsOldIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InfoTip } from "../../../shared/InfoTip";
import { SESSION_TIPS } from "../tips";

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
          <i aria-hidden="true" className="ses-guide__badge">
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

export type Stretch = { kind: "on" | "off" | "idle"; minutes: number };

const KIND_LABEL: Record<Stretch["kind"], string> = {
  on: "On task",
  off: "Off task",
  idle: "Idle",
};

/**
 * What Buddy saw, as a picture: the session from start to end, coloured by
 * what each stretch was. Drawn from the in-memory activity log, which is
 * discarded with the session (PRD 9.7), so it only ever appears here.
 * The bar is one image to assistive tech, named with the totals; the key
 * under it repeats them for the eye, and its info tip sits in the key's
 * row, centred on it.
 */
export function SessionRibbon({ stretches }: { stretches: readonly Stretch[] }) {
  const totals = { on: 0, off: 0, idle: 0 };
  for (const stretch of stretches) totals[stretch.kind] += stretch.minutes;
  const kinds = (["on", "off", "idle"] as const).filter((kind) => totals[kind] > 0);
  const summary = kinds.map((kind) => `${KIND_LABEL[kind]} ${totals[kind]} min`).join(", ");
  return (
    <div className="ses-ribbon">
      <div aria-label={`What Buddy saw: ${summary}`} className="ses-ribbon__bar" role="img">
        {stretches.map((stretch, index) => (
          <i
            data-kind={stretch.kind}
            // biome-ignore lint/suspicious/noArrayIndexKey: stretches are a fixed, ordered list
            key={index}
            style={{ flexGrow: stretch.minutes }}
          />
        ))}
      </div>
      <div className="ses-ribbon__foot">
        <p aria-hidden="true" className="ses-ribbon__key">
          {kinds.map((kind) => (
            <span data-kind={kind} key={kind}>
              <i />
              {KIND_LABEL[kind]} <b>{totals[kind]} min</b>
            </span>
          ))}
        </p>
        <InfoTip content={SESSION_TIPS.ribbon} label="what Buddy saw" placement="right" />
      </div>
    </div>
  );
}
