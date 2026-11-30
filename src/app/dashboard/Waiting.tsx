import { Spinner } from "@heroui/react";
import type { ReactNode } from "react";

/**
 * A list that is still being read (PRD 9.3). It takes exactly the room of
 * what a first visit shows there, by laying that out invisibly underneath
 * the waiting line, so the answer landing moves nothing below it: the
 * loading state can never drift from the empty state's size, at any width.
 */
export function Waiting({
  label,
  children,
  className,
}: {
  /** What is being read: "Getting your routines…". */
  label: string;
  /** The empty state this stands in for; laid out, never shown or read. */
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `dash-waiting ${className}` : "dash-waiting"}>
      <div aria-hidden="true" className="dash-waiting__room" inert>
        {children}
      </div>
      <p className="dash-waiting__line" role="status">
        <Spinner color="current" size="sm" />
        {label}
      </p>
    </div>
  );
}
