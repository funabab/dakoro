import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakePromptApi, createFakeSpeech, createFakeVoiceModel } from "#test/device-fakes";
import { VOICE_NOT_CACHED_MESSAGE, VOICE_SAVE_FAILED_MESSAGE } from "~/lib/device/voice";
import { isVoiceInputOff, setVoiceInputOff } from "~/lib/device/voice-input";
import { type BuddyProfile, DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import { BuddySetupStep } from "./BuddySetupStep";
import { CannotRunNanoStep, isClearlyUnsupportedPlatform } from "./CannotRunNanoStep";
import { CloudNoticeStep } from "./CloudNoticeStep";
import { ModelDownloadStep } from "./ModelDownloadStep";
import { PromptApiMissingStep } from "./PromptApiMissingStep";
import { SpeechStep } from "./SpeechStep";
import type { DeviceDownload } from "./steps";

// jsdom has no layout: stub the browser geometry the trail measures.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getTotalLength ??= () => 100;
  proto.getPointAtLength ??= () => ({ x: 0, y: 0 });
});

beforeEach(() => {
  setVoiceInputOff(false);
});

afterEach(() => {
  cleanup();
  setVoiceInputOff(false);
});

describe("PromptApiMissingStep", () => {
  it("lists the Chrome switches and checks again on demand", async () => {
    const user = userEvent.setup();
    const onCheckAgain = vi.fn();

    render(<PromptApiMissingStep onCheckAgain={onCheckAgain} />);

    expect(screen.getByRole("heading", { name: "Switch on Chrome's AI" })).toBeVisible();
    expect(screen.getByText(/Chrome 148 or newer/)).toBeInTheDocument();
    expect(screen.getByText(/On a computer/)).toBeInTheDocument();
    expect(screen.getByText("Relaunch Chrome after updating")).toBeInTheDocument();
    expect(screen.queryByText(/chrome:\/\/flags/)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Get the latest Chrome (opens in a new tab)" }),
    ).toHaveAttribute("href", "https://www.google.com/chrome/");

    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(onCheckAgain).toHaveBeenCalledOnce();
  });

  it("names Windows exactly as the can't-run screen does", () => {
    render(<PromptApiMissingStep />);
    expect(
      screen.getByText(/Windows 10 or 11, macOS 13\+, Linux or Chromebook Plus/),
    ).toBeVisible();
    expect(screen.queryByText(/Windows 10\/11/)).toBeNull();
  });

  it("sends the browser to Google's guide", () => {
    render(<PromptApiMissingStep />);

    expect(screen.getByRole("link", { name: /Google's guide/ })).toHaveAttribute(
      "target",
      "_blank",
    );
  });

  it("shows the pending state while Chrome is checked again", () => {
    render(<PromptApiMissingStep checking />);

    expect(screen.getByRole("button", { name: "Checking…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

describe("CannotRunNanoStep", () => {
  it("lists every requirement and checks again", async () => {
    const user = userEvent.setup();
    const onCheckAgain = vi.fn();

    render(
      <CannotRunNanoStep
        onCheckAgain={onCheckAgain}
        reasons={["Not enough disk space", "Not enough available memory"]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeVisible();
    expect(screen.getByText("Chrome didn't say why. It needs all three.")).toBeVisible();
    expect(screen.getByText("22 GB free storage")).toBeInTheDocument();
    expect(screen.getByText("4 GB+ graphics memory, or 16 GB RAM and 4 CPU cores")).toBeVisible();
    expect(
      screen.getByText("Windows 10 or 11, macOS 13+, Linux or Chromebook Plus"),
    ).toBeInTheDocument();
    expect(screen.getByText("chrome://on-device-internals")).toBeInTheDocument();
    // Browsers expose no free disk space, RAM above 8 GB or GPU memory, so no
    // reason may be presented as the cause, even if one is passed in.
    expect(screen.queryByText("Missing")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(onCheckAgain).toHaveBeenCalledOnce();
  });

  it("shows the pending state while Chrome is checked again", () => {
    render(<CannotRunNanoStep checking />);

    expect(screen.getByRole("button", { name: "Checking…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("marks only the platform row on a clearly unsupported OS", () => {
    const ua = vi.spyOn(window.navigator, "userAgent", "get");
    ua.mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36");

    try {
      render(<CannotRunNanoStep />);
      expect(screen.getAllByText("Missing")).toHaveLength(1);
      expect(
        screen.getByText("Windows 10 or 11, macOS 13+, Linux or Chromebook Plus"),
      ).toBeVisible();
    } finally {
      ua.mockRestore();
    }
  });

  it("tells unsupported platforms apart from supported ones", () => {
    expect(isClearlyUnsupportedPlatform("Mozilla/5.0 (Linux; Android 14)", "Android")).toBe(true);
    expect(isClearlyUnsupportedPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1)", "")).toBe(true);
    expect(isClearlyUnsupportedPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "", 5)).toBe(
      true,
    );
    expect(
      isClearlyUnsupportedPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "macOS", 0),
    ).toBe(false);
    expect(isClearlyUnsupportedPlatform("Mozilla/5.0 (X11; CrOS x86_64 16000)", "Chrome OS")).toBe(
      false,
    );
    expect(
      isClearlyUnsupportedPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Windows"),
    ).toBe(false);
  });
});

describe("ModelDownloadStep: Gemini Nano", () => {
  it("keeps the frame's main focusable for the gate's fallback", () => {
    const fake = createFakePromptApi({ needsDownload: true });

    render(<ModelDownloadStep download={fake.download} model="nano" onComplete={vi.fn()} />);

    expect(document.getElementById("main")).toHaveAttribute("tabindex", "-1");
  });

  it("downloads on the click, shows progress, and continues when done", async () => {
    const user = userEvent.setup();
    const fake = createFakePromptApi({ needsDownload: true });
    const onComplete = vi.fn();

    render(<ModelDownloadStep download={fake.download} model="nano" onComplete={onComplete} />);

    expect(screen.getByRole("heading", { name: "Gemini Nano" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeEnabled();
    expect(screen.getByText("Several GB")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText("All set. It stays on this computer.")).toBeInTheDocument();
    expect(fake.downloads).toBe(1);
    expect(screen.getByRole("progressbar", { name: "Gemini Nano download" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("shows Continue download when Chrome already has it running", async () => {
    const user = userEvent.setup();
    const fake = createFakePromptApi({
      status: { kind: "ok", downloading: true },
      needsDownload: true,
    });

    render(
      <ModelDownloadStep download={fake.download} downloading model="nano" onComplete={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: "Continue download" }));

    expect(await screen.findByRole("button", { name: "Continue" })).toBeEnabled();
    expect(fake.downloads).toBe(1);
  });

  it("shows the failure on the live line and lets the user try again", async () => {
    const user = userEvent.setup();
    const fake = createFakePromptApi({ needsDownload: true });
    const flaky = vi
      .fn<DeviceDownload>()
      .mockRejectedValueOnce(new Error("network lost"))
      .mockImplementation(fake.download);

    render(<ModelDownloadStep download={flaky} model="nano" onComplete={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByText("network lost")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("network lost");

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Continue" })).toBeEnabled();
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it("aborts the download when the screen unmounts", async () => {
    const user = userEvent.setup();
    let signal: AbortSignal | undefined;
    const download: DeviceDownload = (_onProgress, nextSignal) => {
      signal = nextSignal;
      return new Promise(() => undefined);
    };

    const { unmount } = render(
      <ModelDownloadStep download={download} model="nano" onComplete={vi.fn()} />,
    );
    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe("ModelDownloadStep: Skip (PRD 9.1, every step can be skipped)", () => {
  it("offers Skip beside Download and again after a failure, never while downloading", async () => {
    const user = userEvent.setup();
    const onSkip = vi.fn();
    let fail: (reason: Error) => void = () => undefined;
    const download: DeviceDownload = () =>
      new Promise<void>((_resolve, reject) => {
        fail = reject;
      });

    render(
      <ModelDownloadStep download={download} model="voice" onComplete={vi.fn()} onSkip={onSkip} />,
    );
    expect(screen.getByRole("button", { name: "Skip" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(screen.queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();

    fail(new Error("offline"));
    await user.click(await screen.findByRole("button", { name: "Skip" }));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it("has no Skip where the step can't be left out", () => {
    render(<ModelDownloadStep download={vi.fn()} model="reader" onComplete={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();
  });
});

describe("the step tracker", () => {
  it("ticks only steps the user has reached, never one further on", () => {
    // Speech is already settled (this browser can't recognise speech, say),
    // and the Gemini Nano download before this one is done.
    render(
      <ModelDownloadStep
        done={["nano-download", "speech"]}
        download={vi.fn()}
        model="voice"
        onComplete={vi.fn()}
      />,
    );
    const steps = within(screen.getByRole("navigation", { name: "Setup progress" }));
    expect(steps.getByText("Gemini Nano").closest("li")).toHaveAttribute("data-state", "done");
    expect(steps.getByText("Voice").closest("li")).toHaveAttribute("data-state", "current");
    expect(steps.getByText("Speech").closest("li")).toHaveAttribute("data-state", "todo");
  });
});

describe("ModelDownloadStep: Buddy's voice", () => {
  it("downloads on the click and continues when done", async () => {
    const user = userEvent.setup();
    const fake = createFakeVoiceModel({ ready: false });

    render(<ModelDownloadStep download={fake.download} model="voice" onComplete={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Buddy's voice" })).toBeVisible();
    expect(screen.getByText("66 MB")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText("All set. It stays on this computer.")).toBeInTheDocument();
    expect(fake.downloads).toBe(1);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("shows the no-cache error the adapter reports", async () => {
    const user = userEvent.setup();
    const fake = createFakeVoiceModel({ ready: false, canSave: false });

    render(<ModelDownloadStep download={fake.download} model="voice" onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText(VOICE_NOT_CACHED_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("shows the save-failed error the adapter reports", async () => {
    const user = userEvent.setup();
    const fake = createFakeVoiceModel({
      ready: false,
      download: new Error(VOICE_SAVE_FAILED_MESSAGE),
    });

    render(<ModelDownloadStep download={fake.download} model="voice" onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText(VOICE_SAVE_FAILED_MESSAGE)).toBeInTheDocument();
  });

  it("can retry after a failure", async () => {
    const user = userEvent.setup();
    const fake = createFakeVoiceModel({ ready: false });
    const flaky = vi
      .fn<DeviceDownload>()
      .mockRejectedValueOnce(new Error("Hugging Face is down"))
      .mockImplementation(fake.download);

    render(<ModelDownloadStep download={flaky} model="voice" onComplete={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByText("Hugging Face is down")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Continue" })).toBeEnabled();
    expect(flaky).toHaveBeenCalledTimes(2);
  });
});

describe("SpeechStep", () => {
  it("installs the pack on the click and turns voice input on", async () => {
    const user = userEvent.setup();
    const fake = createFakeSpeech({ status: "missing" });
    const onComplete = vi.fn();
    const onChoice = vi.fn();
    setVoiceInputOff(true);

    render(<SpeechStep install={fake.install} onChoice={onChoice} onComplete={onComplete} />);
    expect(screen.getByRole("button", { name: "About Your voice" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Install" }));

    expect(await screen.findByText("All set. Voice input is on.")).toBeInTheDocument();
    expect(fake.installs).toBe(1);
    expect(isVoiceInputOff()).toBe(false);
    // The choice is the account's, so an earlier Skip is undone everywhere.
    expect(onChoice).toHaveBeenCalledExactlyOnceWith("on");

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("skips without trying and turns voice input off on the account", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const onChoice = vi.fn();
    const install = vi.fn(async () => true);

    render(<SpeechStep install={install} onChoice={onChoice} onComplete={onComplete} />);
    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(install).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledOnce();
    expect(isVoiceInputOff()).toBe(true);
    expect(onChoice).toHaveBeenCalledExactlyOnceWith("off");
  });

  it("skips after a failed install and turns voice input off on the account", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const onChoice = vi.fn();

    render(<SpeechStep install={async () => false} onChoice={onChoice} onComplete={onComplete} />);
    await user.click(screen.getByRole("button", { name: "Install" }));
    await user.click(await screen.findByRole("button", { name: "Skip" }));

    expect(onComplete).toHaveBeenCalledOnce();
    expect(isVoiceInputOff()).toBe(true);
    expect(onChoice).toHaveBeenCalledExactlyOnceWith("off");
  });

  it("shows the approved failure line and lets the user try again", async () => {
    const user = userEvent.setup();
    const onChoice = vi.fn();
    const fake = createFakeSpeech({
      status: "missing",
      installError: new DOMException("Needs a click", "NotAllowedError"),
    });

    render(<SpeechStep install={fake.install} onChoice={onChoice} onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Install" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Chrome didn't install it. Skip turns voice input off.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Skip" })).toBeEnabled();
    expect(isVoiceInputOff()).toBe(true);
    // A failed install is not the user's Skip, so the step can come back.
    expect(onChoice).not.toHaveBeenCalled();
  });

  it("can retry after a failure and finish", async () => {
    const user = userEvent.setup();
    const install = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);

    render(<SpeechStep install={install} onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Install" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("All set. Voice input is on.")).toBeInTheDocument();
    expect(install).toHaveBeenCalledTimes(2);
    expect(isVoiceInputOff()).toBe(false);
  });
});

describe("BuddySetupStep", () => {
  it("writes the defaults when the user skips", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave).toHaveBeenCalledWith(DEFAULT_BUDDY_PROFILE);
  });

  it("writes the chosen name, trimmed, and keeps Eri", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    const input = screen.getByRole("textbox", { name: "Buddy calls you" });
    await user.type(input, "  Ada  ");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSave).toHaveBeenCalledWith({
      userName: "Ada",
      avatar: { kind: "eri" },
    });
  });

  it("keeps 'Friend' when the name is left empty", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSave).toHaveBeenCalledWith(DEFAULT_BUDDY_PROFILE);
  });

  it("writes the DiceBear character the user picked", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    // The grid loads its style's data, then offers characters from it.
    await user.click(await screen.findByRole("option", { name: "Character 1" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSave).toHaveBeenCalledWith({
      userName: "Friend",
      avatar: { kind: "dicebear", style: "critters", seed: "critters-0" },
    });
  });

  it("offers the CC BY styles only where credits can be shown", () => {
    const { unmount } = render(<BuddySetupStep allowCreditStyles onSave={vi.fn()} />);
    expect(screen.getAllByRole("radio", { name: /.+/ })).toHaveLength(13);
    unmount();
    render(<BuddySetupStep allowCreditStyles={false} onSave={vi.fn()} />);
    // Adventurer, Adventurer Neutral, Fun Emoji and Big Smile stay out.
    expect(screen.getAllByRole("radio", { name: /.+/ })).toHaveLength(9);
    expect(screen.queryByRole("radio", { name: "Adventurers" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Emoji" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Big smiles" })).toBeNull();
  });

  it("puts the owner's info tips beside the name and the picker", () => {
    render(<BuddySetupStep onSave={vi.fn()} />);
    expect(screen.getByRole("button", { name: "About Buddy calls you" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Buddy's look" })).toBeInTheDocument();
  });

  it("shows a failed save and lets the user retry", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn<(profile: BuddyProfile) => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(onSave).toHaveBeenCalledTimes(2);
  });
});

describe("CloudNoticeStep", () => {
  it("says what stays, what is sent, what can't be removed and that Buddy doesn't chat", async () => {
    const onAcknowledge = vi.fn();
    render(<CloudNoticeStep onAcknowledge={onAcknowledge} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "How Buddy reads your screen here" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText(/No picture of your screen is ever sent\./)).toBeInTheDocument();
    expect(screen.getByText("The words go to Google's Gemini, as text")).toBeInTheDocument();
    expect(
      screen.getByText(/names Dakoro doesn't recognise are\s+sent as they appear/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Nothing you say or type to Buddy is sent/)).toBeInTheDocument();
    // What is taken out is one tap away, beside the row that says so.
    expect(screen.getByRole("button", { name: /What is taken out/ })).toBeInTheDocument();

    // One button to go on, and no second one offering another way.
    expect(screen.queryByRole("button", { name: /skip|no thanks|decline/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "I understand" }));
    expect(onAcknowledge).toHaveBeenCalledOnce();
  });
});

describe("ModelDownloadStep: the text reader", () => {
  it("is the first of four steps on a device without Gemini Nano, and downloads on the click", async () => {
    let finish: () => void = () => undefined;
    const download: DeviceDownload = vi.fn(
      (onProgress) =>
        new Promise<void>((resolve) => {
          onProgress(0.5);
          finish = resolve;
        }),
    );
    const onComplete = vi.fn();
    render(<ModelDownloadStep download={download} model="reader" onComplete={onComplete} />);

    expect(screen.getByRole("heading", { level: 1, name: "Text reader" })).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4/)).toBeInTheDocument();
    expect(screen.queryByText("Gemini Nano")).not.toBeInTheDocument();
    expect(screen.getByText("About 15 MB")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(download).toHaveBeenCalledOnce();
    finish();
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
