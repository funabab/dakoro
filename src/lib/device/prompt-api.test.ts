import { describe, expect, it, vi } from "vitest";
import {
  NANO_CREATE_OPTIONS,
  type NanoAvailability,
  type NanoLanguageModel,
  nanoNeedsDownload,
  type PromptApiEnvironment,
  promptApiStatus,
} from "./prompt-api";

function languageModel(availability: NanoAvailability | Error | DOMException): NanoLanguageModel {
  return {
    availability: vi.fn(async () => {
      if (typeof availability !== "string") throw availability;
      return availability;
    }),
    create: vi.fn(async () => ({ destroy: vi.fn() })),
  };
}

describe("promptApiStatus", () => {
  it("is unsupported without LanguageModel", async () => {
    await expect(promptApiStatus({})).resolves.toEqual({ kind: "unsupported" });
  });

  it("is unsupported when LanguageModel has no availability()", async () => {
    const environment = { LanguageModel: {} } as unknown as PromptApiEnvironment;
    await expect(promptApiStatus(environment)).resolves.toEqual({ kind: "unsupported" });
  });

  it("is cannot-run, with no reasons, when Chrome reports unavailable", async () => {
    await expect(promptApiStatus({ LanguageModel: languageModel("unavailable") })).resolves.toEqual(
      {
        kind: "cannot-run",
        reasons: [],
      },
    );
  });

  it.each(["available", "downloadable", "downloading"] as const)(
    "is ok when Chrome reports %s",
    async (availability) => {
      await expect(
        promptApiStatus({ LanguageModel: languageModel(availability) }),
      ).resolves.toEqual({
        kind: "ok",
      });
    },
  );

  it("checks the same create options every Nano call uses", async () => {
    const model = languageModel("available");
    await promptApiStatus({ LanguageModel: model });

    expect(model.availability).toHaveBeenCalledWith(NANO_CREATE_OPTIONS);
    expect(NANO_CREATE_OPTIONS).toEqual({
      expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
  });

  it("names the message when availability() rejects", async () => {
    const reason = new DOMException("Blocked by policy", "NotAllowedError");
    await expect(promptApiStatus({ LanguageModel: languageModel(reason) })).resolves.toEqual({
      kind: "cannot-run",
      reasons: ["Blocked by policy"],
    });
  });
});

describe("nanoNeedsDownload", () => {
  it.each([
    ["downloadable", true],
    ["downloading", true],
    ["available", false],
    ["unavailable", false],
  ] as const)("is %s -> %s", async (availability, expected) => {
    await expect(nanoNeedsDownload({ LanguageModel: languageModel(availability) })).resolves.toBe(
      expected,
    );
  });

  it("is false without the Prompt API", async () => {
    await expect(nanoNeedsDownload({})).resolves.toBe(false);
  });

  it("checks the same create options as a real call", async () => {
    const model = languageModel("downloadable");
    await nanoNeedsDownload({ LanguageModel: model });
    expect(model.availability).toHaveBeenCalledWith(NANO_CREATE_OPTIONS);
  });
});
