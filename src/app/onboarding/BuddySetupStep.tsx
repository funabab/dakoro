import { Alert, Button, Description, Input, Label, TextField } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import {
  type BuddyProfile,
  buddyProfileSchema,
  DEFAULT_BUDDY_PROFILE,
} from "../auth/buddy-profile";
import { type FrameStepId, OnboardingFrame, StepColumn } from "./OnboardingFrame";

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
  /** The name to start from; the default is the PRD's "Friend". */
  initialName?: string;
  /** Steps finished before this one, for the tracker. */
  done?: readonly FrameStepId[];
}

/**
 * PRD 9.1 step 5, optional. The avatar picker arrives with the approved
 * design; the name is enough to be a real choice here. Skip writes the
 * defaults, so an account that skips never sees this step again (PRD: every
 * field has a default). Added straight from a click, not from a timer.
 *
 * Plain functional UI until its own design leaves review; it uses the shared
 * step frame so the flow keeps one look.
 */
export function BuddySetupStep({
  onSave,
  initialName = DEFAULT_BUDDY_PROFILE.userName,
  done,
}: BuddySetupStepProps) {
  const [userName, setUserName] = useState(initialName);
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
        // The gate completes the step and unmounts this screen; nothing to do.
      },
      (reason: unknown) => {
        if (!mounted.current) return;
        setSaving(false);
        setProblem(messageFor(reason));
      },
    );
  }

  function continueWithName() {
    const parsed = buddyProfileSchema.safeParse({
      userName,
      avatar: DEFAULT_BUDDY_PROFILE.avatar,
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "That name doesn't work.");
      return;
    }
    save(parsed.data);
  }

  return (
    <OnboardingFrame current="buddy-setup" done={done}>
      <StepColumn
        actions={
          <>
            <Button isPending={saving} onPress={continueWithName} variant="primary">
              Continue
            </Button>
            <Button
              isDisabled={saving}
              onPress={() => save(DEFAULT_BUDDY_PROFILE)}
              variant="secondary"
            >
              Skip for now
            </Button>
          </>
        }
        eri="wave"
        line="Pick the name Buddy calls you by. You can change its look later, in Settings."
        title="Meet Buddy"
        titleId="buddy-setup-title"
      >
        <TextField isDisabled={saving} value={userName} onChange={setUserName}>
          <Label>What should Buddy call you?</Label>
          <Input fullWidth placeholder={DEFAULT_BUDDY_PROFILE.userName} />
          <Description>Up to 40 characters. Buddy calls you this out loud.</Description>
        </TextField>
        {problem ? (
          <Alert className="mt-3" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Buddy couldn&apos;t save that</Alert.Title>
              <Alert.Description>{problem}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
      </StepColumn>
    </OnboardingFrame>
  );
}
