import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { ApiError } from "@/shared/lib/api";

const replace = vi.hoisted(() => vi.fn());
// Like the real one, the router object is the same on every render.
const router = vi.hoisted(() => ({ replace: undefined as unknown }));
router.replace = replace;
const api = vi.hoisted(() => ({ openTableSession: vi.fn() }));
const csrf = vi.hoisted(() => ({ remember: vi.fn(), forget: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./menu-api", () => api);
vi.mock("@/shared/lib/api", async (original) => ({
  ...(await original<typeof import("@/shared/lib/api")>()),
  rememberGuestCsrfToken: csrf.remember,
  forgetGuestCsrfToken: csrf.forget,
}));

import { RESTAURANT_KEY, TableEntry } from "./table-entry";

const TOKEN = "A".repeat(43);

function scan(hash: string) {
  window.history.replaceState(null, "", `/table${hash}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.openTableSession.mockResolvedValue({ tableSession: { restaurantId: "rest-1" }, csrfToken: "csrf-from-open" });
});

describe("TableEntry", () => {
  it("opens the session from the token in the fragment, removes the fragment and goes to the menu", async () => {
    scan(`#token=${TOKEN}`);
    renderWithIntl(<TableEntry />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/table/menu"));
    expect(api.openTableSession).toHaveBeenCalledWith(TOKEN);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/table");
    expect(csrf.remember).toHaveBeenCalledWith("csrf-from-open");
    expect(sessionStorage.getItem(RESTAURANT_KEY)).toBe("rest-1");
  });

  it("forgets the proof of an earlier session before opening a new one", async () => {
    scan(`#token=${TOKEN}`);
    renderWithIntl(<TableEntry />);

    await waitFor(() => expect(csrf.forget).toHaveBeenCalled());
  });

  it.each([["", "no fragment"], ["#token=short", "a malformed token"], [`#other=${TOKEN}`, "another fragment"]])(
    "asks to scan again and sends nothing for %s (%s)",
    async (hash) => {
      scan(hash);
      renderWithIntl(<TableEntry />);

      expect(await screen.findByText(/masa kodu yok/)).toBeInTheDocument();
      expect(api.openTableSession).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Tekrar dene" })).not.toBeInTheDocument();
    },
  );

  it("explains a refused code without offering a retry that cannot help", async () => {
    api.openTableSession.mockRejectedValue(new ApiError(404));
    scan(`#token=${TOKEN}`);
    renderWithIntl(<TableEntry />);

    expect(await screen.findByText(/QR kodu geçersiz, kapalı ya da süresi dolmuş olabilir/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tekrar dene" })).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(429), /Çok fazla deneme/],
    [new ApiError(503), /masa oturumu açılamıyor/],
    [new ApiError(0), /masa oturumu açılamıyor/],
    [new Error("boom"), /masa oturumu açılamıyor/],
  ])("offers a retry for a temporary problem, and retries with the token kept in memory", async (error, message) => {
    api.openTableSession.mockRejectedValueOnce(error);
    scan(`#token=${TOKEN}`);
    renderWithIntl(<TableEntry />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/table/menu"));
    expect(api.openTableSession).toHaveBeenCalledTimes(2);
    expect(api.openTableSession).toHaveBeenLastCalledWith(TOKEN);
  });
});
