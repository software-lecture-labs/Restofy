/**
 * A short two-note chime made by the browser itself, so no sound file is needed. Browsers only let a page play sound
 * after the person has interacted with it; `unlockChime` is therefore called from the click that switches sound on,
 * and, when the choice was remembered from an earlier visit, from the first click, tap or key press after the page
 * opens. Touch screens allow sound only when the finger is lifted, so a press that is refused is simply tried again.
 */
let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Context = typeof window === "undefined" ? undefined : window.AudioContext;
  if (!Context) return null;
  context = new Context();
  return context;
}

/** Asks the browser to allow sound. Resolves to whether it did; a refusal is not an error, the caller may try again. */
export async function unlockChime(): Promise<boolean> {
  const ctx = audio();
  if (!ctx) return false;
  try {
    await ctx.resume();
  } catch {
    return false;
  }
  return ctx.state === "running";
}

export function playChime(): void {
  const ctx = audio();
  if (ctx?.state !== "running") return;
  const start = ctx.currentTime;
  [880, 1318.5].forEach((frequency, index) => {
    const at = start + index * 0.16;
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.type = "sine";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    tone.connect(volume).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + 0.4);
  });
}
