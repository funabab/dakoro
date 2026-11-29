import { Button, Card, Input, TextField } from "@heroui/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { BuddyAvatar } from "../../landing-page/BuddyAvatar";

function partOfDay(hour: number) {
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/**
 * The dashboard's first card and the page's heading: the landing's closing
 * question, asked by Buddy. Typing a goal and pressing Start opens session
 * setup with the goal filled in (PRD 9.4). Offline, starting is paused
 * (PRD 9.18).
 */
export function StartCard({
  name,
  hour,
  recentGoals,
  offline,
  onStart,
}: {
  name: string;
  hour: number;
  recentGoals: readonly string[];
  offline: boolean;
  onStart?: () => void;
}) {
  return (
    <Card className="dash-start">
      <div className="dash-start__copy">
        <p className="app-eyebrow">
          good {partOfDay(hour)}, {name}
        </p>
        <h1 className="dash-start__title" id="dash-title">
          What are we getting done today?
        </h1>
      </div>
      <div className="dash-start__foot">
        <form
          className="dash-start__form"
          onSubmit={(event) => {
            event.preventDefault();
            onStart?.();
          }}
        >
          <TextField aria-label="What are you trying to get done?" isDisabled={offline} name="goal">
            <Input fullWidth placeholder="Say it or type it" />
          </TextField>
          <Button isDisabled={offline} size="lg" type="submit" variant="primary">
            Start session
            <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
          </Button>
        </form>
        {offline ? (
          <p className="dash-start__note">
            You're offline. Sessions need a connection to keep time honestly.
          </p>
        ) : recentGoals.length > 0 ? (
          <div className="dash-start__again">
            <span id="again-label">Again:</span>
            <ul aria-labelledby="again-label">
              {recentGoals.map((goal) => (
                <li key={goal}>
                  <Button onPress={onStart} size="sm" variant="outline">
                    {goal}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="dash-start__note">
            One task and a length is all Buddy needs. 25 minutes is a good first one.
          </p>
        )}
      </div>
      <div className="dash-start__buddy">
        <p className="deco-bubble deco-dither-shadow dash-start__line">
          {recentGoals.length > 0 ? "Ready when you are." : `Hi ${name}, I'm Buddy. Shall we?`}
        </p>
        <BuddyAvatar label="Buddy" seed="Kind" />
      </div>
    </Card>
  );
}
