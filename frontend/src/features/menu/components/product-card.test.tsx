import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { card } from "../testing/fixtures";
import { renderMenu } from "../testing/render-menu";
import { ProductCard } from "./product-card";

function renderCard(overrides = {}, locale: "tr" | "en" = "tr") {
  return renderMenu(
    <ul>
      <ProductCard product={card(overrides)} href="/menu/r/products/p1" />
    </ul>,
    locale,
  );
}

describe("ProductCard", () => {
  it("shows name, summary, price and links to the detail", () => {
    renderCard();
    expect(screen.getByRole("heading", { name: "Izgara Köfte" })).toBeInTheDocument();
    expect(screen.getByText("Közde pişmiş, yanında pilav")).toBeInTheDocument();
    expect(screen.getByText(/250,00/)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/menu/r/products/p1");
  });

  it("shows no stock badge for an orderable product", () => {
    renderCard();
    expect(screen.queryByText("Tükendi")).not.toBeInTheDocument();
  });

  it("marks a sold-out product in words", () => {
    renderCard({ availability: "OUT_OF_STOCK", canOrder: false });
    expect(screen.getByText("Tükendi")).toBeInTheDocument();
  });

  it("marks a product that cannot be ordered even if the stock says available", () => {
    renderCard({ canOrder: false });
    expect(screen.getByText("Şu an sipariş verilemiyor")).toBeInTheDocument();
  });

  it("omits the summary when there is none and hides the decorative tile from screen readers", () => {
    const { container } = renderCard({ summary: null, imageUrl: null });
    expect(screen.queryByText("Közde pişmiş, yanında pilav")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    const tile = container.querySelector("a > div[aria-hidden]");
    expect(tile).toHaveAttribute("aria-hidden", "true");
  });

  it("names the link from its own content: name, summary, price and stock state", () => {
    renderCard({ availability: "OUT_OF_STOCK", canOrder: false });
    const link = screen.getByRole("link");
    expect(link).not.toHaveAttribute("aria-label");
    expect(link).toHaveAccessibleName(/Izgara Köfte/);
    expect(link).toHaveAccessibleName(/250,00/);
    expect(link).toHaveAccessibleName(/Tükendi/);
  });

  it("reports the opening of a product", () => {
    const onOpen = vi.fn();
    renderMenu(
      <ul>
        <ProductCard product={card()} href="/menu/r/products/p1" onOpen={onOpen} />
      </ul>,
    );
    const link = screen.getByRole("link");
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("never loads a non-https photo", () => {
    const { container } = renderCard({ imageUrl: "http://cdn.example.test/a.jpg" });
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("renders in English", () => {
    renderCard({ availability: "OUT_OF_STOCK", canOrder: false }, "en");
    expect(screen.getByText("Sold out")).toBeInTheDocument();
  });
});
