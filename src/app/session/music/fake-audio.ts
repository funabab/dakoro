/**
 * Stands in for `<audio>`, which jsdom doesn't play. Tests stub it as the
 * global `Audio` and inspect the elements the player made.
 */
export class FakeAudio extends EventTarget {
  static made: FakeAudio[] = [];
  src = "";
  preload = "";
  volume = 1;
  duration = 240;
  currentTime = 0;
  paused = true;
  loads = 0;
  onended: (() => void) | null = null;

  constructor() {
    super();
    FakeAudio.made.push(this);
  }

  play() {
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
  }

  load() {
    this.loads += 1;
  }

  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }

  /** Moves playback to a time, as the browser would report it. */
  reach(time: number) {
    this.currentTime = time;
    this.dispatchEvent(new Event("timeupdate"));
  }
}
