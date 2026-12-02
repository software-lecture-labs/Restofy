import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/lib/api";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("./auth-api", () => ({ refresh }));

import { withStaffSession } from "./renewal";

beforeEach(() => {
  refresh.mockReset();
});

describe("withStaffSession", () => {
  it("leaves a request that works alone", async () => {
    await expect(withStaffSession(async () => "ok")).resolves.toBe("ok");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("renews the session once when the access cookie has run out, then asks again", async () => {
    const action = vi.fn().mockRejectedValueOnce(new ApiError(401)).mockResolvedValueOnce("ok");
    refresh.mockResolvedValue({});

    await expect(withStaffSession(action)).resolves.toBe("ok");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("does not ask a third time", async () => {
    const action = vi.fn().mockRejectedValue(new ApiError(401));
    refresh.mockResolvedValue({});

    await expect(withStaffSession(action)).rejects.toMatchObject({ status: 401 });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403])("reports a refused refresh (%i) as signed out", async (status) => {
    const action = vi.fn().mockRejectedValue(new ApiError(401));
    refresh.mockRejectedValue(new ApiError(status));

    await expect(withStaffSession(action)).rejects.toMatchObject({ status: 401 });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("reports an unreachable Auth service as such", async () => {
    refresh.mockRejectedValue(new ApiError(0));
    await expect(withStaffSession(() => Promise.reject(new ApiError(401)))).rejects.toMatchObject({ status: 0 });
  });

  it.each([0, 403, 409, 503])("never repeats a request that failed with %i", async (status) => {
    const action = vi.fn().mockRejectedValue(new ApiError(status));
    await expect(withStaffSession(action)).rejects.toMatchObject({ status });
    expect(action).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
