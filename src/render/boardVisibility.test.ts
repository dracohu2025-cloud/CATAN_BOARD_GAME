import { describe, expect, it } from "vitest";
import { edgeRenderPlan, nodeRenderPlan } from "./boardVisibility";

describe("board guide visibility", () => {
  it("hides empty vertex guides", () => {
    expect(nodeRenderPlan()).toEqual({ drawVisual: false, keepHitTarget: true });
  });

  it("hides empty edge guides but keeps built roads visible", () => {
    expect(edgeRenderPlan(false)).toEqual({ drawVisual: false, keepHitTarget: true });
    expect(edgeRenderPlan(true)).toEqual({ drawVisual: true, keepHitTarget: true });
  });
});
