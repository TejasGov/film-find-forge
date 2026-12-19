import { describe, expect, it } from "vitest";
import { DESCRIPTIVE_LABELS, STANDARD_LABELS, sameTierLabels, validTierLabels, filterItems, orderFor, tierItems, type Placements, type TierItem } from "./tiers";

const item = (id: string, type: "film" | "series", group = "MCU"): TierItem => ({ id, title: id, year: 2020, type, group, poster: "" });
const items = [item("a", "film"), item("b", "series"), item("c", "film", "X-Men")];
const apply = (p: Placements, id: string, o: number): Placements => ({ ...p, [id]: { t: "S", o } });

describe("tier list rules", () => {
  it("switching label styles preserves tier assignments and order", () => {
    const p: Placements = { a: { t: "S", o: 0 }, b: { t: "S", o: 1 } };
    expect(DESCRIPTIVE_LABELS[p.a.t]).toBe("Masterpiece");
    expect(STANDARD_LABELS[p.a.t]).toBe("S");
    expect(tierItems(items, p, "S").map((i) => i.id)).toEqual(["a", "b"]);
    expect(sameTierLabels(STANDARD_LABELS, DESCRIPTIVE_LABELS)).toBe(false);
  });
  it("accepts custom names for all six tiers and rejects blank or oversized names", () => {
    expect(validTierLabels({ ...DESCRIPTIVE_LABELS, S: "My favourite" })).toBe(true);
    expect(validTierLabels({ ...STANDARD_LABELS, S: "  " })).toBe(false);
    expect(validTierLabels({ ...STANDARD_LABELS, F: "x".repeat(33) })).toBe(false);
  });
  it("a title dropped on a tier goes to the end", () => {
    const p: Placements = { a: { t: "S", o: 0 }, b: { t: "S", o: 1 } };
    expect(tierItems(items, apply(p, "c", orderFor(p, "S")), "S").map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("a title dropped on another title lands just before it", () => {
    const p: Placements = { a: { t: "S", o: 0 }, b: { t: "S", o: 1 } };
    expect(tierItems(items, apply(p, "c", orderFor(p, "S", "b")), "S").map((i) => i.id)).toEqual(["a", "c", "b"]);
    expect(tierItems(items, apply(p, "c", orderFor(p, "S", "a")), "S").map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("reordering inside a tier moves only that title", () => {
    const p: Placements = { a: { t: "S", o: 0 }, b: { t: "S", o: 1 }, c: { t: "S", o: 2 } };
    expect(tierItems(items, apply(p, "c", orderFor(p, "S", "a", "c")), "S").map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("filters by films, series and sub-group", () => {
    expect(filterItems(items, "series", null).map((i) => i.id)).toEqual(["b"]);
    expect(filterItems(items, "film", null).map((i) => i.id)).toEqual(["a", "c"]);
    expect(filterItems(items, "film", "X-Men").map((i) => i.id)).toEqual(["c"]);
  });
});
