import { Button, Input, Label, TextField } from "@heroui/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { type BuddyAvatarChoice, DEFAULT_BUDDY_AVATAR, DEFAULT_BUDDY_NAME } from "../buddy/avatar";
import { BuddyAvatar } from "../buddy/BuddyAvatar";
import { BuddyAvatarPicker } from "../buddy/BuddyAvatarPicker";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { type FrameStepId, OnboardingFrame } from "./OnboardingFrame";

/** What the step hands back: the name Buddy uses and Buddy's avatar. */
export interface BuddySetup {
  name: string;
  avatar: BuddyAvatarChoice;
}

/** Long enough for a name, short enough for the dashboard's greeting. */
const NAME_MAX = 24;

/**
 * Onboarding step: Buddy setup (PRD 9.1 step 5, optional). The avatar
 * being picked sits on top at full size, then the name Buddy calls the
 * user, then the picker, then Skip and Continue. Everything has a
 * default (Eri, "Friend"), so Skip changes nothing. One column with fixed
 * heights: picking, switching style or scrolling moves nothing.
 */
export function BuddySetupStep({
  initial,
  done = [],
  onContinue,
  onSkip,
}: {
  /** Start from this (previews, or a return visit). */
  initial?: Partial<BuddySetup>;
  done?: readonly FrameStepId[];
  onContinue?: (setup: BuddySetup) => void;
  onSkip?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [avatar, setAvatar] = useState(initial?.avatar ?? DEFAULT_BUDDY_AVATAR);
  return (
    <OnboardingFrame current="buddy-setup" done={done}>
      <form
        aria-labelledby="buddy-title"
        className="buddy-step"
        onSubmit={(event) => {
          event.preventDefault();
          onContinue?.({ name: name.trim() || DEFAULT_BUDDY_NAME, avatar });
        }}
      >
        <span className="buddy-step__look">
          <BuddyAvatar avatar={avatar} className="buddy-step__face" size={104} />
          <InfoTip about="Buddy's look">{TIPS.buddyLook}</InfoTip>
        </span>
        <h1 className="app-title" id="buddy-title">
          Meet Buddy
        </h1>
        <TextField className="buddy-step__name" name="name">
          <span className="buddy-step__label">
            <Label>Buddy calls you</Label>
            <InfoTip about="Buddy calls you">{TIPS.buddyCallsYou}</InfoTip>
          </span>
          <Input
            autoComplete="given-name"
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            placeholder={DEFAULT_BUDDY_NAME}
            value={name}
          />
        </TextField>
        <BuddyAvatarPicker onChange={setAvatar} value={avatar} />
        <div className="buddy-step__actions">
          <Button onPress={onSkip} size="lg" variant="ghost">
            Skip
          </Button>
          <Button size="lg" type="submit" variant="primary">
            Continue
            <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
          </Button>
        </div>
      </form>
    </OnboardingFrame>
  );
}
