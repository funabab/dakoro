import { Alert, Button } from "@heroui/react";
import {
  Activity01Icon,
  ArrowRight01Icon,
  Award01Icon,
  CalendarCheckIn01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type RefObject, useRef, useState } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { Emoji } from "../../design-system/Emoji";
import { Eri } from "../Eri";
import { SetupComposer } from "../session-setup/SetupComposer";
import type { SetupDraft } from "../session-setup/setup";
import { ActivityCard } from "./ActivityCard";
import { AgainList, STARTER_SESSIONS } from "./AgainList";
import { StreakCard } from "./StreakCard";
import type { DashboardData, Occurrence, RecentSession, SessionSetup } from "./types";
import { Upcoming } from "./Upcoming";

function partOfDay(hour: number) {
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/**
 * The home screen (PRD 9.3), arranged around the goal composer (owner,
 * round 3): quick jumps on top, the composer in the centre with the
 * sessions to do again under it, upcoming routine occurrences across the
 * full width, then check-ins and recent activity side by side.
 */
export function Dashboard({
  data,
  hour,
  offline = false,
  voice = false,
  setup = "chips",
  defaults = { where: "device", minutes: 25, mode: "relaxed" },
  maxMinutes = 180,
  busy = false,
  running,
  composerRef,
  onStart,
  onJoin,
  onSeeActivity,
}: {
  data: DashboardData;
  /** Local hour, for the greeting. */
  hour: number;
  offline?: boolean;
  /** On-device speech recognition is available and on (PRD 9.8). */
  voice?: boolean;
  /** Which setup variant to show (design slice, round 4). */
  setup?: "chips" | "tray";
  /** The user's settings for a new session (PRD 9.15). */
  defaults?: Omit<SetupDraft, "goal">;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes?: number;
  /** Start was pressed and the models are still loading (PRD 9.10). */
  busy?: boolean;
  /** The goal of a session already running elsewhere (PRD 9.4). */
  running?: string;
  /** Lets the shell's Start session button focus the composer. */
  composerRef?: RefObject<HTMLTextAreaElement | null>;
  onStart?: (setup: SessionSetup) => void;
  onJoin?: (occurrence: Occurrence) => void;
  onSeeActivity?: () => void;
}) {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const fieldRef = composerRef ?? ownRef;
  const [draft, setDraft] = useState<SetupDraft>({ goal: "", ...defaults });
  const first = data.recent.length === 0;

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
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = document.getElementById("check-ins");
    target?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby="dash-title" className="dash">
      <div className="dash__top">
        <span className="dash__mark">
          <img alt="Dakoro" className="app-mark-light" height={32} src={lockupLight} width={125} />
          <img alt="Dakoro" className="app-mark-dark" height={32} src={lockupDark} width={125} />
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

      {data.award ? (
        <Alert className="dash__notice" status="warning">
          <Alert.Indicator>
            <HugeiconsIcon icon={Award01Icon} size={20} strokeWidth={1.9} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{data.award.title}</Alert.Title>
            <Alert.Description>{data.award.detail}</Alert.Description>
          </Alert.Content>
          <Button size="sm" variant="secondary">
            See it
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={2} />
          </Button>
        </Alert>
      ) : null}
      {data.notifications === "off" ? (
        <Alert className="dash__notice" status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Buddy can't reach you outside this tab</Alert.Title>
          </Alert.Content>
          <Button size="sm" variant="secondary">
            Turn on notifications
          </Button>
        </Alert>
      ) : null}

      <div className="dash-hero">
        {first ? <Eri className="dash-hero__eri" pose="wave" size={96} /> : null}
        <p className="app-eyebrow">
          good {partOfDay(hour)}, {data.name}
        </p>
        <h1 className="dash-hero__title" id="dash-title">
          What are we getting done?
        </h1>
        <SetupComposer
          busy={busy}
          draft={draft}
          inputRef={fieldRef}
          maxMinutes={maxMinutes}
          offline={offline}
          onDraftChange={setDraft}
          onStart={(session) => onStart?.(session)}
          running={running}
          variant={setup}
          voice={voice}
        />
        <AgainList
          disabled={offline || Boolean(running)}
          onPick={pick}
          sessions={first ? STARTER_SESSIONS : data.recent}
          starter={first}
        />
      </div>

      <Upcoming
        locked={Boolean(running)}
        offline={offline}
        onJoin={onJoin}
        today={data.today}
        upcoming={data.upcoming}
      />

      <div className="dash__pair">
        <StreakCard
          checkIns={data.checkIns}
          doneToday={data.doneToday}
          streak={data.streak}
          today={data.today}
        />
        <ActivityCard activity={data.activity} onSeeAll={onSeeActivity} />
      </div>
    </section>
  );
}
