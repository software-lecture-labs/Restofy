import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@test/render-with-intl";
import { Pagination } from "./pagination";

const show = (page: number) => {
  const onChange = vi.fn();
  renderWithIntl(<Pagination page={page} pages={3} summary="28 masadan 13–24" onChange={onChange} />);
  return onChange;
};

describe("Pagination", () => {
  it("shows where the person is", () => {
    show(1);
    expect(screen.getByRole("navigation", { name: "Sayfalar" })).toHaveTextContent("28 masadan 13–24");
    expect(screen.getByRole("button", { name: "Sayfa 2" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Sayfa 1" })).not.toHaveAttribute("aria-current");
  });

  it("goes to the neighbours and to any page", () => {
    const onChange = show(1);
    for (const name of ["Önceki", "Sonraki", "Sayfa 3"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(onChange.mock.calls).toEqual([[0], [2], [2]]);
  });

  it("stops at both ends without losing the focus", () => {
    const onChange = show(2);
    const next = screen.getByRole("button", { name: "Sonraki" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    next.focus();
    fireEvent.click(next);
    expect(onChange).not.toHaveBeenCalled();
    expect(next).toHaveFocus();
    expect(screen.getByRole("button", { name: "Önceki" })).toHaveAttribute("aria-disabled", "false");
  });
});
