import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import type { Token, SizeMetric, ColorMetric } from "../types";
import { fmtUsd } from "../utils/format";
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

const getColor = (m: ColorMetric, t: Token) => {
  if (m === "priceChange24h") return changeScale(t.priceChange24h);
  if (m === "activity") return gradScale(Math.min(1, Math.log10(1 + t.transfers) / 3));
  return gradScale(t.graduationProgress);
};

export default function BubbleMap({ tokens, visibleIds, selectedId, onSelect, sizeBy, colorBy }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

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

    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();
    const g = svg.append("g");

    // shrink bubbles as the token count grows so everything still fits
    const density = Math.min(1, Math.sqrt(120 / tokens.length));
    const maxR = Math.max(22, Math.min(52, Math.min(w, h) * 0.075)) * density;
    const minR = Math.max(4, (w < 640 ? 8 : 10) * density);
    const [minV, maxV] = d3.extent(tokens, (t) => sizeValue(sizeBy, t)) as [number, number];
    const rScale = d3.scaleSqrt().domain([minV, maxV]).range([minR, maxR]);

    // scale bubbles so that together they fill a good share of the screen
    const m = Math.min(w, h);
    const areaNow = tokens.reduce((s, t) => s + Math.PI * Math.pow(rScale(sizeValue(sizeBy, t)), 2), 0) || 1;
    const fit = Math.max(0.8, Math.min(2.4, Math.sqrt((0.34 * m * Math.min(w, m * 1.3)) / areaNow)));

    const nodes: BubbleNode[] = tokens.map((t, i) => ({
      token: t,
      r: rScale(sizeValue(sizeBy, t)) * fit,
      x: w / 2 + Math.cos(i * 2.4) * 8 * Math.sqrt(i),
      y: h / 2 + Math.sin(i * 2.4) * 8 * Math.sqrt(i),
    }));

    const node = g
      .selectAll<SVGGElement, BubbleNode>("g.node")
      .data(nodes, (d) => d.token.id)
      .join("g")
      .attr("class", "node")
      .style("cursor", "pointer");

    node.append("circle").attr("r", (d) => d.r).attr("fill-opacity", 0.85);

    node
      .filter((d) => d.r >= 16)
      .append("text")
      .text((d) => d.token.ticker.slice(0, 8))
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-size", (d) => Math.max(8, Math.min(14, d.r / 2.6)))
      .attr("fill", "#fff")
      .attr("pointer-events", "none")
      .style("font-weight", 600);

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

    const floating = !prefersReducedMotion();
    const sim = d3
      .forceSimulation(nodes)
      .velocityDecay(0.55)
      .force("x", d3.forceX(w / 2).strength(0.035))
      .force("y", d3.forceY(h / 2).strength(0.035))
      .force("collide", d3.forceCollide<BubbleNode>((d) => d.r + 3).strength(0.7).iterations(nodes.length > 250 ? 1 : 3))
      .force("float", floating ? floatForce<BubbleNode>(0.05) : null)
      .alphaTarget(floating ? 0.06 : 0)
      .on("tick", () => node.attr("transform", (d) => `translate(${d.x},${d.y})`));

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 6])
      .on("zoom", (e) => g.attr("transform", e.transform.toString()));
    svg.call(zoom);
    zoomRef.current = zoom;

    return () => {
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
    const sel = d3.select(svgEl).selectAll<SVGGElement, BubbleNode>("g.node");

    sel
      .style("opacity", (d) => (visibleIds.has(d.token.id) ? 1 : 0.07))
      .style("pointer-events", (d) => (visibleIds.has(d.token.id) ? "auto" : "none"));

    sel
      .select<SVGCircleElement>("circle")
      .attr("fill", (d) => getColor(colorBy, d.token))
      .attr("stroke", (d) => {
        if (d.token.id === selectedId) return "#ffffff";
        switch (d.token.status) {
          case "nearGraduation": return "#ff9f1c";
          case "graduated": return "#dff902";
          case "new": return "#38bdf8";
          default: return "rgba(255,255,255,0.18)";
        }
      })
      .attr("stroke-width", (d) => {
        if (d.token.id === selectedId) return 4;
        return d.token.status === "active" ? 1 : 2.5;
      })
      .attr("stroke-dasharray", (d) =>
        d.token.status === "nearGraduation" && d.token.id !== selectedId ? "4 3" : null
      );

    sel.filter((d) => d.token.id === selectedId).raise();
  }, [visibleIds, selectedId, colorBy, tokens, size, sizeBy]);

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
          ) : (
            <>
              <span className="inline-block h-2 w-14 rounded-full bg-gradient-to-r from-zinc-700 to-teal-500" />
              {colorBy === "activity" ? "activity (transfers)" : "graduation"}
            </>
          )}
        </div>
        {hasMarket ? (
          <>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-amber-400" /> near graduation
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-violet-400" /> graduated
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-sky-400" /> launched in the last 6h
          </div>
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
            top: Math.max(4, Math.min(tip.y + 12, size.h - 100)),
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
            </>
          )}
        </div>
      )}
    </div>
  );
}