import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";

const replace = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({ getSession: vi.fn(), refresh: vi.fn(), regenerateRecoveryCodes: vi.fn() }));
const router = { replace };

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/shared/lib/theme/actions", () => ({ setTheme: vi.fn() }));
vi.mock("../api/auth-api", () => api);

import { StaffHome } from "./staff-home";
import { StaffAccountDialog } from "./staff-account-dialog";

const session = (overrides = {}) => ({
  status: "AUTHENTICATED",
  role: "WAITER",
  idleExpiresAt: "2030-01-01T10:00:00Z",
  absoluteExpiresAt: "2030-01-01T18:00:00Z",
  ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("StaffHome", () => {
  it.each([["ADMIN", "/admin/tables"], ["WAITER", "/admin/waiter"], ["KITCHEN", "/admin/kitchen"]])(
    "opens the panel for %s",
    async (role, path) => {
      api.getSession.mockResolvedValue(session({ role }));
      renderWithIntl(<StaffHome />);

      await waitFor(() => expect(replace).toHaveBeenCalledWith(path));
    },
  );

  it("renews an expired access cookie before opening the panel", async () => {
    api.getSession.mockRejectedValue(new ApiError(401));
    api.refresh.mockResolvedValue(session({ role: "KITCHEN" }));
    renderWithIntl(<StaffHome />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/kitchen"));
  });

  it("does not try to refresh when the Auth service is merely unreachable", async () => {
    api.getSession.mockRejectedValue(new ApiError(0));
    renderWithIntl(<StaffHome />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it.each([401, 403])("sends a person whose refresh returns %s to the login", async (status) => {
    api.getSession.mockRejectedValue(new ApiError(401));
    api.refresh.mockRejectedValue(new ApiError(status));
    renderWithIntl(<StaffHome />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

  it("sends a session that still waits for its second factor to the login", async () => {
    api.getSession.mockResolvedValue(session({ status: "MFA_PENDING" }));
    renderWithIntl(<StaffHome />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

});

describe("StaffAccountDialog", () => {
  const open = (onClose = vi.fn()) => renderWithIntl(<StaffAccountDialog title="Hesap bilgilerim" onClose={onClose} />);
  const closeButton = () => screen.getByRole("button", { name: "Hesap bilgilerini kapat" });

  it("shows the fresh role, dates and password action without admin recovery controls for a waiter", async () => {
    api.getSession.mockResolvedValue(session());
    const { container } = open();

    expect(await screen.findByText("Garson")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Hesap bilgilerim" })).toBeInTheDocument();
    expect(container.querySelector('time[datetime="2030-01-01T10:00:00Z"]')).toBeInTheDocument();
    expect(container.querySelector('time[datetime="2030-01-01T18:00:00Z"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parolanı değiştir" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kurtarma kodlarını yenile" })).not.toBeInTheDocument();
  });

  it("tells the person when the Auth service cannot be reached, without leaving the page", async () => {
    api.getSession.mockRejectedValue(new ApiError(0));
    open();

    expect(await screen.findByRole("alert")).toHaveTextContent("Oturum bilgisi şu an alınamıyor");
    expect(replace).not.toHaveBeenCalled();
  });

  it("supports an explicit close button", () => {
    const onClose = vi.fn();
    api.getSession.mockReturnValue(new Promise(() => {}));
    open(onClose);

    fireEvent.click(closeButton());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the dialog open until newly issued recovery codes are acknowledged", async () => {
    const onClose = vi.fn();
    const code = "aaaa-bbbb-cccc-dddd-eeee";
    api.getSession.mockResolvedValue(session({ role: "ADMIN" }));
    api.regenerateRecoveryCodes.mockResolvedValue([code]);
    open(onClose);

    fireEvent.click(await screen.findByRole("button", { name: "Kurtarma kodlarını yenile" }));
    fireEvent.change(screen.getByLabelText("Parolan"), { target: { value: "test-password" } });
    fireEvent.change(screen.getByLabelText("Doğrulama kodu"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Yeni kodları al" }));
    expect(closeButton()).toBeDisabled();
    expect(await screen.findByText(code)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kaydettim, devam et" }));
    fireEvent.click(closeButton());
    expect(onClose).toHaveBeenCalledOnce();
  });
});
