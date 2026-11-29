import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakePromptApi, createFakeSpeech, createFakeVoiceModel } from "~/lib/device/fakes";
import { VOICE_NOT_CACHED_MESSAGE, VOICE_SAVE_FAILED_MESSAGE } from "~/lib/device/voice";
import { isVoiceInputOff, setVoiceInputOff } from "~/lib/device/voice-input";
import { type BuddyProfile, DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import { BuddySetupStep } from "./BuddySetupStep";
import { CannotRunNanoStep, classifyCannotRunReasons } from "./CannotRunNanoStep";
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
    expect(screen.getByText("chrome://flags/#prompt-api-for-gemini-nano")).toBeInTheDocument();
    expect(
      screen.getByText("chrome://flags/#optimization-guide-on-device-model"),
    ).toBeInTheDocument();
    expect(screen.getByText("Relaunch Chrome")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(onCheckAgain).toHaveBeenCalledOnce();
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
  it("marks the requirements Chrome names and checks again", async () => {
    const user = userEvent.setup();
    const onCheckAgain = vi.fn();

    render(
      <CannotRunNanoStep
        onCheckAgain={onCheckAgain}
        reasons={["Not enough disk space", "Not enough available memory"]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeVisible();
    expect(screen.getByText("Dakoro needs a computer that meets these.")).toBeVisible();
    // Storage and hardware are both named: one chip on each of those rows.
    expect(screen.getAllByText("Missing")).toHaveLength(2);
    expect(screen.getByText("22 GB free storage")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(onCheckAgain).toHaveBeenCalledOnce();
  });

  it("asks the user to free up space when storage is the only reason", () => {
    render(<CannotRunNanoStep reasons={["Not enough disk space"]} />);

    expect(screen.getByText("Free up space, then check again.")).toBeVisible();
    expect(screen.getAllByText("Missing")).toHaveLength(1);
  });

  it("says Chrome didn't name a reason when it didn't", () => {
    render(<CannotRunNanoStep reasons={[]} />);

    expect(screen.getByText("Chrome didn't say why. It needs all three.")).toBeVisible();
    expect(screen.queryByText("Missing")).toBeNull();
  });

  it("shows Chrome's own words when they name no requirement", () => {
    render(<CannotRunNanoStep reasons={["NotAllowedError: blocked by policy"]} />);

    expect(screen.getByText("NotAllowedError: blocked by policy")).toBeVisible();
  });

  it("maps Chrome's wording onto the requirements", () => {
    expect(classifyCannotRunReasons([])).toEqual([]);
    expect(classifyCannotRunReasons(["not enough storage"])).toEqual(["storage"]);
    expect(classifyCannotRunReasons(["GPU has 2 GB"])).toEqual(["hardware"]);
    expect(classifyCannotRunReasons(["NotAllowedError"])).toEqual([]);
  });
});

describe("ModelDownloadStep: Gemini Nano", () => {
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
    setVoiceInputOff(true);

    render(<SpeechStep install={fake.install} onComplete={onComplete} />);
    await user.click(screen.getByRole("button", { name: "Install the speech pack" }));

    expect(await screen.findByText(/speech pack is installed/)).toBeInTheDocument();
    expect(fake.installs).toBe(1);
    expect(isVoiceInputOff()).toBe(false);

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("skips the step and turns voice input off", async () => {
    const user = userEvent.setup();
    const fake = createFakeSpeech({ status: "missing" });
    const onComplete = vi.fn();

    render(<SpeechStep install={fake.install} onComplete={onComplete} />);
    await user.click(screen.getByRole("button", { name: "Skip voice input" }));

    expect(onComplete).toHaveBeenCalledOnce();
    expect(fake.installs).toBe(0);
    expect(isVoiceInputOff()).toBe(true);
  });

  it("shows Chrome's refusal and lets the user try again", async () => {
    const user = userEvent.setup();
    const fake = createFakeSpeech({
      status: "missing",
      installError: new DOMException("Needs a click", "NotAllowedError"),
    });

    render(<SpeechStep install={fake.install} onComplete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Install the speech pack" }));

    expect(await screen.findByText("Needs a click")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(isVoiceInputOff()).toBe(true);
  });
});

describe("BuddySetupStep", () => {
  it("writes the defaults when the user skips", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave).toHaveBeenCalledWith(DEFAULT_BUDDY_PROFILE);
  });

  it("writes the chosen name, trimmed", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    const input = screen.getByRole("textbox", { name: "What should Buddy call you?" });
    await user.clear(input);
    await user.type(input, "  Ada  ");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSave).toHaveBeenCalledWith({
      userName: "Ada",
      avatar: DEFAULT_BUDDY_PROFILE.avatar,
    });
  });

  it("refuses an empty name without writing", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async (_profile: BuddyProfile) => undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.clear(screen.getByRole("textbox", { name: "What should Buddy call you?" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Buddy needs something to call you.")).toBeInTheDocument();
  });

  it("shows a failed save and lets the user retry", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn<(profile: BuddyProfile) => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);

    render(<BuddySetupStep onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(await screen.findByText("offline")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
