import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "./segmented-control";

const options = [
  { value: "all", label: "Tümü" },
  { value: "list", label: "Liste", icon: ["M4 6h16"] },
] as const;

describe("SegmentedControl", () => {
  it("tells which choice is on and offers the others", () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Filtre" options={options} value="all" onChange={onChange} />);

    expect(screen.getByRole("group", { name: "Filtre" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tümü", pressed: true })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Liste", pressed: false }));
    expect(onChange).toHaveBeenCalledWith("list");
  });
});
