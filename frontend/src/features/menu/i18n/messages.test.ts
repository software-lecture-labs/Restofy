import { describe, expect, it } from "vitest";
import { en } from "./en";
import { tr } from "./tr";

function paths(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  return Object.entries(value as object).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k));
}

function textAt(root: unknown, path: string): string {
  return path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], root) as string;
}

describe("menu translations", () => {
  it("define the same keys in Turkish and English", () => {
    expect(paths(en).sort()).toEqual(paths(tr).sort());
  });

  it("have no empty text and use the same placeholders in both languages", () => {
    for (const path of paths(tr)) {
      expect(textAt(tr, path).trim()).not.toBe("");
      expect(textAt(en, path).trim()).not.toBe("");
      const names = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
      expect(names(textAt(en, path))).toEqual(names(textAt(tr, path)));
    }
  });
});
