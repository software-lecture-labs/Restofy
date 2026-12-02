import { useEffect, useState } from "react";

const duration = 900;

/** Fills a number up from zero once, when it first appears. A later change is shown at once. */
export function useCountUp(target: number, animate: boolean): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!animate) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, Math.max(0, (now - start) / duration));
      setProgress(1 - (1 - share) ** 3);
      if (share < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [animate]);

  return animate ? Math.round(target * progress) : target;
}
