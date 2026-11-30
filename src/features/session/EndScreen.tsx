import { Button, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import { Eri } from "../../shared/Eri";
import { useGuestSignIn } from "../auth/GuestSignIn";
import { AwardBadge, type EarnedAward } from "../awards/AwardBadge";
import { useAwardConfetti } from "../awards/confetti";
import { BuddyPortrait } from "./BuddyFace";
import { SAVE_FAILED_LINE, SAVED_OFFLINE_LINE, SAVING_LINE, timeLeftClock } from "./copy";
import { type EndStep, endTurn, outcomeLine } from "./end";
import type { SessionContext, SessionQuestion } from "./machine/types";
import { ContinueActions, GuestActions, NextAction, YesNoActions } from "./parts/Actions";
import { Composer } from "./parts/Composer";
import { ExtendActions } from "./parts/ExtendActions";
import { GuestNote } from "./parts/Resting";
import { SessionStage } from "./SessionStage";
import { SESSION_TIPS } from "./tips";
import type { BuddyLook, SessionClock, SessionSetup, Turn } from "./types";

/** Where the end flow is inside the machine, flattened for the view. */
export type EndPhase =
  | "settle"
  | "judging"
  | "awaiting"
  | "encouraging"
  | "congratulating"
  | "saving"
  | "finished";

export interface EndVoice {
  listening: boolean;
  secondsLeft?: number;
  start(): void;
  stop(): void;
  cancel(): void;
}

export interface EndScreenProps {
  context: SessionContext;
  phase: EndPhase;
  setup: SessionSetup;
  look?: BuddyLook;
  title?: string;
  clock: SessionClock;
  online: boolean;
  voiceReady: boolean;
  voice: EndVoice;
  step: EndStep;
  /** Buddy's streamed congratulation, revealed with its voice (PRD 9.9). */
  caption?: string;
  /**
   * The congratulation has started but none of it can be shown yet: its
   * voice is still getting the first line ready, or the words wait until
   * they have been said. Buddy keeps thinking; the settled line and Done
   * wait with it, even after the save has started.
   */
  captionWaiting?: boolean;
  awards: readonly EarnedAward[];
  /**
   * Done was pressed before the awards check answered. Only a press shows
   * the progress line: Done itself never comes and goes.
   */
  awardsLoading: boolean;
  onDidFinish(finished: boolean): void;
  onFinishedAnyway(finishedAnyway: boolean): void;
  onWhatGotInTheWay(answer: string): void;
  /** Leave "What got in the way?" unanswered. */
  onSkipWhatGotInTheWay?(): void;
  onExtend(minutes: number): void;
  onContinue(): void;
  onEnd(): void;
  onDone(): void;
  onAwardsContinue(): void;
  onGuestLater(): void;
  onBack(): void;
  onRetrySave(): void;
  /** The cloud model's limit stopped the watching (PRD 9.6): the end line says so. */
  cloudLimited?: boolean;
}

/**
 * The end of a session (PRD 9.7): Buddy's thinking state, the judge's
 * verdict turned into a question, "What got in the way?", Extend or
 * Continue, the interruption and technical pages, then the awards moment
 * and the guest reminder. It draws the same stage as the session, so the
 * title, goal, facts and face never move; only the words, the controls and
 * the moment change.
 */
export function EndScreen({
  context,
  phase,
  setup,
  look,
  title,
  clock,
  online,
  voiceReady,
  voice,
  step,
  caption,
  captionWaiting = false,
  awards,
  awardsLoading,
  onDidFinish,
  onFinishedAnyway,
  onWhatGotInTheWay,
  onSkipWhatGotInTheWay,
  onExtend,
  onContinue,
  onEnd,
  onDone,
  onAwardsContinue,
  onGuestLater,
  onBack,
  onRetrySave,
  cloudLimited = false,
}: EndScreenProps) {
  // The guest reminder signs in through the same upgrade seam as the
  // sidebar card, so the anonymous user is linked and never replaced.
  const signIn = useGuestSignIn();
  const failed = context.saveError !== null;
  const saving = phase === "saving";
  // The congratulation streams like every reply: its words take over the
  // bubble as the voice starts them (PRD 9.9), and the dots fill the gap
  // before the first line. That gap can outlast the congratulating phase (a
  // cold voice model took 16 seconds in review), so a reply still waiting on
  // its audio keeps the thinking state, and holds back the settled line,
  // even after the save has started. An empty bubble is never shown.
  const waiting =
    captionWaiting &&
    caption === undefined &&
    !failed &&
    (phase === "saving" || phase === "finished");
  const thinking =
    phase === "settle" ||
    phase === "judging" ||
    phase === "encouraging" ||
    (phase === "congratulating" && caption === undefined) ||
    waiting;

  if (step === "awards") {
    return (
      <SessionStage
        actions={<NextAction label="Continue" onPress={onAwardsContinue} />}
        buddy={look}
        clock={clock}
        moment={{
          art: <AwardsMoment awards={awards} />,
          title: `${awards.length} new ${awards.length === 1 ? "award" : "awards"}`,
          about: "awards",
          tip: SESSION_TIPS.awards,
        }}
        resting={<BuddyPortrait look={look} mood="cheer" size={88} />}
        setup={setup}
        status="none"
        title={title}
        turns={[]}
      />
    );
  }

  if (step === "guest") {
    return (
      <>
        <SessionStage
          actions={
            <GuestActions onLater={onGuestLater} onSignIn={signIn.start} pending={signIn.pending} />
          }
          buddy={look}
          clock={clock}
          quiet
          resting={<GuestNote />}
          setup={setup}
          status="none"
          title={title}
          turns={[]}
        />
        {signIn.dialog}
      </>
    );
  }

  const turn =
    phase === "awaiting"
      ? endTurn(context, online)
      : caption !== undefined
        ? { id: "caption", who: "buddy" as const, text: caption }
        : phase === "congratulating" || waiting
          ? null
          : outcomeTurn(context, online, saving, cloudLimited);
  const turns: Turn[] = turn ? [turn] : [];
  const completed = context.outcome === "completed";
  // The celebrating face waits until the words are done, as it did while
  // the reply was only a thinking state.
  const status = completed && !thinking && caption === undefined ? "done" : "none";
  const moment =
    context.outcome === "technical-issue" ? { art: <Eri pose="oops" size={152} /> } : undefined;

  let actions: ReactNode = null;
  if (failed) {
    actions = (
      <div className="ses-actions">
        <Button onPress={onRetrySave} size="lg" variant="primary">
          Try saving again
        </Button>
        <Button onPress={onBack} size="lg" variant="secondary">
          Back to dashboard
        </Button>
      </div>
    );
  } else if (thinking || phase === "congratulating") {
    // The congratulation is still being written or spoken; the save gets
    // the next step, so there is nothing to press yet.
    actions = null;
  } else if (phase === "awaiting") {
    actions = awaitActions({
      context,
      setup,
      voiceReady,
      voice,
      onDidFinish,
      onFinishedAnyway,
      onWhatGotInTheWay,
      onSkipWhatGotInTheWay,
      onExtend,
      onContinue,
      onEnd,
    });
  } else if (awardsLoading) {
    actions = (
      <div className="ses-actions">
        <Spinner color="current" size="sm" />
        <span>Checking for new awards</span>
      </div>
    );
  } else {
    const back = context.outcome === "interrupted" || context.outcome === "technical-issue";
    actions = (
      <NextAction label={back ? "Back to dashboard" : "Done"} onPress={back ? onBack : onDone} />
    );
  }

  return (
    <SessionStage
      actions={actions}
      buddy={look}
      clock={clock}
      moment={moment}
      setup={setup}
      status={status}
      thinking={thinking}
      title={title}
      turns={turns}
    />
  );
}

/** The end message, with the save state when it did not go through. */
function outcomeTurn(
  context: SessionContext,
  online: boolean,
  saving: boolean,
  cloudLimited: boolean,
): Turn | null {
  const line = outcomeLine(context, cloudLimited);
  if (!line) return null;
  const save =
    context.saveError === null ? "" : ` ${online ? SAVE_FAILED_LINE : SAVED_OFFLINE_LINE}`;
  return {
    id: "outcome",
    who: "buddy",
    text: `${line}${save}`,
    extra:
      saving && context.saveError === null ? (
        <p className="ses-save-note" role="status">
          <Spinner color="current" size="sm" /> <span>{SAVING_LINE}</span>
        </p>
      ) : undefined,
  };
}

function awaitActions({
  context,
  setup,
  voiceReady,
  voice,
  onDidFinish,
  onFinishedAnyway,
  onWhatGotInTheWay,
  onSkipWhatGotInTheWay,
  onExtend,
  onContinue,
  onEnd,
}: {
  context: SessionContext;
  setup: SessionSetup;
  voiceReady: boolean;
  voice: EndVoice;
  onDidFinish(finished: boolean): void;
  onFinishedAnyway(finishedAnyway: boolean): void;
  onWhatGotInTheWay(answer: string): void;
  onSkipWhatGotInTheWay?(): void;
  onExtend(minutes: number): void;
  onContinue(): void;
  onEnd(): void;
}): ReactNode {
  const question: SessionQuestion | null = context.question;
  switch (question) {
    case "did-finish":
      return <YesNoActions onNo={() => onDidFinish(false)} onYes={() => onDidFinish(true)} />;
    case "did-i-get-it-wrong":
      return (
        <YesNoActions onNo={() => onFinishedAnyway(false)} onYes={() => onFinishedAnyway(true)} />
      );
    case "what-got-in-the-way":
      return (
        <Composer
          about="this question"
          label="What got in the way"
          listening={voice.listening}
          onCancel={voice.cancel}
          // The question never traps the session: End is always one press
          // away, as it is on every other end-of-session step (PRD 9.7).
          onEnd={onEnd}
          onMic={voice.start}
          onSend={onWhatGotInTheWay}
          onSkip={onSkipWhatGotInTheWay}
          onStop={voice.stop}
          placeholder={voiceReady ? "Type it, or tap the mic" : "Type it here"}
          secondsLeft={voice.listening ? voice.secondsLeft : undefined}
          skipLabel={onSkipWhatGotInTheWay ? "Skip" : undefined}
          tip={SESSION_TIPS.blocker}
          voice={voiceReady}
        />
      );
    case "extend-or-end":
      return (
        <ExtendActions
          defaultMinutes={context.canExtend ? context.extensionDefaultMinutes : 0}
          maxMinutes={context.canExtend ? context.extensionMaxMinutes : 0}
          onEnd={onEnd}
          onExtend={onExtend}
        />
      );
    case "continue-or-end":
      return (
        <ContinueActions
          left={timeLeftClock(context.remainingMs)}
          onContinue={onContinue}
          onEnd={onEnd}
          where={setup.where}
        />
      );
    default:
      return null;
  }
}

/** The three badges, with one confetti burst for the whole moment (owner). */
function AwardsMoment({ awards }: { awards: readonly EarnedAward[] }) {
  const host = useAwardConfetti<HTMLUListElement>(".stage");
  return (
    <ul
      aria-label={awards.length === 1 ? "1 new award" : `${awards.length} new awards`}
      className="awards"
      ref={host}
    >
      {awards.map((award) => (
        <li key={award.title}>
          <AwardBadge award={award} size={88} />
          {award.title}
        </li>
      ))}
    </ul>
  );
}
