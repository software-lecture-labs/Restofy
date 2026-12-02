/**
 * A short two-note chime made by the browser itself, so no sound file is needed. Browsers only let a page play sound
 * after the person has interacted with it; `unlockChime` is therefore called from the click that switches sound on,
 * and, when the choice was remembered from an earlier visit, from the first touch or key press after the page opens.
 */
let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Context = typeof window === "undefined" ? undefined : window.AudioContext;
  if (!Context) return null;
  context = new Context();
  return context;
}

export function unlockChime(): void {
  void audio()?.resume().catch(() => undefined);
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
