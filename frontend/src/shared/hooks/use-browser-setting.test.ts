import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBrowserSetting } from "./use-browser-setting";

const views = ["plan", "list"] as const;
const showView = () => renderHook(() => useBrowserSetting("test.view", views)).result;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("useBrowserSetting", () => {
  it("starts with the first value and remembers another one", () => {
    const view = showView();
    expect(view.current[0]).toBe("plan");
    act(() => view.current[1]("list"));
    expect(view.current[0]).toBe("list");
    expect(showView().current[0]).toBe("list");
  });

  it("changes everywhere it is shown, in this tab and in others", () => {
    const first = showView();
    const second = showView();
    act(() => first.current[1]("list"));
    expect(second.current[0]).toBe("list");

    localStorage.setItem("test.view", "plan");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "test.view" }));
    });
    expect(first.current[0]).toBe("plan");
  });

  it("ignores a value it does not know", () => {
    localStorage.setItem("test.view", "cinema");
    expect(showView().current[0]).toBe("plan");
  });

  it("still works where the browser keeps nothing", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const view = showView();
    act(() => view.current[1]("list"));
    expect(view.current[0]).toBe("list");
  });
});
