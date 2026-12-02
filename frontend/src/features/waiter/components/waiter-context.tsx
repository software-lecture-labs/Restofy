"use client";

import { createContext, use } from "react";
import type { ToastMessage } from "@/shared/hooks/use-toast";
import type { Board } from "../hooks/use-waiter-board";
import type { WaiterActions } from "../hooks/use-waiter-actions";

export type WaiterContextValue = Readonly<{
  board: Board;
  actions: WaiterActions;
  /** The last short message of the panel, for whichever window is on top to show. */
  message: ToastMessage | null;
  /** A modal window shows the messages while it is open; the page behind it would be covered. */
  hostMessages: (hosting: boolean) => void;
}>;

const WaiterContext = createContext<WaiterContextValue | null>(null);

export const WaiterProvider = WaiterContext;

/** The board and the commands of the waiter panel; only available inside `WaiterPanel`. */
export function useWaiter(): WaiterContextValue {
  const value = use(WaiterContext);
  if (!value) throw new Error("useWaiter must be used inside WaiterPanel");
  return value;
}
