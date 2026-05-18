export interface RenderPlan {
  drawVisual: boolean;
  keepHitTarget: boolean;
}

export function nodeRenderPlan(): RenderPlan {
  return { drawVisual: false, keepHitTarget: true };
}

export function edgeRenderPlan(hasRoad: boolean): RenderPlan {
  return { drawVisual: hasRoad, keepHitTarget: true };
}
