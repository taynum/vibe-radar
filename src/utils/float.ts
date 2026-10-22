import * as d3 from "d3";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Gentle looping drift: every node sways on its own slow cycle, so bubbles
// bob around like they're floating in water but never wander off-screen.
export function floatForce<N extends d3.SimulationNodeDatum>(strength = 0.1): d3.Force<N, undefined> {
  let nodes: N[] = [];
  let tick = 0;

  const force = (() => {
    tick++;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.fx != null) continue; // pinned nodes (the DEV wallet) stay put
      const a = tick * (0.012 + (i % 7) * 0.002) + i * 1.9;
      const b = tick * (0.01 + (i % 5) * 0.0025) + i * 2.7;
      n.vx = (n.vx ?? 0) + Math.cos(a) * strength;
      n.vy = (n.vy ?? 0) + Math.sin(b) * strength;
    }
  }) as d3.Force<N, undefined>;

  force.initialize = (n: N[]) => {
    nodes = n;
  };
  return force;
}