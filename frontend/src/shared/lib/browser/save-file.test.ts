import { afterEach, describe, expect, it, vi } from "vitest";
import { saveFile } from "./save-file";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("saveFile", () => {
  it("hands the file to the browser under its name and lets it go afterwards", () => {
    vi.useFakeTimers();
    const file = new Blob(["png"], { type: "image/png" });
    URL.createObjectURL = vi.fn(() => "blob:file");
    URL.revokeObjectURL = vi.fn();
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });

    saveFile(file, "masa-4-qr.png");

    expect(URL.createObjectURL).toHaveBeenCalledWith(file);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe("masa-4-qr.png");
    expect(clicked[0].href).toBe("blob:file");
    expect(clicked[0].isConnected).toBe(false);
    // Some browsers start the download only after the click returned.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:file");
  });
});
