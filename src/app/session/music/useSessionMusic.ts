import { useEffect, useRef } from "react";
import type { MusicState } from "../types";
import {
  createMusicPlayer,
  DEFAULT_MUSIC_PRESET,
  type MusicPlayer,
  type MusicPreset,
} from "./player";

/**
 * Plays the calming music for the session view's music control. The
 * player, and with it the first request for a music file, is only made
 * when the music is switched on; leaving the session lets go of it all.
 * `enabled` is false once the session view is gone (the ended page or a
 * notice), so no audio outlives the view that offered the control.
 *
 * Chrome only lets a page start sound after a click or key press. A
 * session always starts with one, but if the music is already on before
 * any (a reload), it starts with the user's first one.
 */
export function useSessionMusic(
  music: MusicState,
  preset: MusicPreset = DEFAULT_MUSIC_PRESET,
  enabled = true,
) {
  const player = useRef<MusicPlayer | undefined>(undefined);

  useEffect(
    () => () => {
      player.current?.close();
      player.current = undefined;
    },
    [],
  );

  useEffect(() => {
    player.current?.setVolume(music.volume);
  }, [music.volume]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the volume has its own effect, so a change of volume never restarts the music.
  useEffect(() => {
    if (!enabled) {
      // The control is gone: close the player at once instead of fading, so
      // nothing is left playing under the page that replaced the session.
      player.current?.close();
      player.current = undefined;
      return;
    }
    if (!music.on) {
      player.current?.stop();
      return;
    }
    const start = () => {
      player.current ??= createMusicPlayer();
      player.current.setVolume(music.volume);
      player.current.play(preset);
    };
    if (navigator.userActivation?.hasBeenActive ?? true) {
      start();
      return;
    }
    window.addEventListener("pointerdown", start, { once: true });
    window.addEventListener("keydown", start, { once: true });
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
    };
  }, [enabled, music.on, preset]);
}
