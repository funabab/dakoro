import { Alert, Button } from "@heroui/react";
import { Activity01Icon, CalendarCheckIn01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "~/design-system/motion";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { Emoji } from "../../shared/Emoji";
import { InfoTip } from "../../shared/InfoTip";
import type { EarnedAward } from "../awards/AwardBadge";
import { AwardCarousel } from "../awards/AwardCarousel";
import { AwardMoment } from "../awards/AwardMoment";
import { SetupComposer } from "../session-setup/SetupComposer";
import { DEFAULT_SETUP, type SetupDraft } from "../session-setup/setup";
import { ActivityCard } from "./ActivityCard";
import { AgainList } from "./AgainList";
import { GuestReminder, type GuestReminderState } from "./GuestReminder";
import { StreakCard } from "./StreakCard";
import type { DashboardData, Occurrence, RecentSession, SessionSetup } from "./types";
import { Upcoming } from "./Upcoming";

function partOfDay(hour: number) {
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/**
 * The home screen (PRD 9.3), arranged around the goal composer (owner,
 * round 3): quick jumps on top, Buddy's avatar with the greeting, the
 * composer in the centre with the sessions to do again under it, upcoming
 * routine occurrences across the full width, then check-ins and recent
 * activity side by side. The greeting is the only place Buddy's avatar
 * shows here; empty states keep Eri, the mascot (owner, round 4).
 */
export function Dashboard({
  data,
  hour,
  offline = false,
  defaults = DEFAULT_SETUP,
  maxMinutes = 180,
  busy = false,
  running,
  onEndRunning,
  example,
  composerRef,
  asking = false,
  guest,
  status = "ready",
  skipping,
  routineError,
  upcomingWeeks,
  onRetry,
  onSetupOpen,
  onStart,
  onJoin,
  onSkip,
  onSeeActivity,
  onNewRoutine,
  onEnableNotifications,
  onAwardsSeen,
  onOpenAchievements,
}: {
  data: DashboardData;
  /** Local hour, for the greeting. */
  hour: number;
  offline?: boolean;
  /** The user's settings for a new session (PRD 9.15). */
  defaults?: Omit<SetupDraft, "goal">;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes?: number;
  /** Start was pressed and the models are still loading (PRD 9.10). */
  busy?: boolean;
  /** The goal of a session already running elsewhere (PRD 9.4). */
  running?: string;
  /** Ends that session from the dashboard (PRD 9.7). */
  onEndRunning?: () => Promise<void>;
  /** Fix the placeholder's goal example (previews, tests). */
  example?: string;
  /** Lets other parts of the page focus the composer. */
  composerRef?: RefObject<HTMLTextAreaElement | null>;
  /** The browser is asking for notification permission. */
  asking?: boolean;
  /**
   * The account is a guest: show the return-visit sign-in reminder, once per
   * app open (PRD 9.2). The state says whether this open has shown it.
   */
  guest?: GuestReminderState;
  /** The first read of the account's data is running, or it failed. */
  status?: "loading" | "ready" | "error";
  /** The occurrence whose skip is being recorded. */
  skipping?: string;
  /** A join or a skip was refused. */
  routineError?: string | null;
  /** How many weeks of occurrences were loaded. */
  upcomingWeeks?: number;
  onRetry?: () => void;
  /** The user has begun setting a session up: load the models (PRD 9.10). */
  onSetupOpen?: () => void;
  onStart?: (setup: SessionSetup) => void;
  onJoin?: (occurrence: Occurrence) => void;
  onSkip?: (occurrence: Occurrence) => void;
  onSeeActivity?: () => void;
  onNewRoutine?: () => void;
  /** Asks the browser for the Notifications permission (PRD 9.3). */
  onEnableNotifications?: () => void;
  /** The card was dismissed or its carousel finished: these are seen now. */
  onAwardsSeen?: (awards: readonly EarnedAward[]) => void;
  /** Done in the carousel goes to Achievements, with the ids to mark "New". */
  onOpenAchievements?: (awards: readonly EarnedAward[]) => void;
}) {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const fieldRef = composerRef ?? ownRef;
  const [draft, setDraft] = useState<SetupDraft>({ goal: "", ...defaults });
  const [awards, setAwards] = useState(data.awards);
  const [dialogAwards, setDialogAwards] = useState<readonly EarnedAward[]>([]);
  const [carouselOpen, setCarouselOpen] = useState(false);
  // Done is the sighting; the close button or Escape must leave them unseen.
  const finishedCarousel = useRef(false);
  const focusSee = useRef(false);

  // A new read for another day or account replaces the card.
  useEffect(() => {
    setAwards(data.awards);
    if (data.awards.length === 0) setCarouselOpen(false);
  }, [data.awards]);

  // Closing without Done puts the card back and returns focus to its See
  // button, so the keyboard is never left on nothing.
  useEffect(() => {
    if (!focusSee.current || awards.length === 0) return;
    focusSee.current = false;
    document.querySelector<HTMLElement>(".award-moment__see")?.focus();
  }, [awards]);

  function markSeen(list: readonly EarnedAward[]) {
    onAwardsSeen?.(list);
  }

  function dismissAwards() {
    if (awards.length === 0) return;
    markSeen(awards);
    setAwards([]);
    fieldRef.current?.focus();
  }

  function seeAwards() {
    if (awards.length === 0) return;
    setDialogAwards(awards);
    setAwards([]);
    setCarouselOpen(true);
  }

  function finishAwards() {
    finishedCarousel.current = true;
    markSeen(dialogAwards);
    setAwards([]);
    onOpenAchievements?.(dialogAwards);
  }

  function carouselChanged(open: boolean) {
    if (open) return;
    setCarouselOpen(false);
    if (finishedCarousel.current) {
      finishedCarousel.current = false;
      return;
    }
    // Closed without Done: nothing was marked seen, so the card returns.
    focusSee.current = true;
    setAwards(dialogAwards);
  }

  function pick(session: RecentSession) {
    setDraft({
      goal: session.goal,
      where: session.where,
      minutes: session.minutes,
      mode: session.mode ?? defaults.mode,
    });
    fieldRef.current?.focus();
  }

  function jumpToCheckIns() {
    const reduced = prefersReducedMotion();
    const target = document.getElementById("check-ins");
    target?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }

  return (
    <section
      aria-labelledby="dash-title"
      className="dash"
      // The card's room stays while its carousel is open: the card comes
      // back if the carousel is closed without Done, and the page behind
      // must not jump either way.
      data-awards={awards.length > 0 || carouselOpen || undefined}
    >
      <div className="dash__top">
        <span className="dash__mark">
          {/* The row is full width; only the mark itself is the link home. */}
          <a aria-label="Dakoro home" href="/">
            <img alt="" className="app-mark-light" height={32} src={lockupLight} width={125} />
            <img alt="" className="app-mark-dark" height={32} src={lockupDark} width={125} />
          </a>
        </span>
        <nav aria-label="Jump to" className="dash__jumps">
          <Button onPress={jumpToCheckIns} size="sm" variant="ghost">
            {data.streak > 0 ? (
              <>
                <Emoji name="fire" size={18} />
                {data.streak} day streak
              </>
            ) : (
              <>
                <HugeiconsIcon icon={CalendarCheckIn01Icon} size={18} strokeWidth={1.9} />
                Check-ins
              </>
            )}
          </Button>
          <Button onPress={onSeeActivity} size="sm" variant="ghost">
            <HugeiconsIcon icon={Activity01Icon} size={18} strokeWidth={1.9} />
            Activity
          </Button>
        </nav>
      </div>

      {data.notifications === "granted" ? null : (
        <Alert className="dash__notice" status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              <span className="info-line">
                <span>Buddy can&apos;t reach you outside this tab</span>
                <InfoTip
                  content={{
                    text: "When this tab is in the background and Buddy's window is closed, a notification is the only way Buddy can nudge you.",
                  }}
                  label="Notifications"
                />
              </span>
            </Alert.Title>
            {data.notifications === "denied" ? (
              <Alert.Description>
                Blocked in Chrome&apos;s site settings. Click the icon to the left of the address,
                then allow notifications for this site.
              </Alert.Description>
            ) : null}
          </Alert.Content>
          {data.notifications === "off" ? (
            <Button
              isPending={asking}
              onPress={onEnableNotifications}
              size="sm"
              variant="secondary"
            >
              Turn on notifications
            </Button>
          ) : null}
        </Alert>
      )}

      {guest ? <GuestReminder state={guest} /> : null}

      <div className="dash-hero">
        <p className="dash-hero__hello">
          <BuddyAvatar avatar={data.buddyAvatar} size={44} />
          <span className="app-eyebrow">
            good {partOfDay(hour)}, {data.name}
          </span>
        </p>
        <h1 className="dash-hero__title" id="dash-title" tabIndex={-1}>
          What are we getting done?
        </h1>
        <SetupComposer
          busy={busy}
          draft={draft}
          example={example}
          inputRef={fieldRef}
          maxMinutes={maxMinutes}
          offline={offline}
          onDraftChange={(next) => {
            if (next.goal !== "" && draft.goal === "") onSetupOpen?.();
            setDraft(next);
          }}
          onEndRunning={onEndRunning}
          onStart={(session) => onStart?.(session)}
          running={running}
        />
        {data.recent.length > 0 ? (
          <AgainList disabled={offline || Boolean(running)} onPick={pick} sessions={data.recent} />
        ) : null}
      </div>

      <Upcoming
        error={routineError}
        locked={Boolean(running)}
        offline={offline}
        onJoin={onJoin}
        onNewRoutine={onNewRoutine}
        onRetry={onRetry}
        onSkip={onSkip}
        skipping={skipping}
        status={status}
        weeks={upcomingWeeks}
        today={data.today}
        upcoming={data.upcoming}
      />

      <div className="dash__pair">
        <StreakCard
          checkIns={data.checkIns}
          doneToday={data.doneToday}
          onRetry={onRetry}
          status={status}
          streak={data.streak}
          today={data.today}
        />
        <ActivityCard
          activity={data.activity}
          onRetry={onRetry}
          onSeeAll={onSeeActivity}
          status={status}
        />
      </div>

      {awards.length > 0 ? (
        <AwardMoment awards={awards} onDismiss={dismissAwards} onSee={seeAwards} />
      ) : null}
      {carouselOpen ? (
        <AwardCarousel
          awards={dialogAwards}
          isOpen
          onDone={finishAwards}
          onOpenChange={carouselChanged}
        />
      ) : null}
    </section>
  );
}
