import { Button, Card } from "@heroui/react";
import { useEffect, useState } from "react";
import { prefersReducedMotion } from "~/design-system/motion";
import { Emoji } from "../../design-system/Emoji";
import { BuddyAvatar } from "../../landing-page/BuddyAvatar";
import { ERI_AVATAR } from "./buddy-profile";

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * A look at what you're signing in to: Buddy's picture-in-picture card
 * mid-session, as on the landing's "Work. Buddy stays quiet." scene. A
 * picture of the product, not a control, so it is inert and hidden from
 * assistive tech; the timer ticks only when motion is allowed.
 */
export function BuddyGlimpse({ goal, className }: { goal?: string; className?: string }) {
  const [left, setLeft] = useState(24 * 60 + 12);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 25 * 60)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div aria-hidden="true" className={["glimpse", className].filter(Boolean).join(" ")} inert>
      <Card className="glimpse__card">
        <Card.Content className="glimpse__body">
          <div className="glimpse__who">
            <BuddyAvatar avatar={ERI_AVATAR} />
            <span className="glimpse__name">Buddy</span>
            <Emoji name="calm" size={22} />
          </div>
          {goal ? <p className="glimpse__goal">{goal}</p> : null}
          <div className="glimpse__time">
            <span className="glimpse__clock">{clock(left)}</span>
            <Button size="sm" variant="secondary">
              End
            </Button>
          </div>
        </Card.Content>
      </Card>
    </div>
  );
}
