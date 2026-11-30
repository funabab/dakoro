export const NAV_SCROLL_LOCK_EVENT = "dakoro:nav-scroll-lock";

export type NavScroll = { anchor: number; hidden: boolean; raised: boolean };

export const INITIAL_NAV_SCROLL: NavScroll = { anchor: 0, hidden: false, raised: false };

/** Compare against the last committed position so small deltas can accumulate. */
export function getNavScroll(previous: NavScroll, scrollY: number): NavScroll {
  const y = Math.max(0, scrollY);
  const raised = y > 24;

  if (y <= 240) {
    return { anchor: y, hidden: false, raised };
  }
  if (Math.abs(y - previous.anchor) <= 6) {
    return { ...previous, raised };
  }
  return { anchor: y, hidden: y > previous.anchor, raised };
}
