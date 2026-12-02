import { useEffect, useState, type RefObject } from "react";

/**
 * Something that opens on a button and closes again with the button, with Escape or when the person turns to something
 * outside. Escape brings the focus back to the button.
 */
export function useDisclosure(
  container: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
): readonly [open: boolean, setOpen: (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onLeave = ({ target }: Event) => {
      if (!container.current?.contains(target as Node)) setOpen(false);
    };
    const onKey = ({ key }: KeyboardEvent) => {
      if (key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onLeave);
    document.addEventListener("focusin", onLeave);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onLeave);
      document.removeEventListener("focusin", onLeave);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, container, button]);
  return [open, setOpen];
}
