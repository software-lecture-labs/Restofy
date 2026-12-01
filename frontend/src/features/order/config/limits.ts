/**
 * The limits the Order service enforces, repeated here only to guide the screen (stepper bounds, text counters). The
 * server stays the judge: going past one is answered with QUANTITY_LIMIT_EXCEEDED or a validation error.
 */
export const MAX_ITEM_QUANTITY = 50;
export const MAX_TEXT_LENGTH = 300;
