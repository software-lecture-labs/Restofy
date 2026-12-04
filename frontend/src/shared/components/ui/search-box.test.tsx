import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchBox } from "./search-box";

describe("SearchBox", () => {
  it("has a name of its own and reports what is typed", () => {
    const onChange = vi.fn();
    render(<SearchBox label="Masa ara" placeholder="Masa no veya ad ara" value="" onChange={onChange} />);

    const box = screen.getByRole("searchbox", { name: "Masa ara" });
    expect(box).toHaveAttribute("placeholder", "Masa no veya ad ara");
    fireEvent.change(box, { target: { value: "7" } });
    expect(onChange).toHaveBeenCalledWith("7");
  });
});
