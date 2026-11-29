import { Button, Card, Chip } from "@heroui/react";
import { useState } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { Emoji } from "../../design-system/Emoji";
import { Eri, type EriPose } from "../Eri";
import { ThemeButton } from "../onboarding/OnboardingFrame";
import { BuddyGlimpse } from "./BuddyGlimpse";
import { type SignInAttention, SignInForm, type SignInStatus } from "./SignInForm";

const WEEK = [2, 1, 3, 1, 2, 2, 0] as const;

/** Eri's silent reaction to the sign-in state and the button in focus. */
const POSE: Record<string, EriPose> = {
  idle: "wave",
  google: "cheer",
  guest: "point",
  pending: "think",
  error: "think",
};

/**
 * The sign-in screen: a calm sign-in column beside a stage that shows a
 * session in progress, so it's clear what you're signing in to. Eri never
 * speaks here (owner, round 2); it only changes pose.
 */
export function SignInGlimpse({
  status,
  onGoogle,
  onGuest,
}: {
  status: SignInStatus;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  const [attention, setAttention] = useState<SignInAttention>(null);
  const reaction = status.kind === "idle" ? (attention ?? "idle") : status.kind;
  return (
    <div className="sig">
      <div className="sig__side">
        <header className="sig__bar">
          <span className="app-frame__mark">
            <img
              alt="Dakoro"
              className="app-mark-light"
              height={40}
              src={lockupLight}
              width={156}
            />
            <img alt="Dakoro" className="app-mark-dark" height={40} src={lockupDark} width={156} />
          </span>
          <ThemeButton />
        </header>
        <main aria-labelledby="sign-in-title" className="sig__main" data-enter id="main">
          <span className="sig__eri" key={reaction}>
            <Eri pose={POSE[reaction] ?? "wave"} size={76} />
          </span>
          <h1 className="sig__title" id="sign-in-title">
            Your seat&rsquo;s ready.
          </h1>
          <SignInForm
            onAttention={setAttention}
            onGoogle={onGoogle}
            onGuest={onGuest}
            status={status}
          />
        </main>
      </div>

      <aside aria-label="What a session looks like" className="sig__stage paper-grain" data-enter>
        <div aria-hidden="true" className="sig__desk" inert>
          <div className="sig__screen">
            <div className="sig__tabs">
              <span data-active>Your electricity bill</span>
              <span>Just one more video</span>
            </div>
            <div className="sig__page">
              <strong>Your electricity bill</strong>
              <small>November · account ending 4821</small>
              <b>£48.20</b>
              <i />
              <i />
              <em>Pay now</em>
            </div>
          </div>
          <BuddyGlimpse className="sig__pip" goal="Pay the electricity bill" />
          <Card className="sig__streak">
            <Card.Content>
              <p className="sig__streak-count">
                <Emoji name="fire" size={22} />
                12 days
              </p>
              <ol className="sig__week">
                {WEEK.map((level, day) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed week of seven days
                  <li data-level={level} key={day} />
                ))}
              </ol>
            </Card.Content>
          </Card>
          <Card className="sig__routine">
            <Card.Content>
              <div>
                <Chip color="accent" size="sm" variant="soft">
                  Due now
                </Chip>
                <p>Morning reading</p>
              </div>
              <Button size="sm" variant="primary">
                Join
              </Button>
            </Card.Content>
          </Card>
        </div>
      </aside>
    </div>
  );
}
