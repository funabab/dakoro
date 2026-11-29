import { Alert, Button } from "@heroui/react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { ActivityCard } from "./ActivityCard";
import { StartCard } from "./StartCard";
import { StreakCard } from "./StreakCard";
import type { DashboardData } from "./types";
import { UpcomingCard } from "./UpcomingCard";

/**
 * The home screen (PRD 9.3): start a session, the streak and check-in
 * graph, upcoming routine occurrences and recent activity. Compact app
 * density. With nothing recorded yet, each card shows its own Eri.
 */
export function Dashboard({
  data,
  hour,
  offline = false,
  onStart,
  onSeeActivity,
}: {
  data: DashboardData;
  /** Local hour, for the greeting. */
  hour: number;
  offline?: boolean;
  onStart?: () => void;
  onSeeActivity?: () => void;
}) {
  return (
    <section aria-labelledby="dash-title" className="dash">
      <span className="dash__mark">
        <img alt="Dakoro" className="app-mark-light" height={32} src={lockupLight} width={125} />
        <img alt="Dakoro" className="app-mark-dark" height={32} src={lockupDark} width={125} />
      </span>
      {data.notifications === "off" ? (
        <Alert className="dash__notice" status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Let Buddy reach you</Alert.Title>
            <Alert.Description>
              When this tab is in the background and Buddy's window is closed, a notification is the
              only way Buddy can nudge you.
            </Alert.Description>
          </Alert.Content>
          <Button size="sm" variant="secondary">
            Turn on notifications
          </Button>
        </Alert>
      ) : null}
      <div className="dash__grid">
        <StartCard
          hour={hour}
          name={data.name}
          offline={offline}
          onStart={onStart}
          recentGoals={data.recentGoals}
        />
        <StreakCard
          checkIns={data.checkIns}
          doneToday={data.doneToday}
          streak={data.streak}
          today={data.today}
        />
        <UpcomingCard offline={offline} upcoming={data.upcoming} />
        <ActivityCard activity={data.activity} onSeeAll={onSeeActivity} />
      </div>
    </section>
  );
}
