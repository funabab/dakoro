import { describe, expect, it, vi } from "vitest";
import { createCaptionStore } from "./captions";

describe("Buddy's reply captions", () => {
  it("reveals a chunk only when its audio starts while speaking", () => {
    const store = createCaptionStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.begin(true);
    store.generated("Nice plan.");
    store.generated("Go get lesson 4.");
    expect(store.getSnapshot()).toEqual({ text: "", live: true });

    store.playing("Nice plan.");
    expect(store.getSnapshot()).toEqual({ text: "Nice plan.", live: true });
    expect(listener).toHaveBeenCalled();

    store.finish();
    expect(store.getSnapshot()).toEqual({ text: "Nice plan.", live: true });

    store.playing("Go get lesson 4.");
    expect(store.getSnapshot()).toEqual({
      text: "Nice plan. Go get lesson 4.",
      live: false,
    });
  });

  it("reveals text as it streams when speech is off", () => {
    const store = createCaptionStore();
    store.begin(false);
    store.generated("Nice plan.");
    expect(store.getSnapshot()).toEqual({ text: "Nice plan.", live: true });
    store.generated("Go get lesson 4.");
    expect(store.getSnapshot()).toEqual({ text: "Nice plan. Go get lesson 4.", live: true });
    store.finish();
    expect(store.getSnapshot()).toEqual({ text: "Nice plan. Go get lesson 4.", live: false });
  });

  it("shows a chunk whose synthesis failed instead of stalling", () => {
    const store = createCaptionStore();
    store.begin(true);
    store.generated("First.");
    store.generated("Second.");
    store.settled("First.");
    expect(store.getSnapshot().text).toBe("First.");
    store.settled("Second.");
    expect(store.getSnapshot()).toEqual({ text: "First. Second.", live: true });
    store.finish();
    expect(store.getSnapshot()).toEqual({ text: "First. Second.", live: false });
  });

  it("ignores lines that are not part of the reply", () => {
    const store = createCaptionStore();
    store.begin(true);
    store.generated("A reply.");
    store.playing("Still there?");
    store.playing("A reply.");
    expect(store.getSnapshot().text).toBe("A reply.");
  });

  it("clears everything when the session ends", () => {
    const store = createCaptionStore();
    store.begin(true);
    store.generated("A reply.");
    store.clear();
    expect(store.getSnapshot()).toEqual({ text: "", live: false });
  });
});
