import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import tr from "@/shared/lib/i18n/messages/tr.json";
import { ProblemNotice } from "./problem-notice";

describe("ProblemNotice", () => {
  it.each(["offline", "forbidden", "notFound", "conflict", "unavailable", "unexpected"] as const)(
    "explains %s and lets the person try again",
    (kind) => {
      const onRetry = vi.fn();
      renderWithIntl(<ProblemNotice problem={{ kind }} onRetry={onRetry} />);
      expect(screen.getByRole("alert")).toHaveTextContent(tr.problems[kind]);
      fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
      expect(onRetry).toHaveBeenCalledTimes(1);
    },
  );

  it("says how long to wait after too many requests", () => {
    const { unmount } = renderWithIntl(<ProblemNotice problem={{ kind: "rateLimited", retryAfter: 12 }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("12 saniye");
    unmount();
    renderWithIntl(<ProblemNotice problem={{ kind: "rateLimited" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Biraz bekleyip");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sends a signed-out person to the login instead of repeating the request", () => {
    renderWithIntl(<ProblemNotice problem={{ kind: "signedOut" }} onRetry={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
