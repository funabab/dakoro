import type { ReactNode } from "react";
import { Eri, type EriPose } from "../../shared/Eri";
import { SessionFrame } from "./SessionFrame";

/**
 * A page that stands where a session would be, when there is no session
 * to show here: another tab or device already has it (PRD 9.4). The bare
 * session frame, Eri the mascot (this is not Buddy talking), one title,
 * one sentence and one way out.
 */
export function SessionNotice({
  pose,
  title,
  children,
  action,
}: {
  pose: EriPose;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <SessionFrame>
      <section aria-labelledby="session-notice-title" className="ses-notice">
        <Eri pose={pose} size={136} />
        <h1 className="ses-notice__title" id="session-notice-title" tabIndex={-1}>
          {title}
        </h1>
        <p className="ses-notice__text">{children}</p>
        {action ? <div className="ses-notice__action">{action}</div> : null}
      </section>
    </SessionFrame>
  );
}
