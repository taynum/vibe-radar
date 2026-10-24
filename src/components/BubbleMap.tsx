import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import type { Token, SizeMetric, ColorMetric } from "../types";
import { fmtUsd, timeAgo } from "../utils/format";
import { floatForce, prefersReducedMotion } from "../utils/float";

interface Props {
  tokens: Token[];
  visibleIds: Set<string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  sizeBy: SizeMetric;
  colorBy: ColorMetric;
}

interface BubbleNode extends d3.SimulationNodeDatum {
  token: Token;
  r: number;
  tx: number; // the spot this bubble drifts around
  ty: number;
}

const SIZE_LABEL: Record<SizeMetric, string> = {
  marketCap: "market cap",
  volume24h: "24h volume",
  uniqueTraders: "unique traders",
  holders: "holders",
  transfers: "transfers",
};

const sizeValue = (m: SizeMetric, t: Token) => {
  switch (m) {
    case "marketCap":
      return t.marketCap;
    case "volume24h":
      return t.volume24h;
    case "holders":
      return t.holders;
    case "transfers":
      return t.transfers;
    default:
      return t.uniqueTraders;
  }
};

const changeScale = d3
  .scaleLinear<string>()
  .domain([-50, 0, 100])
  .range(["#ef4444", "#52525b", "#22c55e"])
  .clamp(true);

const gradScale = d3.scaleLinear<string>().domain([0, 1]).range(["#3f3f46", "#14b8a6"]).clamp(true);

// few holders: dim, with a touch of red and green. many holders: bright green
const holdersScale = d3
  .scaleLinear<string>()
  .domain([0, 0.3, 1])
  .range(["#6b4540", "#3f6b52", "#25e07c"])
  .clamp(true);

// 0 (fewest holders) to 1 (most holders)
const holdersT = (t: Token, maxHolders: number) =>
  Math.min(1, Math.log10(1 + t.holders) / Math.log10(1 + Math.max(2, maxHolders)));

const getColor = (m: ColorMetric, t: Token, maxHolders: number) => {
  if (m === "priceChange24h") return changeScale(t.priceChange24h);
  if (m === "activity") return gradScale(Math.min(1, Math.log10(1 + t.transfers) / 3));
  if (m === "holders") return holdersScale(holdersT(t, maxHolders));
  return gradScale(t.graduationProgress);
};

// in holders mode, coins with few holders are see-through and coins with many are solid
const getOpacity = (m: ColorMetric, t: Token, maxHolders: number) =>
  m === "holders" ? 0.34 + 0.6 * holdersT(t, maxHolders) : 0.9;

const getGlow = (m: ColorMetric, t: Token, maxHolders: number) =>
  m === "holders" ? holdersT(t, maxHolders) : 0.6;

// stable 0..1 number from a string, so the layout is the same on every load
const hash01 = (str: string) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
};

const REL_MAX = 5; // the biggest bubble is this many times the smallest
const FILL = 0.3; // share of the round area covered by bubbles (higher = fuller)

export default function BubbleMap({ tokens, visibleIds, selectedId, onSelect, sizeBy, colorBy }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  // remembers what the spring-out animation last played for, so a resize doesn't replay it
  const introRef = useRef<{ tokens: Token[] | null; sizeBy: string }>({ tokens: null, sizeBy: "" });

  const hasMarket = tokens.some((t) => t.marketCap > 0);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [tip, setTip] = useState<{ x: number; y: number; t: Token } | null>(null);

  // Track container size (responsive)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // BUILD: layout + zoom (re-runs when tokens, container size or size metric change)
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || size.w === 0 || size.h === 0 || tokens.length === 0) return;
    const { w, h } = size;

    const floating = !prefersReducedMotion();
    const intro = floating && (introRef.current.tokens !== tokens || introRef.current.sizeBy !== sizeBy);
    const introMark = window.setTimeout(() => {
      introRef.current = { tokens, sizeBy };
    }, 60);

    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();

    // soft sphere shading shared by every bubble
    const defs = svg.append("defs");
    const hi = defs.append("radialGradient").attr("id", "vr-hi").attr("cx", "32%").attr("cy", "28%").attr("r", "65%");
    hi.append("stop").attr("offset", "0%").attr("stop-color", "#fff").attr("stop-opacity", 0.4);
    hi.append("stop").attr("offset", "45%").attr("stop-color", "#fff").attr("stop-opacity", 0.06);
    hi.append("stop").attr("offset", "100%").attr("stop-color", "#fff").attr("stop-opacity", 0);
    const shade = defs.append("radialGradient").attr("id", "vr-shade").attr("cx", "50%").attr("cy", "50%").attr("r", "55%");
    shade.append("stop").attr("offset", "60%").attr("stop-color", "#000").attr("stop-opacity", 0);
    shade.append("stop").attr("offset", "100%").attr("stop-color", "#000").attr("stop-opacity", 0.45);

    const g = svg.append("g");

    // 1) relative sizes: the smallest bubble is 1, the biggest is REL_MAX
    const [minV, maxV] = d3.extent(tokens, (t) => sizeValue(sizeBy, t)) as [number, number];
    const rel =
      sizeBy === "marketCap" || sizeBy === "volume24h"
        ? d3.scaleSqrt().domain([minV, maxV]).range([1, REL_MAX])
        : d3.scaleSymlog().constant(1).domain([minV, maxV]).range([1, REL_MAX]);

    // 2) one scale for everything, so bubbles cover about FILL of the round area
    const discR = (Math.min(w, h) / 2) * 0.94;
    const relArea = tokens.reduce((s, t) => {
      const r = rel(sizeValue(sizeBy, t));
      return s + Math.PI * r * r;
    }, 0) || 1;
    let scale = Math.sqrt((FILL * Math.PI * discR * discR) / relArea);
    scale = Math.min(scale, (Math.min(w, h) * 0.11) / REL_MAX); // no giant bubbles when there are few coins
    const minPx = w < 640 ? 5 : 7;

    // 3) spread them evenly over the area in a stable, mixed-up order
    const order = [...tokens].sort((a, b) => hash01(a.id) - hash01(b.id));
    const n = order.length;
    const nodes: BubbleNode[] = order.map((t, i) => {
      const r = Math.max(minPx, rel(sizeValue(sizeBy, t)) * scale);
      const angle = i * 2.399963; // golden angle gives an even spread
      const dist = Math.sqrt((i + 0.5) / n) * Math.max(0, discR - r);
      const tx = w / 2 + Math.cos(angle) * dist;
      const ty = h / 2 + Math.sin(angle) * dist;
      return {
        token: t,
        r,
        // for the spring-out animation every bubble starts in the middle
        x: intro ? w / 2 + (hash01(t.id + "x") - 0.5) * 10 : tx,
        y: intro ? h / 2 + (hash01(t.id + "y") - 0.5) * 10 : ty,
        tx,
        ty,
      };
    });

    const node = g
      .selectAll<SVGGElement, BubbleNode>("g.node")
      .data(nodes, (d) => d.token.id)
      .join("g")
      .attr("class", "node")
      .style("cursor", "pointer")
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    // glow, body, shadow, highlight (only the body takes pointer events)
    node.append("circle").attr("class", "halo halo-outer").attr("r", (d) => d.r * 1.35).attr("pointer-events", "none");
    node.append("circle").attr("class", "halo halo-inner").attr("r", (d) => d.r * 1.14).attr("pointer-events", "none");
    node.append("circle").attr("class", "base").attr("r", (d) => d.r);
    node.append("circle").attr("r", (d) => d.r).attr("fill", "url(#vr-shade)").attr("pointer-events", "none");
    node.append("circle").attr("r", (d) => d.r).attr("fill", "url(#vr-hi)").attr("pointer-events", "none");

    node
      .filter((d) => d.r >= 12)
      .append("text")
      .text((d) => d.token.ticker.slice(0, 8))
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-size", (d) => Math.max(8, Math.min(14, d.r / 2.6)))
      .attr("fill", "#fff")
      .attr("stroke", "rgba(0,0,0,0.45)")
      .attr("stroke-width", 2)
      .attr("pointer-events", "none")
      .style("paint-order", "stroke")
      .style("font-weight", 700);

    // wrap each bubble's parts in one group, so the whole bubble can spring in
    node.each(function () {
      const pop = document.createElementNS("http://www.w3.org/2000/svg", "g");
      pop.setAttribute("class", "pop");
      while (this.firstChild) pop.appendChild(this.firstChild);
      this.appendChild(pop);
    });

    // bubbles leave the centre first and the outer ones follow, so the burst flows outward
    const maxD = Math.max(1, d3.max(nodes, (d) => Math.hypot(d.tx - w / 2, d.ty - h / 2)) ?? 1);
    const delayOf = (d: BubbleNode) => (Math.hypot(d.tx - w / 2, d.ty - h / 2) / maxD) * 380;

    if (intro) {
      node
        .select<SVGGElement>("g.pop")
        .attr("transform", "scale(0)")
        .transition()
        .delay((d) => 20 + delayOf(d))
        .duration(900)
        .ease(d3.easeBackOut.overshoot(1.8))
        .attr("transform", "scale(1)");
    }

    node
      .on("click", (event, d) => {
        event.stopPropagation();
        onSelectRef.current(d.token.id);
      })
      .on("pointermove", (event, d) => {
        if (event.pointerType !== "mouse") return;
        const [x, y] = d3.pointer(event, wrapRef.current);
        setTip({ x, y, t: d.token });
      })
      .on("pointerleave", () => setTip(null));

    svg.on("click", () => onSelectRef.current(null));

    // each bubble drifts around its own spot, and neighbours nudge each other.
    // during the spring-out the pull is stronger and the damping lower, so they overshoot and bounce
    const fx = d3.forceX<BubbleNode>((d) => d.tx).strength(0.03);
    const fy = d3.forceY<BubbleNode>((d) => d.ty).strength(0.03);
    const sim = d3
      .forceSimulation(nodes)
      .velocityDecay(0.5)
      .force("x", fx)
      .force("y", fy)
      .force("collide", d3.forceCollide<BubbleNode>((d) => d.r + 2.5).strength(0.85).iterations(nodes.length > 250 ? 1 : 2))
      .force("float", floating ? floatForce<BubbleNode>(0.2) : null)
      .alphaTarget(floating ? 0.06 : 0)
      .on("tick", () => node.attr("transform", (d) => `translate(${d.x},${d.y})`));

    // fly every bubble from the centre out to its place; the float takes over when they land
    let flight: d3.Timer | null = null;
    if (intro) {
      nodes.forEach((d) => {
        d.fx = w / 2;
        d.fy = h / 2;
      });
      const ease = d3.easeBackOut.overshoot(1.15);
      flight = d3.timer((elapsed) => {
        let done = true;
        nodes.forEach((d) => {
          const p = Math.min(1, Math.max(0, (elapsed - delayOf(d)) / 900));
          if (p < 1) done = false;
          const e = ease(p);
          d.fx = w / 2 + (d.tx - w / 2) * e;
          d.fy = h / 2 + (d.ty - h / 2) * e;
        });
        if (done) {
          nodes.forEach((d) => {
            d.fx = null;
            d.fy = null;
          });
          flight?.stop();
        }
      });
    }

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 6])
      .on("zoom", (e) => g.attr("transform", e.transform.toString()));
    svg.call(zoom);
    zoomRef.current = zoom;

    return () => {
      window.clearTimeout(introMark);
      flight?.stop();
      sim.stop();
      svg.on(".zoom", null);
      svg.on("click", null);
      svg.selectAll("*").remove();
    };
  }, [tokens, size, sizeBy]);

  // STYLE: colour, filters, search dimming, selection ring (no re-layout)
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const maxHolders = d3.max(tokens, (t) => t.holders) || 1;
    const sel = d3.select(svgEl).selectAll<SVGGElement, BubbleNode>("g.node");

    sel
      .style("opacity", (d) => (visibleIds.has(d.token.id) ? 1 : 0.07))
      .style("pointer-events", (d) => (visibleIds.has(d.token.id) ? "auto" : "none"));

    const fillOf = (d: BubbleNode) => getColor(colorBy, d.token, maxHolders);
    const glowOf = (d: BubbleNode) => getGlow(colorBy, d.token, maxHolders);

    sel
      .select<SVGCircleElement>("circle.halo-outer")
      .attr("fill", fillOf)
      .attr("fill-opacity", (d) => 0.09 * glowOf(d));
    sel
      .select<SVGCircleElement>("circle.halo-inner")
      .attr("fill", fillOf)
      .attr("fill-opacity", (d) => 0.16 * glowOf(d));

    sel
      .select<SVGCircleElement>("circle.base")
      .attr("fill", fillOf)
      .attr("fill-opacity", (d) => getOpacity(colorBy, d.token, maxHolders))
      .attr("stroke", (d) => {
        if (d.token.id === selectedId) return "#ffffff";
        if (hasMarket && d.token.status === "nearGraduation") return "#ff9f1c";
        if (hasMarket && d.token.status === "graduated") return "#dff902";
        return d3.color(fillOf(d))?.brighter(1.1).formatRgb() ?? "rgba(255,255,255,0.3)";
      })
      .attr("stroke-opacity", (d) => (d.token.id === selectedId ? 1 : 0.75))
      .attr("stroke-width", (d) => (d.token.id === selectedId ? 3.5 : 1.4))
      .attr("stroke-dasharray", (d) =>
        hasMarket && d.token.status === "nearGraduation" && d.token.id !== selectedId ? "4 3" : null
      );

    sel.filter((d) => d.token.id === selectedId).raise();
  }, [visibleIds, selectedId, colorBy, tokens, size, sizeBy, hasMarket]);

  const resetView = () => {
    const svgEl = svgRef.current;
    const zoom = zoomRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(400).call(zoom.transform, d3.zoomIdentity);
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden">
      <svg ref={svgRef} width="100%" height="100%" style={{ touchAction: "none", display: "block" }} />

      {/* Legend */}
      <div className="pointer-events-none absolute left-3 top-3 space-y-1 text-[10px] text-zinc-400 sm:text-xs">
        <div>Size = {SIZE_LABEL[sizeBy]}</div>
        <div className="flex items-center gap-1">
          Color =
          {colorBy === "priceChange24h" ? (
            <>
              <span className="inline-block h-2 w-14 rounded-full bg-gradient-to-r from-red-500 via-zinc-600 to-green-500" />
              24h change
            </>
          ) : colorBy === "holders" ? (
            <>
              <span className="inline-block h-2 w-14 rounded-full bg-gradient-to-r from-[#6b4540] via-[#3f6b52] to-[#25e07c]" />
              holders (few to many)
            </>
          ) : (
            <>
              <span className="inline-block h-2 w-14 rounded-full bg-gradient-to-r from-zinc-700 to-teal-500" />
              {colorBy === "activity" ? "activity (transfers)" : "graduation"}
            </>
          )}
        </div>
        {hasMarket && (
          <>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-amber-400" /> near graduation
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-violet-400" /> graduated
            </div>
          </>
        )}
      </div>

      <button
        onClick={resetView}
        className="absolute right-3 top-3 h-11 rounded-lg border border-white/10 bg-white/5 px-3 text-xs text-zinc-300 hover:bg-white/10"
      >
        Reset view
      </button>

      {tip && (
        <div
          className="pointer-events-none absolute z-10 w-44 rounded-lg border border-white/10 bg-zinc-900/95 p-2 text-xs shadow-lg"
          style={{
            left: Math.max(4, Math.min(tip.x + 12, size.w - 180)),
            top: Math.max(4, Math.min(tip.y + 12, size.h - 110)),
          }}
        >
          <div className="font-semibold">
            {tip.t.name} <span className="text-zinc-400">${tip.t.ticker}</span>
          </div>
          {hasMarket ? (
            <>
              <div className="mt-1 text-zinc-300">Mcap: {fmtUsd(tip.t.marketCap)}</div>
              <div className={tip.t.priceChange24h >= 0 ? "text-green-400" : "text-red-400"}>
                24h: {tip.t.priceChange24h > 0 ? "+" : ""}
                {tip.t.priceChange24h}%
              </div>
              <div className="text-zinc-300">Graduation: {(tip.t.graduationProgress * 100).toFixed(0)}%</div>
            </>
          ) : (
            <>
              <div className="mt-1 text-zinc-300">Holders: {tip.t.holders.toLocaleString()}</div>
              <div className="text-zinc-300">Transfers: {tip.t.transfers.toLocaleString()}</div>
              <div className="text-zinc-300">Launched: {timeAgo(tip.t.launchedAt)}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}