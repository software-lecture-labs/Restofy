import type { ToastMessage } from "@/shared/hooks/use-toast";

const look =
  "fixed bottom-24 left-1/2 z-40 w-max max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-[14px] bg-fg px-[18px] py-3 font-medium text-canvas";

/** Tells what has just happened; see `useToast`. */
export function Toast({ message }: Readonly<{ message: ToastMessage | null }>) {
  return (
    <>
      {/* Always there, so that a screen reader notices what appears in it. */}
      <div aria-live="polite">{message?.kind === "done" && <p className={look}>{message.text}</p>}</div>
      {message?.kind === "problem" && (
        <p role="alert" className={look}>
          {message.text}
        </p>
      )}
    </>
  );
}
