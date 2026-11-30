import { Alert, Button, Input, Label, TextField } from "@heroui/react";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import {
  type BuddyAvatarChoice,
  DEFAULT_BUDDY_AVATAR,
  DEFAULT_BUDDY_NAME,
} from "../../shared/buddy/avatar";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { BuddyAvatarPicker } from "../../shared/buddy/BuddyAvatarPicker";
import { InfoTip } from "../../shared/InfoTip";
import {
  type BuddyProfile,
  buddyProfileSchema,
  DEFAULT_BUDDY_PROFILE,
} from "../auth/buddy-profile";
import { type FrameStepId, OnboardingFrame } from "./OnboardingFrame";

/** Long enough for a name, short enough for the dashboard's greeting. */
const NAME_MAX = 24;

function messageFor(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

export interface BuddySetupStepProps {
  /** Writes the profile to `users/{uid}` and completes the step. */
  onSave: (profile: BuddyProfile) => Promise<void>;
  /** Start from this (previews, or a return visit). */
  initial?: { name?: string; avatar?: BuddyAvatarChoice };
  /** Steps finished before this one, for the tracker. */
  done?: readonly FrameStepId[];
  /** Offer the CC BY 4.0 styles (development; the credits page is missing). */
  allowCreditStyles?: boolean;
}

/**
 * Onboarding step: Buddy setup (PRD 9.1 step 5, optional). The avatar being
 * picked sits on top at full size, then the name Buddy calls the user, then
 * the picker, then Skip and Continue. Everything has a default (Eri,
 * "Friend"), so Skip changes nothing. One column with fixed heights: picking,
 * switching style or scrolling moves nothing.
 *
 * Both actions write the account record, so a failed write keeps the user on
 * this screen with the reason and the same choices; nothing is lost.
 */
export function BuddySetupStep({
  onSave,
  initial,
  done = [],
  allowCreditStyles,
}: BuddySetupStepProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [avatar, setAvatar] = useState<BuddyAvatarChoice>(initial?.avatar ?? DEFAULT_BUDDY_AVATAR);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mounted = useRef(false);

  // Set on setup, cleared on cleanup: React's development double-invoke runs
  // setup → cleanup → setup, so the cleanup must not leave the flag false.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function save(profile: BuddyProfile) {
    if (saving) return;
    setSaving(true);
    setProblem(null);
    void onSave(profile).then(
      () => {
        // The gate completes the step and unmounts this screen.
      },
      (reason: unknown) => {
        if (!mounted.current) return;
        setSaving(false);
        setProblem(messageFor(reason));
      },
    );
  }

  function continueWithChoice() {
    const parsed = buddyProfileSchema.safeParse({
      userName: name.trim() || DEFAULT_BUDDY_NAME,
      avatar,
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "That name doesn't work.");
      return;
    }
    save(parsed.data);
  }

  return (
    <OnboardingFrame current="buddy-setup" done={done}>
      <form
        aria-labelledby="buddy-title"
        className="buddy-step"
        onSubmit={(event) => {
          event.preventDefault();
          continueWithChoice();
        }}
      >
        <BuddyAvatar avatar={avatar} className="buddy-step__face" size={104} />
        <h1 className="app-title" id="buddy-title" tabIndex={-1}>
          Meet Buddy
        </h1>
        <TextField className="buddy-step__name" isDisabled={saving} name="name">
          <Label>
            <span className="info-line">
              <span>Buddy calls you</span>
              <InfoTip
                content={{
                  text: 'The name Buddy uses when it talks to you during sessions, like "Ready when you are, Tola". You can change it later in Settings.',
                }}
                label="Buddy calls you"
              />
            </span>
          </Label>
          <Input
            autoComplete="given-name"
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            placeholder={DEFAULT_BUDDY_NAME}
            value={name}
          />
        </TextField>
        <p className="buddy-step__look info-line">
          <span>Buddy&apos;s look</span>
          <InfoTip
            content={{
              text: "How Buddy looks in sessions and in its small window. Eri, Dakoro's mascot, is the default. Change it any time in Settings.",
            }}
            label="Buddy's look"
          />
        </p>
        <BuddyAvatarPicker
          allowCreditStyles={allowCreditStyles}
          onChange={setAvatar}
          value={avatar}
        />
        {problem ? (
          <Alert className="buddy-step__problem" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Buddy couldn&apos;t save that</Alert.Title>
              <Alert.Description>{problem}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        <div className="buddy-step__actions">
          <Button
            isDisabled={saving}
            onPress={() => save(DEFAULT_BUDDY_PROFILE)}
            size="lg"
            variant="ghost"
          >
            Skip
          </Button>
          <Button isPending={saving} size="lg" type="submit" variant="primary">
            Continue
            <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
          </Button>
        </div>
      </form>
    </OnboardingFrame>
  );
}
