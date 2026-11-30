import { afterEach, describe, expect, it } from "vitest";
import { chooseCloudReader, isCloudReaderChosen } from "./reader-choice";

afterEach(() => {
  chooseCloudReader(false);
});

describe("the choice of the cloud reader (PRD 9.1)", () => {
  it("is not made until Gemini Nano's download is skipped", () => {
    expect(isCloudReaderChosen()).toBe(false);
  });

  it("is kept in this browser, and cleared when Gemini Nano is set up", () => {
    chooseCloudReader(true);
    expect(isCloudReaderChosen()).toBe(true);
    expect(window.localStorage.getItem("dakoro.reader-choice")).toBe("cloud");

    chooseCloudReader(false);
    expect(isCloudReaderChosen()).toBe(false);
    expect(window.localStorage.getItem("dakoro.reader-choice")).toBeNull();
  });
});
