import type { ReactNode } from "react";
import { Eri, type EriPose } from "../../shared/Eri";
import "../../shared/eri.css";
import "./errors.css";

/**
 * One full-page state: Eri, a heading, a line of plain words and the way
 * out. Used by the app gate's check failure, the root error boundary and
 * the 404 page, so every dead end looks like the same app.
 */
export function ErrorState({
  pose,
  title,
  headingId,
  children,
  actions,
}: {
  pose: EriPose;
  title: string;
  headingId: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="error-state">
      <Eri className="error-state__eri" pose={pose} size={152} />
      <h1 className="error-state__title" id={headingId} tabIndex={-1}>
        {title}
      </h1>
      <p className="error-state__text">{children}</p>
      {actions ? <div className="error-state__actions">{actions}</div> : null}
    </div>
  );
}
