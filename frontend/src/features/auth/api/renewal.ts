import { ApiError } from "@/shared/lib/api";
import { refresh } from "./auth-api";

function hasStatus(error: unknown, ...statuses: number[]): boolean {
  return error instanceof ApiError && statuses.includes(error.status);
}

/**
 * Runs a request of a staff screen. The access cookie lives only a few minutes while the session itself lasts longer,
 * so an answer of 401 (the service turned the request away and did nothing) renews the session once and asks again.
 * Every other failure is passed on and never repeated. When the renewal is refused too, the answer stays 401.
 */
export async function withStaffSession<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!hasStatus(error, 401)) throw error;
  }
  try {
    await refresh();
  } catch (error) {
    throw hasStatus(error, 401, 403) ? new ApiError(401) : error;
  }
  return action();
}
