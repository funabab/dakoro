import type { SessionConfig } from "./types";

/**
 * The tab writes a heartbeat every minute (PRD 9.7). A record whose last
 * heartbeat is older than the timeout is Interrupted on whichever device
 * notices first; `None` (no heartbeat yet) is stale once the session has been
 * running for the timeout.
 */
export function isHeartbeatStale(
  lastHeartbeatAt: number | null,
  startedAt: number,
  now: number,
  config: Pick<SessionConfig, "heartbeatTimeoutSeconds">,
): boolean {
  const reference = lastHeartbeatAt ?? startedAt;
  return now - reference >= config.heartbeatTimeoutSeconds * 1000;
}
