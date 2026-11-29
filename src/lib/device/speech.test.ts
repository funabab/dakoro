import { describe, expect, it, vi } from "vitest";
import {
  createSpeechAdapter,
  installSpeechPack,
  type SpeechAvailability,
  type SpeechQuality,
  type SpeechRecognitionOptions,
  type SpeechRecognitionStatic,
  speechCheck,
  speechRecognitionOptions,
} from "./speech";

/** Answers one availability per probed quality; any other quality fails the test. */
function speechRecognition(
  answers: Partial<Record<SpeechQuality, SpeechAvailability | Error>>,
): SpeechRecognitionStatic {
  return {
    available: vi.fn(async (options: SpeechRecognitionOptions) => {
      const answer = answers[options.quality ?? "command"];
      if (answer === undefined) throw new Error(`Unexpected quality ${options.quality}`);
      if (typeof answer !== "string") throw answer;
      return answer;
    }),
    install: vi.fn(async () => true),
  };
}

const DICTATION_OPTIONS = { langs: ["en-US"], processLocally: true, quality: "dictation" };
const COMMAND_OPTIONS = { langs: ["en-US"], processLocally: true, quality: "command" };

describe("speechCheck", () => {
  it("is unsupported without on-device speech recognition", async () => {
    await expect(speechCheck({})).resolves.toEqual({ status: "unsupported" });
  });

  it("is unsupported when the static methods are missing", async () => {
    const environment = { SpeechRecognition: {} } as unknown as {
      SpeechRecognition: SpeechRecognitionStatic;
    };
    await expect(speechCheck(environment)).resolves.toEqual({ status: "unsupported" });
  });

  it("uses dictation when Chrome offers it, without probing command", async () => {
    const speech = speechRecognition({ dictation: "available" });

    await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
      status: "ready",
      quality: "dictation",
    });
    expect(speech.available).toHaveBeenCalledOnce();
    expect(speech.available).toHaveBeenCalledWith(DICTATION_OPTIONS);
  });

  it.each(["downloadable", "downloading"] as const)(
    "is missing at dictation quality when only dictation is %s",
    async (availability) => {
      const speech = speechRecognition({ dictation: availability, command: "unavailable" });

      await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
        status: "missing",
        quality: "dictation",
      });
      expect(speech.available).toHaveBeenNthCalledWith(1, DICTATION_OPTIONS);
      expect(speech.available).toHaveBeenNthCalledWith(2, COMMAND_OPTIONS);
    },
  );

  it("prefers a ready command pack over a downloadable dictation pack", async () => {
    // Chrome can turn dictation downloadable after the user installed command.
    // Voice input already works, so PRD 9.1 says the step must not come back.
    const speech = speechRecognition({ dictation: "downloadable", command: "available" });

    await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
      status: "ready",
      quality: "command",
    });
    expect(speech.available).toHaveBeenNthCalledWith(1, DICTATION_OPTIONS);
    expect(speech.available).toHaveBeenNthCalledWith(2, COMMAND_OPTIONS);
  });

  it("keeps dictation as the fallback when both packs need installing", async () => {
    const speech = speechRecognition({
      dictation: "downloadable",
      command: "downloadable",
    });

    await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
      status: "missing",
      quality: "dictation",
    });
  });

  it("falls back to command when Chrome has no on-device dictation", async () => {
    const speech = speechRecognition({ dictation: "unavailable", command: "downloadable" });

    await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
      status: "missing",
      quality: "command",
    });
    expect(speech.available).toHaveBeenNthCalledWith(1, DICTATION_OPTIONS);
    expect(speech.available).toHaveBeenNthCalledWith(2, COMMAND_OPTIONS);
  });

  it("is ready at command quality when only command is available", async () => {
    await expect(
      speechCheck({
        SpeechRecognition: speechRecognition({ dictation: "unavailable", command: "available" }),
      }),
    ).resolves.toEqual({ status: "ready", quality: "command" });
  });

  it("is unsupported when neither quality is available", async () => {
    await expect(
      speechCheck({
        SpeechRecognition: speechRecognition({
          dictation: "unavailable",
          command: "unavailable",
        }),
      }),
    ).resolves.toEqual({ status: "unsupported" });
  });

  it("turns voice input off when availability rejects, without retrying", async () => {
    const speech = speechRecognition({
      dictation: new DOMException("Blocked", "NotAllowedError"),
    });

    await expect(speechCheck({ SpeechRecognition: speech })).resolves.toEqual({
      status: "unsupported",
    });
    expect(speech.available).toHaveBeenCalledOnce();
  });
});

describe("speechRecognitionOptions", () => {
  it("asks for on-device English at the given quality", () => {
    expect(speechRecognitionOptions("dictation")).toEqual(DICTATION_OPTIONS);
    expect(speechRecognitionOptions("command")).toEqual(COMMAND_OPTIONS);
  });
});

describe("installSpeechPack", () => {
  it("installs the pack at the quality the check settled on", async () => {
    const speech = speechRecognition({});

    await expect(installSpeechPack("command", { SpeechRecognition: speech })).resolves.toBe(true);
    expect(speech.install).toHaveBeenCalledWith(COMMAND_OPTIONS);
  });

  it("passes on Chrome refusing or failing the install", async () => {
    const speech = speechRecognition({});
    vi.spyOn(speech, "install").mockResolvedValue(false);

    await expect(installSpeechPack("dictation", { SpeechRecognition: speech })).resolves.toBe(
      false,
    );
  });

  it("propagates an install error, such as a lost click", async () => {
    const speech = speechRecognition({});
    const failure = new DOMException("Needs a click", "NotAllowedError");
    vi.spyOn(speech, "install").mockRejectedValue(failure);

    await expect(installSpeechPack("command", { SpeechRecognition: speech })).rejects.toBe(failure);
  });

  it("fails clearly without on-device speech recognition", async () => {
    await expect(installSpeechPack("command", {})).rejects.toThrow(/not available/);
  });
});

describe("createSpeechAdapter", () => {
  it("remembers the probed quality for install() and the recognition session", async () => {
    const speech = speechRecognition({ dictation: "unavailable", command: "downloadable" });
    const adapter = createSpeechAdapter({ SpeechRecognition: speech });

    expect(adapter.quality()).toBeUndefined();
    await expect(adapter.check()).resolves.toEqual({ status: "missing", quality: "command" });
    expect(adapter.quality()).toBe("command");
    await expect(adapter.install()).resolves.toBe(true);
    expect(speech.install).toHaveBeenCalledWith(COMMAND_OPTIONS);
  });

  it("installs at dictation quality when dictation is available", async () => {
    const speech = speechRecognition({ dictation: "downloadable", command: "unavailable" });
    const adapter = createSpeechAdapter({ SpeechRecognition: speech });

    await adapter.check();
    await adapter.install();

    expect(adapter.quality()).toBe("dictation");
    expect(speech.install).toHaveBeenCalledWith(DICTATION_OPTIONS);
  });

  it("probes and installs when the click comes before any check", async () => {
    const speech = speechRecognition({ dictation: "unavailable", command: "downloadable" });
    const adapter = createSpeechAdapter({ SpeechRecognition: speech });

    await expect(adapter.install()).resolves.toBe(true);

    expect(adapter.quality()).toBe("command");
    expect(speech.install).toHaveBeenCalledWith(COMMAND_OPTIONS);
  });

  it("rejects clearly when the device has no pack to install", async () => {
    const speech = speechRecognition({ dictation: "unavailable", command: "unavailable" });
    const adapter = createSpeechAdapter({ SpeechRecognition: speech });

    await expect(adapter.install()).rejects.toThrow(/no on-device speech pack/);
    expect(adapter.quality()).toBeUndefined();
    expect(speech.install).not.toHaveBeenCalled();
  });

  it("rejects clearly without on-device speech recognition", async () => {
    const adapter = createSpeechAdapter({});

    await expect(adapter.install()).rejects.toThrow(/no on-device speech pack/);
    expect(adapter.quality()).toBeUndefined();
  });
});
