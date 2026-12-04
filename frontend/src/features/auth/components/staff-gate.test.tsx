import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";

const replace = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ replace: (path: string) => replace(path) }));
const api = vi.hoisted(() => ({ getSession: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../api/auth-api", () => api);

import { StaffGate, useStaffRole } from "./staff-gate";

const session = (status = "AUTHENTICATED") => ({
  status,
  role: "WAITER",
  idleExpiresAt: "2030-01-01T10:00:00Z",
  absoluteExpiresAt: "2030-01-01T18:00:00Z",
});
const open = () => renderWithIntl(<StaffGate>Panel</StaffGate>);

beforeEach(() => {
  vi.resetAllMocks();
});

function RoleOfThePerson() {
  return <p>Rol: {useStaffRole() ?? "yok"}</p>;
}

describe("useStaffRole", () => {
  it("tells the screen behind the gate the role Auth confirmed", async () => {
    api.getSession.mockResolvedValue(session());
    renderWithIntl(
      <StaffGate>
        <RoleOfThePerson />
      </StaffGate>,
    );
    expect(await screen.findByText("Rol: WAITER")).toBeInTheDocument();
  });

  it("knows no role outside the gate", () => {
    renderWithIntl(<RoleOfThePerson />);
    expect(screen.getByText("Rol: yok")).toBeInTheDocument();
  });
});

describe("StaffGate", () => {
  it("shows the screen only after Auth has confirmed the session", async () => {
    api.getSession.mockResolvedValue(session());
    open();

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
    expect(await screen.findByText("Panel")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the screen when only the access cookie had expired", async () => {
    api.getSession.mockRejectedValue(new ApiError(401));
    api.refresh.mockResolvedValue(session());
    open();

    expect(await screen.findByText("Panel")).toBeInTheDocument();
  });

  it.each([401, 403])("sends a person without a session to the login (refresh answers %i)", async (status) => {
    api.getSession.mockRejectedValue(new ApiError(401));
    api.refresh.mockRejectedValue(new ApiError(status));
    open();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });

  it.each(["MFA_PENDING", "PASSWORD_PENDING"])("sends a half-finished session (%s) to the login", async (status) => {
    api.getSession.mockResolvedValue(session(status));
    open();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });

  it("says that Auth cannot be reached and keeps the screen hidden", async () => {
    api.getSession.mockRejectedValue(new ApiError(0));
    open();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
