import { useCallback, useEffect, useState } from "react";

type Kind = "done" | "problem";

export type ToastMessage = Readonly<{ text: string; kind: Kind }>;

/** A problem takes longer to read than a confirmation. */
const times: Record<Kind, number> = { done: 2600, problem: 7000 };

/** A short message for `Toast` that goes away by itself. The next one takes its place. */
export function useToast(): readonly [message: ToastMessage | null, show: (text: string, kind?: Kind) => void] {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), times[message.kind]);
    return () => clearTimeout(timer);
  }, [message]);
  const show = useCallback((text: string, kind: Kind = "done") => setMessage({ text, kind }), []);
  return [message, show];
}
