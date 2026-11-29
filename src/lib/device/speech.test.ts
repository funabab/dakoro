import { describe, expect, it, vi } from "vitest";
import {
  createSpeechAdapter,
  installSpeechPack,
  SPEECH_RECOGNITION_OPTIONS,
  type SpeechAvailability,
  type SpeechRecognitionStatic,
  speechStatus,
} from "./speech";

function speechRecognition(availability: SpeechAvailability | Error): SpeechRecognitionStatic {
  return {
    available: vi.fn(async () => {
      if (availability instanceof Error) throw availability;
      return availability;
    }),
    install: vi.fn(async () => true),
  };
}

describe("speechStatus", () => {
  it("is unsupported without on-device speech recognition", async () => {
    await expect(speechStatus({})).resolves.toBe("unsupported");
  });

  it("is unsupported when the static methods are missing", async () => {
    const environment = { SpeechRecognition: {} } as unknown as {
      SpeechRecognition: SpeechRecognitionStatic;
    };
    await expect(speechStatus(environment)).resolves.toBe("unsupported");
  });

  it("is ready when the English pack is available", async () => {
    await expect(speechStatus({ SpeechRecognition: speechRecognition("available") })).resolves.toBe(
      "ready",
    );
  });

  it.each(["downloadable", "downloading"] as const)("is missing when %s", async (availability) => {
    await expect(
      speechStatus({ SpeechRecognition: speechRecognition(availability) }),
    ).resolves.toBe("missing");
  });

  it("is unsupported when Chrome offers no pack", async () => {
    await expect(
      speechStatus({ SpeechRecognition: speechRecognition("unavailable") }),
    ).resolves.toBe("unsupported");
  });

  it("checks on-device English dictation only", async () => {
    const speech = speechRecognition("available");
    await speechStatus({ SpeechRecognition: speech });

    expect(speech.available).toHaveBeenCalledWith(SPEECH_RECOGNITION_OPTIONS);
    expect(SPEECH_RECOGNITION_OPTIONS).toEqual({
      langs: ["en-US"],
      processLocally: true,
      quality: "dictation",
    });
  });

  it("turns voice input off when availability rejects", async () => {
    const speech = speechRecognition(new DOMException("Blocked", "NotAllowedError"));
    await expect(speechStatus({ SpeechRecognition: speech })).resolves.toBe("unsupported");
  });
});

describe("installSpeechPack", () => {
  it("installs the same on-device pack and reports success", async () => {
    const speech = speechRecognition("downloadable");
    const install = vi.spyOn(speech, "install").mockResolvedValue(true);

    await expect(installSpeechPack({ SpeechRecognition: speech })).resolves.toBe(true);
    expect(install).toHaveBeenCalledWith(SPEECH_RECOGNITION_OPTIONS);
  });

  it("passes on Chrome refusing or failing the install", async () => {
    const speech = speechRecognition("downloadable");
    vi.spyOn(speech, "install").mockResolvedValue(false);

    await expect(installSpeechPack({ SpeechRecognition: speech })).resolves.toBe(false);
  });

  it("propagates an install error, such as a lost click", async () => {
    const speech = speechRecognition("downloadable");
    const failure = new DOMException("Needs a click", "NotAllowedError");
    vi.spyOn(speech, "install").mockRejectedValue(failure);

    await expect(installSpeechPack({ SpeechRecognition: speech })).rejects.toBe(failure);
  });

  it("fails clearly without on-device speech recognition", async () => {
    await expect(installSpeechPack({})).rejects.toThrow(/not available/);
  });

  it("is what the adapter's install() calls", async () => {
    const speech = speechRecognition("downloadable");
    const adapter = createSpeechAdapter({ SpeechRecognition: speech });
    await expect(adapter.install()).resolves.toBe(true);
  });
});
