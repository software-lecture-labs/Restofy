import type { Locale } from "@/shared/lib/i18n/config";
import { en } from "./en";
import type { MessagePath } from "./shape";
import { tr } from "./tr";

/** The namespace under which the menu texts are added to the page's messages. */
export const MENU_NAMESPACE = "customerMenu";

export type MenuTextKey = MessagePath<typeof tr>;

export const menuMessages = { tr, en } as const satisfies Record<Locale, unknown>;
