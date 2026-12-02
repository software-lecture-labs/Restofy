import { useLayoutEffect, useRef, type RefObject } from "react";
import type { TableActions } from "./use-table-actions";

/**
 * Taking a table into or out of use replaces the button that was pressed. The focus moves on to the first of the new
 * ones, unless the person has gone elsewhere meanwhile.
 */
export function useFollowedFocus(
  item: RefObject<HTMLElement | null>,
  passive: boolean,
  actions: TableActions | undefined,
): TableActions | undefined {
  const asked = useRef(false);
  useLayoutEffect(() => {
    if (!asked.current) return;
    asked.current = false;
    if (document.activeElement !== document.body) return;
    item.current?.querySelector<HTMLElement>("[data-wake], [data-edit]")?.focus({ preventScroll: true });
  }, [item, passive]);
  return (
    actions && {
      ...actions,
      setActive: (active) => {
        asked.current = true;
        actions.setActive(active);
      },
    }
  );
}
