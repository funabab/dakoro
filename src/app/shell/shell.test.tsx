import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getModelStatus, setModelStatus, useModelStatus } from "../model-status";
import { useOnline } from "./useOnline";
import { useSidebarState } from "./useSidebarState";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  setModelStatus("ready");
  vi.restoreAllMocks();
});

describe("useSidebarState", () => {
  it("starts expanded, and remembers a collapse on this device", () => {
    const first = renderHook(() => useSidebarState());
    expect(first.result.current.collapsed).toBe(false);
    act(() => first.result.current.toggle());
    expect(first.result.current.collapsed).toBe(true);
    expect(window.localStorage.getItem("dakoro-sidebar")).toBe("collapsed");
    first.unmount();
    expect(renderHook(() => useSidebarState()).result.current.collapsed).toBe(true);
  });

  it("reads a stored choice without touching storage before mount", () => {
    window.localStorage.setItem("dakoro-sidebar", "collapsed");
    const { result } = renderHook(() => useSidebarState());
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.collapsed).toBe(false);
    expect(window.localStorage.getItem("dakoro-sidebar")).toBe("expanded");
  });

  it("toggles with Cmd/Ctrl+B, and leaves a plain B alone", () => {
    const { result } = renderHook(() => useSidebarState());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "b" }));
    });
    expect(result.current.collapsed).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", ctrlKey: true }));
    });
    expect(result.current.collapsed).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "B", metaKey: true }));
    });
    expect(result.current.collapsed).toBe(false);
  });

  it("still toggles when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useSidebarState());
    expect(result.current.collapsed).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.collapsed).toBe(true);
  });
});

describe("useOnline", () => {
  it("follows the browser's online and offline events", () => {
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(result.current).toBe(false);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current).toBe(true);
  });

  it("starts from navigator.onLine", () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(false);
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  });
});

describe("model status", () => {
  it("starts ready (model loading is not built yet) and reaches the rail", async () => {
    expect(getModelStatus()).toBe("ready");
    const { result } = renderHook(() => useModelStatus());
    expect(result.current).toBe("ready");
    act(() => setModelStatus("loading"));
    await waitFor(() => expect(result.current).toBe("loading"));
    expect(getModelStatus()).toBe("loading");
  });
});
