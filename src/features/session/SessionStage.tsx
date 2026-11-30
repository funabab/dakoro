import { InfoTip } from "../../shared/InfoTip";
import { BuddyFace } from "./BuddyFace";
import { SessionGoal } from "./parts/SessionGoal";
import { SessionMeta } from "./parts/SessionMeta";
import { SessionFrame } from "./SessionFrame";
import { SESSION_TIPS } from "./tips";
import { formatClock, SESSION_TITLE, type SessionViewProps } from "./types";

/**
 * The session view, a stage (video-call style): Buddy in the middle, like
 * the one other person on a call. One composition whose parts keep their
 * place and size for the whole session: a short title, the goal, the
 * facts, Buddy with the time ring, the clock, what Buddy is saying, and
 * one slot for whatever can be done now. Buddy's words sit directly above
 * the controls, like captions above a call's buttons, and grow upwards
 * into the space under the clock. Only the newest thing Buddy said is
 * shown; what the user said is never shown back (owner, round 5).
 *
 * While one of the four faces is on Buddy's badge, an info tip beside the
 * badge says what each face means. It hangs outside Buddy's box, so it
 * comes and goes without moving anything, and it opens to the side so the
 * face it explains stays in view.
 */
const EMOJI_STATES = new Set(["calm", "curious", "thinking", "talking"]);

export function SessionStage({
  title = SESSION_TITLE,
  setup,
  clock,
  status,
  buddy,
  turns,
  thinking = false,
  resting,
  actions,
  moment,
  quiet = false,
  loading = false,
  offline = false,
  music,
  onMusicChange,
}: SessionViewProps) {
  const said = [...turns].reverse().find((turn) => turn.who === "buddy");
  return (
    <SessionFrame music={music} offline={offline} onMusicChange={onMusicChange}>
      <section
        aria-describedby="session-goal"
        aria-labelledby="session-title"
        className="stage"
        data-clock={clock.state}
        data-loading={loading || undefined}
      >
        <h1 className="stage__title" data-part="title" id="session-title" tabIndex={-1}>
          {title}
        </h1>
        <SessionGoal goal={setup.goal} />
        <SessionMeta hidden={quiet} setup={setup} />
        <div className="stage__face" data-part="face">
          <div className="stage__swap" data-shown={!moment || undefined}>
            <BuddyFace
              busy={thinking || loading}
              clock={clock}
              look={buddy}
              size={152}
              status={status}
            />
            {EMOJI_STATES.has(status) && !moment ? (
              <span className="stage__face-tip">
                <InfoTip content={SESSION_TIPS.emoji} label="the face on Buddy" placement="right" />
              </span>
            ) : null}
          </div>
          <div className="stage__swap" data-shown={moment ? true : undefined}>
            {moment?.art}
          </div>
        </div>
        <p className="stage__clock" data-part="clock">
          {moment?.title ? (
            <span className="stage__moment-title">
              {moment.title}
              {moment.about && moment.tip ? (
                <span className="ses-tip-after">
                  <InfoTip content={moment.tip} label={moment.about} placement="right" />
                </span>
              ) : null}
            </span>
          ) : (
            <time aria-label={`${formatClock(clock.leftSeconds)} left`} role="timer">
              {formatClock(clock.leftSeconds)}
            </time>
          )}
        </p>
        <div aria-live="polite" className="stage__say" data-part="say" tabIndex={-1}>
          {thinking ? (
            <p className="ses-bubble deco-bubble deco-dither-shadow" key="thinking">
              <span className="sr-only">Buddy is thinking</span>
              <span aria-hidden="true" className="ses-dots">
                <i />
                <i />
                <i />
              </span>
            </p>
          ) : said ? (
            <div className="ses-bubble deco-bubble deco-dither-shadow" key={said.id}>
              <p>{said.text}</p>
              {said.extra}
            </div>
          ) : resting ? (
            <div className="stage__resting" key="resting">
              {resting}
            </div>
          ) : null}
        </div>
        <div className="stage__slot" data-part="slot">
          {actions}
        </div>
      </section>
    </SessionFrame>
  );
}
