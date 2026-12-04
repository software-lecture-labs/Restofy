import type { Locale } from "@/shared/lib/i18n/config";
import { en } from "./en";
import type { MessagePath } from "./shape";
import { tr } from "./tr";

export type MenuTextKey = MessagePath<typeof tr>;

export const menuMessages = { tr, en } as const satisfies Record<Locale, unknown>;
