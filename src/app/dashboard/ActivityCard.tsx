import { Button, Card, Link } from "@heroui/react";
import { RowIcon } from "../activity/RowIcon";
import { EriEmpty } from "./EriEmpty";
import type { ActivityEntry } from "./types";
import { Waiting } from "./Waiting";

/** The five newest entries of the activity log (PRD 9.12); the rest is on the Activity page. */
export function ActivityCard({
  activity,
  status = "ready",
  onRetry,
  onSeeAll,
}: {
  activity: readonly ActivityEntry[];
  /** The first read is running, or it failed (PRD 9.3). */
  status?: "loading" | "ready" | "error";
  onRetry?: () => void;
  onSeeAll?: () => void;
}) {
  return (
    <Card className="dash-list">
      <Card.Header className="dash-card__head">
        <Card.Title>Recent activity</Card.Title>
        {status === "ready" && activity.length > 0 ? (
          <Link className="dash-card__more" onPress={onSeeAll}>
            See all
          </Link>
        ) : null}
      </Card.Header>
      <Card.Content>
        {status === "loading" ? (
          <Waiting label="Getting your activity…">
            <NothingYet />
          </Waiting>
        ) : status === "error" ? (
          <div role="alert">
            <EriEmpty
              action={
                <Button onPress={onRetry} size="sm" variant="secondary">
                  Try again
                </Button>
              }
              pose="oops"
              title="Couldn't load your activity"
            >
              Check your connection and try again.
            </EriEmpty>
          </div>
        ) : activity.length === 0 ? (
          <NothingYet />
        ) : (
          <ul className="rows">
            {activity.slice(0, 5).map((entry) => (
              <li className="rows__item" key={entry.id}>
                <RowIcon row={entry} />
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

function NothingYet() {
  return (
    <EriEmpty pose="think" title="Nothing here yet">
      Everything you do in Dakoro is logged here.
    </EriEmpty>
  );
}
