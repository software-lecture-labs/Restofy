import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "src/features/kitchen");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * The kitchen screen takes every colour from the theme (theme.css), so light and dark stay equal and the palette is
 * decided in one place.
 */
describe("kitchen design tokens", () => {
  const files = sources(root);

  it("has its sources", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((file) => [file.slice(root.length + 1), file]))("%s uses no colour value of its own", (_, file) => {
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(text).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch)\(/);
    expect(text).not.toMatch(/\b(?:bg|text|border|outline|accent)-\[/);
  });

  it("uses the semantic colours of the theme", () => {
    const all = files.map((file) => readFileSync(file, "utf8")).join("\n");
    for (const token of ["bg-surface", "border-line", "text-fg-muted", "bg-brand", "text-brand-text", "text-danger"]) {
      expect(all).toContain(token);
    }
  });
});
