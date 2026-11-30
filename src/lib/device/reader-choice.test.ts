import { afterEach, describe, expect, it } from "vitest";
import {
  chooseCloudReaderHere,
  forgetReaderChoiceHere,
  isCloudReaderChosen,
  setAccountReaderChoice,
} from "./reader-choice";

afterEach(() => {
  setAccountReaderChoice(false);
  forgetReaderChoiceHere();
});

describe("the choice of the cloud reader (PRD 9.1)", () => {
  it("is not made until Gemini Nano's download is skipped", () => {
    expect(isCloudReaderChosen()).toBe(false);
  });

  it("follows the signed-in account's setting", () => {
    setAccountReaderChoice(true);
    expect(isCloudReaderChosen()).toBe(true);
    setAccountReaderChoice(false);
    expect(isCloudReaderChosen()).toBe(false);
  });

  it("holds a Skip made in this page, even before the account has it", () => {
    chooseCloudReaderHere();
    // The record read back may still be the old one.
    setAccountReaderChoice(false);
    expect(isCloudReaderChosen()).toBe(true);
  });

  it("drops this page's Skip when another account signs in", () => {
    chooseCloudReaderHere();
    forgetReaderChoiceHere();
    expect(isCloudReaderChosen()).toBe(false);
  });
});
