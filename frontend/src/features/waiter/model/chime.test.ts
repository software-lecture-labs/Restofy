import { afterEach, describe, expect, it, vi } from "vitest";

/** The module keeps its audio context, so every test starts from a fresh copy. */
async function load() {
  vi.resetModules();
  return import("./chime");
}

function fakeAudio(state: "running" | "suspended") {
  const oscillators: { start: ReturnType<typeof vi.fn> }[] = [];
  const node = () => ({ connect: vi.fn((next: unknown) => next) });
  const context = {
    state,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: vi.fn(() => {
      const oscillator = { ...node(), type: "", frequency: { value: 0 }, start: vi.fn(), stop: vi.fn() };
      oscillators.push(oscillator);
      return oscillator;
    }),
    createGain: vi.fn(() => ({
      ...node(),
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    })),
  };
  vi.stubGlobal(
    "AudioContext",
    vi.fn(function AudioContext() {
      return context;
    }),
  );
  return { context, oscillators };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("chime", () => {
  it("plays two notes once the browser lets the page make sound", async () => {
    const { context, oscillators } = fakeAudio("running");
    const { playChime, unlockChime } = await load();

    unlockChime();
    playChime();

    expect(context.resume).toHaveBeenCalledOnce();
    expect(oscillators).toHaveLength(2);
    expect(oscillators.every(({ start }) => start.mock.calls.length === 1)).toBe(true);
  });

  it("stays silent while the browser has not allowed sound", async () => {
    const { oscillators } = fakeAudio("suspended");
    const { playChime } = await load();
    playChime();
    expect(oscillators).toHaveLength(0);
  });

  it("does nothing in a browser without Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { playChime, unlockChime } = await load();
    expect(() => {
      unlockChime();
      playChime();
    }).not.toThrow();
  });
});
