import { useEffect, useState } from "react";
import { advance, atRest, isMoving, withSeats, type Stage } from "../model/table-stage";

/** The table on the stage with that many chairs, frame by frame while they move. */
export function useStage(count: number, moves: boolean): Stage {
  const [stage, setStage] = useState(() => atRest(count));
  const [seated, setSeated] = useState(count);
  if (seated !== count) {
    setSeated(count);
    setStage(withSeats(stage, count, moves));
  }

  const moving = isMoving(stage);
  useEffect(() => {
    if (!moving) return;
    let before = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const elapsed = Math.max(0, now - before) / 1000;
      before = now;
      setStage((shown) => advance(shown, elapsed));
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  return stage;
}
