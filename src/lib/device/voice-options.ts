/**
 * The single-thread CPU build (PRD 9.1, TECH-STACK 7): no cross-origin
 * isolation headers are needed for Buddy's voice. The same options must be
 * used when the app downloads the voice and when it speaks, so they live in
 * their own tiny module that does not pull the phonon-tts package into a
 * bundle until a loader actually imports it.
 */
export const VOICE_LOAD_OPTIONS = {
  lang: "en",
  threads: 1,
  device: "cpu",
} as const;
