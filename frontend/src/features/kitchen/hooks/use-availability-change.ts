import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { changeAvailability } from "../api/kitchen-api";
import { useCommandProblemText, useKitchen } from "../components/kitchen-context";
import type { AvailabilityChange, AvailabilityReceipt } from "../model/types";
import type { CommandResult } from "./use-kitchen-commands";

export interface AvailabilityChanger {
  /** Closes or reopens a product and tells the person what Menu confirmed. */
  change: (productId: string, productName: string, change: AvailabilityChange) => Promise<CommandResult<AvailabilityReceipt>>;
  running: (productId: string, change: AvailabilityChange) => boolean;
}

const commandOf = (productId: string, change: AvailabilityChange) => `availability:${productId}:${JSON.stringify(change)}`;

/**
 * A change of a product's availability, sent to the Menu service through the kitchen. Only Menu's receipt counts as
 * success; a receipt without a change says the product already was in that state.
 */
export function useAvailabilityChange(): AvailabilityChanger {
  const t = useTranslations("kitchen.availability");
  const { commands, notify } = useKitchen();
  const problemText = useCommandProblemText();

  const change = useCallback(
    async (productId: string, productName: string, wanted: AvailabilityChange) => {
      const result = await commands.run(commandOf(productId, wanted), (key) => changeAvailability(productId, wanted, key));
      if (result.ok) {
        const unchanged = result.value.outcome === "NO_CHANGE";
        notify(t(unchanged ? "unchanged" : `changed.${result.value.status}`, { name: productName }));
      } else {
        notify(problemText(result.problem), "problem");
      }
      return result;
    },
    [commands, notify, problemText, t],
  );

  const running = useCallback(
    (productId: string, wanted: AvailabilityChange) => commands.running(commandOf(productId, wanted)),
    [commands],
  );

  return { change, running };
}
