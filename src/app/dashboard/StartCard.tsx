import { Button, Card } from "@heroui/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { BuddyAvatar } from "../../landing-page/BuddyAvatar";
import type { BuddyAvatarProfile } from "../auth/buddy-profile";
import { SoonTooltip } from "../SoonTooltip";

function partOfDay(hour: number) {
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/**
 * The dashboard's first card and the page's heading: the landing's closing
 * question, asked by Buddy. Session setup is not built yet, so Start stays
 * visible but disabled, with the reason. The goal field and the "Again:"
 * chips wait for the owner's decision.
 */
export function StartCard({
  name,
  hour,
  avatar,
}: {
  name: string;
  hour: number;
  avatar: BuddyAvatarProfile;
}) {
  return (
    <Card className="dash-start">
      <div className="dash-start__copy">
        <p className="app-eyebrow">
          good {partOfDay(hour)}, {name}
        </p>
        <h1 className="dash-start__title" id="dash-title" tabIndex={-1}>
          What are we getting done today?
        </h1>
      </div>
      <div className="dash-start__foot">
        <SoonTooltip className="dash-start__disabled" label="Start session" placement="top">
          <Button isDisabled size="lg" variant="primary">
            Start session
            <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
          </Button>
        </SoonTooltip>
        <p className="dash-start__note">
          One task and a length is all Buddy needs. 25 minutes is a good first one.
        </p>
      </div>
      <div className="dash-start__buddy">
        <p className="deco-bubble deco-dither-shadow dash-start__line">
          Hi {name}, I&apos;m Buddy. Shall we?
        </p>
        <BuddyAvatar avatar={avatar} label="Buddy" />
      </div>
    </Card>
  );
}
