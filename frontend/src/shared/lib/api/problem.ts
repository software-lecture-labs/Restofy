import { ApiError } from "./client";

/** What went wrong with a request, in terms a screen can explain. */
export type ProblemKind =
  | "offline"
  | "signedOut"
  | "forbidden"
  | "notFound"
  | "conflict"
  | "rateLimited"
  | "unavailable"
  | "unexpected";

export type Problem = Readonly<{ kind: ProblemKind; retryAfter?: number }>;

const KINDS: Readonly<Record<number, ProblemKind>> = {
  0: "offline",
  401: "signedOut",
  403: "forbidden",
  404: "notFound",
  409: "conflict",
  429: "rateLimited",
  502: "unavailable",
  503: "unavailable",
  504: "unavailable",
};

export function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiError)) return { kind: "unexpected" };
  const kind = KINDS[error.status] ?? "unexpected";
  return error.retryAfterSeconds === undefined ? { kind } : { kind, retryAfter: error.retryAfterSeconds };
}
