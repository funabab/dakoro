import { createFileRoute } from "@tanstack/react-router";
import { AchievementsScreen } from "../features/achievements/AchievementsScreen";

export interface AchievementsSearch {
  /** Open this award's detail (links from the activity log). */
  award?: string;
  /** Award ids just celebrated, comma-separated, marked "New". */
  fresh?: string;
}

/** The two optional links into the page; anything else is ignored. */
export function validateAchievementsSearch(search: Record<string, unknown>): AchievementsSearch {
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
  return { award: text(search.award), fresh: text(search.fresh) };
}

export const Route = createFileRoute("/app/achievements")({
  validateSearch: validateAchievementsSearch,
  component: AchievementsRoute,
});

function AchievementsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AchievementsScreen
      award={search.award}
      fresh={search.fresh}
      onAwardClosed={() => {
        if (search.award === undefined) return;
        void navigate({
          replace: true,
          search: (previous) => ({ ...previous, award: undefined }),
        });
      }}
    />
  );
}
