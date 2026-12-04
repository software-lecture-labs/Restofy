import { ApiError } from "@/shared/lib/api";

/**
 * Why the menu could not be shown, in the customer's terms. The Menu Service answers every case in which it cannot vouch for
 * the restaurant (no QR session, an invalid or expired one, another restaurant's address, an unknown product) with the same
 * 404, on purpose: the page cannot tell them apart and must not pretend to.
 */
export type MenuErrorKind =
  | "session" // 404: no verified QR session, or the thing asked for does not exist
  | "unverified" // 503: the restaurant could not be verified right now
  | "tooManyRequests" // 429
  | "invalidLink" // 400
  | "offline" // no answer at all
  | "unknown";

export function menuErrorKind(error: unknown): MenuErrorKind {
  if (!(error instanceof ApiError)) return "unknown";
  switch (error.status) {
    case 0:
      return "offline";
    case 400:
      return "invalidLink";
    case 404:
      return "session";
    case 429:
      return "tooManyRequests";
    case 503:
      return "unverified";
    default:
      return "unknown";
  }
}

/** Whether trying again can help: a missing session needs a new QR scan, not a retry. */
export function isRetryable(kind: MenuErrorKind): boolean {
  return kind !== "session" && kind !== "invalidLink";
}
