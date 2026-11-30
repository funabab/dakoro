import { afterEach, describe, expect, it, vi } from "vitest";
import { acknowledgeCloudNotice, isCloudNoticeAcknowledged } from "./cloud-notice";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("the cloud reader's notice", () => {
  it("is acknowledged per account, in this browser", () => {
    expect(isCloudNoticeAcknowledged("ada")).toBe(false);
    acknowledgeCloudNotice("ada");
    expect(isCloudNoticeAcknowledged("ada")).toBe(true);
    expect(isCloudNoticeAcknowledged("bea")).toBe(false);
    expect(isCloudNoticeAcknowledged(null)).toBe(false);
    expect(window.localStorage.getItem("dakoro.cloud-notice:ada")).toBe("1");
  });

  it("still holds for the page when the browser keeps no site data", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    acknowledgeCloudNotice("cy");
    expect(isCloudNoticeAcknowledged("cy")).toBe(true);
    expect(isCloudNoticeAcknowledged("di")).toBe(false);
  });
});
