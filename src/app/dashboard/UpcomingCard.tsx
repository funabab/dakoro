import { Button, Card, Chip } from "@heroui/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SoonTooltip } from "../SoonTooltip";
import { EriEmpty } from "./EriEmpty";
import type { Occurrence } from "./types";

/**
 * Upcoming routine occurrences (PRD 9.11): Join from the start time until
 * the join window closes (highlighted while due), Skip only before the
 * start. Both need trusted time, so they pause offline (PRD 9.18).
 */
export function UpcomingCard({
  upcoming,
  offline,
}: {
  upcoming: readonly Occurrence[];
  offline: boolean;
}) {
  return (
    <Card className="dash-list dash-list--upcoming">
      <Card.Header className="dash-card__head">
        <Card.Title>Up next</Card.Title>
      </Card.Header>
      <Card.Content>
        {upcoming.length === 0 ? (
          <EriEmpty
            action={
              <SoonTooltip className="dash-list__disabled" label="Create a routine" placement="top">
                <Button isDisabled size="sm" variant="secondary">
                  <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2.2} />
                  Create a routine
                </Button>
              </SoonTooltip>
            }
            flip
            pose="point"
            title="No routines yet"
          >
            A routine is a session on a schedule. Buddy has it ready at the time you pick.
          </EriEmpty>
        ) : (
          <>
            <ul className="rows">
              {upcoming.map((item) => (
                <li className="rows__item" data-due={item.due || undefined} key={item.id}>
                  <span className="rows__when">{item.when}</span>
                  <span className="rows__main">
                    <strong>{item.name}</strong>
                    <small>{item.setup}</small>
                  </span>
                  {item.due ? (
                    <span className="rows__actions">
                      <Chip color="accent" size="sm" variant="soft">
                        {item.closesIn} min left
                      </Chip>
                      <Button isDisabled={offline} size="sm" variant="primary">
                        Join
                      </Button>
                    </span>
                  ) : (
                    <Button
                      aria-label={`Skip ${item.name}, ${item.when}`}
                      isDisabled={offline}
                      size="sm"
                      variant="ghost"
                    >
                      Skip
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <Button className="rows__add" variant="ghost">
              <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2.2} />
              New routine
            </Button>
          </>
        )}
      </Card.Content>
    </Card>
  );
}
