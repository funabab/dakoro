import { useBlocker } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Holds an in-app navigation or a tab close while a session record exists
 * (PRD 9.4: a session is the only thing to do in this tab until it ends).
 * The caller decides what to do with the blocked navigation.
 */
export function useLeaveGuard(active: boolean) {
  const shouldBlock = useCallback(() => active, [active]);
  return useBlocker({
    shouldBlockFn: shouldBlock,
    enableBeforeUnload: shouldBlock,
    disabled: !active,
    withResolver: true,
  });
}
