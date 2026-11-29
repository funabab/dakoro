import { Card, Link } from "@heroui/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { EriEmpty } from "./EriEmpty";
import type { ActivityEntry } from "./types";

/** The newest entries of the activity log (PRD 9.12). */
export function ActivityCard({
  activity,
  onSeeAll,
}: {
  activity: readonly ActivityEntry[];
  onSeeAll?: () => void;
}) {
  return (
    <Card className="dash-list">
      <Card.Header className="dash-card__head">
        <Card.Title>Recent activity</Card.Title>
        {activity.length > 0 ? (
          <Link className="dash-card__more" onPress={onSeeAll}>
            See all
          </Link>
        ) : null}
      </Card.Header>
      <Card.Content>
        {activity.length === 0 ? (
          <EriEmpty pose="think" title="Nothing here yet">
            Everything you do in Dakoro is logged here, newest first. It's what streaks and awards
            are counted from.
          </EriEmpty>
        ) : (
          <ul className="rows">
            {activity.map((entry) => (
              <li className="rows__item" key={entry.id}>
                <span aria-hidden="true" className="rows__icon" data-tone={entry.tone}>
                  <HugeiconsIcon icon={entry.icon} size={18} strokeWidth={1.9} />
                </span>
                <span className="rows__main">
                  <strong>{entry.title}</strong>
                  {entry.detail ? <small>{entry.detail}</small> : null}
                </span>
                <span className="rows__time">{entry.when}</span>
              </li>
            ))}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}
