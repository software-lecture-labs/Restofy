import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatList } from "./stat-list";

describe("StatList", () => {
  it("pairs every label with its number", () => {
    render(
      <StatList
        label="Masa özeti"
        stats={[
          { key: "total", label: "Toplam", value: 28 },
          { key: "free", label: "Boş", value: 14, marker: <i data-testid="marker" /> },
        ]}
      />,
    );
    expect(screen.getByRole("group", { name: "Masa özeti" })).toBeInTheDocument();
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(["Toplam", "Boş"]);
    expect(screen.getAllByRole("definition").map((number) => number.textContent)).toEqual(["28", "14"]);
    expect(screen.getByTestId("marker")).toBeInTheDocument();
  });
});
