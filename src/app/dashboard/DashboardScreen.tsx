import { ERI_AVATAR } from "../auth/buddy-profile";
import { useAppGate } from "../gate/AppGate";
import { useOnline } from "../shell/useOnline";
import { Dashboard } from "./Dashboard";
import type { DashboardData } from "./types";

/** Today's date in the user's own zone, as the check-in graph expects it. */
function localToday(now: Date) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * The dashboard as a first visit sees it: nothing recorded yet, so every
 * card shows its own Eri. The account's Buddy name greets the user. Real
 * data and session setup land with the session work; until then the empty
 * state is the only one the app can honestly show.
 */
export function DashboardScreen() {
  const { buddy } = useAppGate();
  const online = useOnline();
  const now = new Date();
  const data: DashboardData = {
    name: buddy?.userName ?? "Friend",
    avatar: buddy?.avatar ?? ERI_AVATAR,
    streak: 0,
    doneToday: false,
    checkIns: [],
    today: localToday(now),
    upcoming: [],
    activity: [],
  };

  return <Dashboard data={data} hour={now.getHours()} offline={!online} />;
}
