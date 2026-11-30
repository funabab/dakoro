import { useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { takeFreshAwards } from "../awards/fresh";
import { AchievementsPage } from "./AchievementsPage";
import { useAchievementsData } from "./useAchievementsData";

/**
 * The Achievements screen wired to the progress API. The route's two
 * optional links choose the detail to open and the awards to mark "New"
 * after a celebration.
 */
export function AchievementsScreen({
  award,
  fresh,
  onAwardClosed,
}: {
  /** The award to open, from an activity row. */
  award?: string;
  /** Comma-separated ids just celebrated, marked "New". */
  fresh?: string;
  /** The linked award's detail closed: clear the link from the URL. */
  onAwardClosed?: () => void;
}) {
  const auth = useAuth();
  const data = useAchievementsData(auth.user?.uid ?? null);
  // The dashboard's carousel names its awards in the link; a session's end
  // leaves its own waiting for this tab. Taken once, when the screen opens.
  const [fromSession] = useState(takeFreshAwards);
  const fromLink = fresh
    ? fresh
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : [];
  const freshIds = [...new Set([...fromLink, ...fromSession])];

  return (
    <AchievementsPage
      awards={data.awards}
      fresh={freshIds}
      history={data.history.items}
      initial={award}
      onAwardClosed={onAwardClosed}
      onRetry={data.retry}
      status={data.status}
    />
  );
}
