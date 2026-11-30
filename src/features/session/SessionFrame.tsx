import { Chip, Label, Slider, ToggleButton } from "@heroui/react";
import { MusicNote01Icon, WifiDisconnected01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { InfoTip } from "../../shared/InfoTip";
import { SESSION_TIPS } from "./tips";
import type { MusicState } from "./types";

/**
 * Calming music (PRD 9.17): one toggle, off by default. The volume slider
 * keeps its place beside it and only fades in while music plays, so
 * switching it on moves nothing. The slider is the slim variant: a thin
 * rail with a round thumb, because the regular one is a thick pill that
 * reads as a second switch beside the toggle.
 */
export function MusicControl({
  music,
  onChange,
}: {
  music: MusicState;
  onChange?: (music: MusicState) => void;
}) {
  return (
    <div className="ses-music" data-on={music.on || undefined}>
      <Slider
        aria-hidden={music.on ? undefined : "true"}
        className="ses-music__volume slider-slim"
        isDisabled={!music.on}
        maxValue={100}
        minValue={0}
        onChange={(volume) => onChange?.({ on: music.on, volume: Number(volume) })}
        value={music.volume}
      >
        <Label className="sr-only">Music volume</Label>
        <Slider.Track>
          <Slider.Fill />
          <Slider.Thumb />
        </Slider.Track>
      </Slider>
      <ToggleButton
        aria-label="Calming music"
        isIconOnly
        isSelected={music.on}
        onChange={(on) => onChange?.({ on, volume: music.volume })}
        size="md"
        variant="ghost"
      >
        <HugeiconsIcon icon={MusicNote01Icon} size={20} strokeWidth={1.8} />
      </ToggleButton>
      <InfoTip content={SESSION_TIPS.music} label="calming music" placement="bottom" />
    </div>
  );
}

/**
 * The offline notice inside a session (PRD 9.18). A session that is
 * already running keeps going without the network: the timer and the
 * on-device models don't need it. Only saving waits, so that is all the
 * notice says. It has its own place in the bar, so it comes and goes
 * without moving anything. On phones only the icon shows; the words are
 * still read out.
 */
export function SessionOffline() {
  return (
    <Chip className="ses-offline" color="warning" role="status" size="md" variant="soft">
      <HugeiconsIcon aria-hidden="true" icon={WifiDisconnected01Icon} size={16} strokeWidth={2} />
      <span className="ses-offline__text">
        You're offline
        <span className="ses-offline__more">. This session saves when you're back.</span>
      </span>
    </Chip>
  );
}

/**
 * The session's own full-screen frame. No sidebar: a session is the only
 * thing to do in this tab until it ends (PRD 9.4), so the frame carries
 * just the mark, the offline notice and the music control. No theme
 * button: the app follows the system, and Settings is the only place to
 * change it (owner). Without `music` the frame is bare, for the pages
 * that stand in for a session (another tab already has it).
 */
export function SessionFrame({
  music,
  offline = false,
  onMusicChange,
  children,
}: {
  music?: MusicState;
  offline?: boolean;
  onMusicChange?: (music: MusicState) => void;
  children: ReactNode;
}) {
  return (
    <div className="ses">
      <header className="ses__bar">
        <span className="app-frame__mark">
          <img alt="Dakoro" className="app-mark-light" height={40} src={lockupLight} width={156} />
          <img alt="Dakoro" className="app-mark-dark" height={40} src={lockupDark} width={156} />
        </span>
        <div className="ses__tools">
          {offline ? <SessionOffline /> : null}
          {music ? <MusicControl music={music} onChange={onMusicChange} /> : null}
        </div>
      </header>
      <main className="ses__main" id="main">
        {children}
      </main>
    </div>
  );
}
