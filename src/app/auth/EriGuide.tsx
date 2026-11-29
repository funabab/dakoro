import { useState } from "react";
import { Eri, type EriPose } from "../Eri";
import type { SignInAttention, SignInStatus } from "./SignInForm";

const REACTION: Record<string, { pose: EriPose; line: string }> = {
  idle: { pose: "wave", line: "Hi, I'm Eri. I'll walk you through setup." },
  google: { pose: "cheer", line: "Good pick. Your streak follows you anywhere." },
  guest: { pose: "point", line: "That works too. It all stays in this browser." },
  pending: { pose: "think", line: "Finish up in the Google window." },
  error: { pose: "think", line: "Hmm. Let's give that another go." },
};

/** Eri's pose and line for the sign-in state and the button in focus. */
export function useEriReaction(status: SignInStatus) {
  const [attention, setAttention] = useState<SignInAttention>(null);
  const key = status.kind === "idle" ? (attention ?? "idle") : status.kind;
  const reaction = REACTION[key] ?? REACTION.idle;
  return { ...reaction, key, setAttention } as {
    pose: EriPose;
    line: string;
    key: string;
    setAttention: (target: SignInAttention) => void;
  };
}

/**
 * Eri with a speech bubble that reacts to the sign-in buttons. Decorative:
 * everything Eri says is also plain text on the screen.
 */
export function EriGuide({
  pose,
  line,
  reactionKey,
  size = 120,
  className,
  flip,
  tail,
}: {
  pose: EriPose;
  line: string;
  reactionKey: string;
  size?: number;
  className?: string;
  flip?: boolean;
  /** Which edge of the bubble the tail leaves from (default: bottom). */
  tail?: "left" | "right";
}) {
  return (
    <div aria-hidden="true" className={["eri-guide", className].filter(Boolean).join(" ")}>
      <p
        className="app-bubble deco-bubble deco-dither-shadow"
        data-enter
        data-tail={tail}
        key={line}
      >
        {line}
      </p>
      <span className="eri-guide__pose" key={reactionKey}>
        <Eri flip={flip} pose={pose} size={size} />
      </span>
    </div>
  );
}
