import { describe, expect, it } from "vitest";
import { inkSpan } from "./ink";

// ink per column, as px of height; a column counts from 2 on
describe("inkSpan", () => {
  it("is the first and the last column with ink", () => {
    expect(inkSpan([0, 0, 5, 9, 0, 3, 0], 2)).toEqual([2, 5]);
    expect(inkSpan([4], 2)).toEqual([0, 0]);
  });

  it("does not count dust at either end, however far out it lies", () => {
    // a one pixel dash far to the right of the letters, and a speck to the left
    expect(inkSpan([0.4, 0, 0, 6, 8, 7, 0, 0, 0, 1, 1, 1, 0], 2)).toEqual([3, 5]);
  });

  it("keeps a thin place between two inked ones", () => {
    expect(inkSpan([3, 0.5, 0, 0.5, 3], 2)).toEqual([0, 4]);
  });

  it("is nothing when no column has enough ink", () => {
    expect(inkSpan([0, 1, 1.9, 0], 2)).toBeNull();
    expect(inkSpan([], 2)).toBeNull();
  });
});
