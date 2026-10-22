import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import type { Creator, CreatorTx, Token } from "../types";
import { fmtUsd, timeAgo } from "../utils/format";
import TokenDetail from "./TokenDetail";
import { floatForce, prefersReducedMotion } from "../utils/float";

interface Props {
  creator: Creator;
  coins: Token[];
  allTokens: Token[];
  initialFocusId: string | null;
  isDemo: boolean;
  onBack: () => void;
}

interface WebNode extends d3.SimulationNodeDatum {
  id: string;
  token?: Token;
  r: number;
  isCenter: boolean;
}

interface WebLink extends d3.SimulationLinkDatum<WebNode> {
  graduated: boolean;
}

const changeScale = d3
  .scaleLinear<string>()
  .domain([-50, 0, 100])
  .range(["#ef4444", "#52525b", "#22c55e"])
  .clamp(true);

const TX_LABEL: Record<CreatorTx["type"], { label: string; cls: string }> = {
  create: { label: "Created", cls: "text-sky-300" },
  graduate: { label: "Graduated", cls: "text-violet-300" },
  buy: { label: "Bought", cls: "text-green-400" },
  sell: { label: "Sold", cls: "text-red-400" },
};

const shortAddr = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;

export default function CreatorView({ creator, coins, allTokens, initialFocusId, isDemo, onBack }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
    const [focusId, setFocusId] = useState<string | null>(initialFocusId);
  const hasMarket = allTokens.some((t) => t.marketCap > 0);

  // Responsive container size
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

  // BUILD the web
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || size.w === 0 || size.h === 0) return;
    const { w, h } = size;
    const phone = w < 640;

    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();
    const g = svg.append("g");

    const [minCap, maxCap] = d3.extent(allTokens, (t) => (hasMarket ? t.marketCap : t.holders)) as [number, number];
        // scale the whole web to the space available
    const k = Math.max(0.9, Math.min(1.8, Math.min(w, h) / 360));
    const maxR = (phone ? 40 : 52) * k;
    const minR = (phone ? 8 : 10) * k;
    const centerR = (phone ? 26 : 32) * k;
    const gap = (phone ? 40 : 70) * k * (1 + Math.min(coins.length, 12) * 0.04);
    const rScale = d3.scaleSqrt().domain([minCap, maxCap]).range([minR, maxR]);

    const nodes: WebNode[] = [
      { id: "center", r: centerR, isCenter: true, fx: w / 2, fy: h / 2, x: w / 2, y: h / 2 },
      ...coins.map((t, i) => {
        const base = rScale(hasMarket ? t.marketCap : t.holders);
        // graduated coins grow, coins that never bonded stay small
        const r = t.status === "graduated" ? Math.min(maxR * 1.2, base * 1.3) : Math.min(base * 0.85, maxR * 0.6);
        const angle = (i / coins.length) * Math.PI * 2;
        return {
          id: t.id,
          token: t,
          r,
          isCenter: false,
          x: w / 2 + Math.cos(angle) * 120,
          y: h / 2 + Math.sin(angle) * 120,
        } as WebNode;
      }),
    ];

    const links: WebLink[] = coins.map((t) => ({
      source: "center",
      target: t.id,
      graduated: t.status === "graduated",
    }));

    const link = g
      .append("g")
      .selectAll<SVGLineElement, WebLink>("line")
      .data(links)
      .join("line")
      .attr("stroke", (d) => (d.graduated ? "#dff902" : "rgba(255,255,255,0.22)"))
      .attr("stroke-width", (d) => (d.graduated ? 2 : 1.2));

    const node = g
      .append("g")
      .selectAll<SVGGElement, WebNode>("g.node")
      .data(nodes, (d) => d.id)
      .join("g")
      .attr("class", "node")
      .style("cursor", (d) => (d.isCenter ? "default" : "pointer"));

    node
      .append("circle")
      .attr("r", (d) => d.r)
      .attr("fill", (d) => (d.isCenter ? "#1b1f23" : changeScale(d.token!.priceChange24h)))
      .attr("fill-opacity", (d) => (d.isCenter ? 1 : 0.85));

    node
      .filter((d) => d.isCenter || d.r >= 14)
      .append("text")
      .text((d) => (d.isCenter ? "DEV" : d.token!.ticker))
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-size", (d) => (d.isCenter ? 12 : Math.max(8, Math.min(13, d.r / 2.6))))
      .attr("fill", "#fff")
      .attr("pointer-events", "none")
      .style("font-weight", 700);

    node
      .filter((d) => !d.isCenter)
      .on("click", (event, d) => {
        event.stopPropagation();
        setFocusId(d.id);
      });
    svg.on("click", () => setFocusId(null));

        const floating = !prefersReducedMotion();
    const sim = d3
      .forceSimulation<WebNode>(nodes)
      .force(
        "link",
        d3
          .forceLink<WebNode, WebLink>(links)
          .id((d) => d.id)
          .distance((l) => centerR + (l.target as WebNode).r + gap)
          .strength(0.15)
      )
      .force("charge", d3.forceManyBody().strength(-60 * k))
      .force("collide", d3.forceCollide<WebNode>((d) => d.r + 5))
      .force("float", floating ? floatForce<WebNode>(0.3) : null)
      .alphaTarget(floating ? 0.1 : 0)
      .on("tick", () => {
        link
          .attr("x1", (d) => (d.source as WebNode).x ?? 0)
          .attr("y1", (d) => (d.source as WebNode).y ?? 0)
          .attr("x2", (d) => (d.target as WebNode).x ?? 0)
          .attr("y2", (d) => (d.target as WebNode).y ?? 0);
        node.attr("transform", (d) => `translate(${d.x},${d.y})`);
      });

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 5])
      .on("zoom", (e) => g.attr("transform", e.transform.toString()));
    svg.call(zoom);

    return () => {
      sim.stop();
      svg.on(".zoom", null);
      svg.on("click", null);
      svg.selectAll("*").remove();
    };
  }, [coins, allTokens, size]);

  // STYLE: highlight focused coin
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const sel = d3.select(svgEl).selectAll<SVGGElement, WebNode>("g.node");
    sel
      .select<SVGCircleElement>("circle")
      .attr("stroke", (d) => {
        if (d.isCenter) return "#dff902	";
        if (d.id === focusId) return "#ffffff";
        return d.token!.status === "graduated" ? "#dff902" : "rgba(255,255,255,0.18)";
      })
      .attr("stroke-width", (d) => (d.isCenter ? 3 : d.id === focusId ? 4 : d.token!.status === "graduated" ? 2.5 : 1));
    sel.filter((d) => d.id === focusId).raise();
  }, [focusId, coins, allTokens, size]);

  const focused = coins.find((c) => c.id === focusId) ?? null;
  const graduated = coins.filter((c) => c.status === "graduated").length;
  const combinedCap = coins.reduce((sum, c) => sum + c.marketCap, 0);
  const rate = coins.length ? Math.round((graduated / coins.length) * 100) : 0;

  const stats = hasMarket
    ? [
        { label: "Coins created", value: String(coins.length) },
        { label: "Graduated", value: String(graduated) },
        { label: "Graduation rate", value: `${rate}%` },
        { label: "Combined mcap", value: fmtUsd(combinedCap) },
      ]
    : [
        { label: "Recent coins", value: String(coins.length) },
        { label: "Total holders", value: coins.reduce((s, c) => s + c.holders, 0).toLocaleString() },
        { label: "Total transfers", value: coins.reduce((s, c) => s + c.transfers, 0).toLocaleString() },
        { label: "Latest launch", value: timeAgo(Math.max(...coins.map((c) => c.launchedAt))) },
      ];

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-[#0c0e10]">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2 sm:px-5">
        <button
          onClick={onBack}
          className="h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-200 hover:bg-white/10"
        >
          ← Back
        </button>
        <div className="min-w-0">
          <div className="text-sm font-semibold">Creator wallet</div>
          <div className="truncate text-xs text-zinc-400">
            {shortAddr(creator.address)} {isDemo && <span className="text-amber-400">(demo address)</span>}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* WEB */}
        <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden">
          <svg ref={svgRef} width="100%" height="100%" style={{ touchAction: "none", display: "block" }} />
          <div className="pointer-events-none absolute left-3 top-3 space-y-1 text-[10px] text-zinc-400 sm:text-xs">
            <div>Center = creator wallet</div>
            <div>Bigger = graduated / higher mcap</div>
            <div>Small = never bonded</div>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-violet-400" /> graduated
            </div>
          </div>
        </div>

        {/* INFO PANEL (bottom section on phones, side panel on desktop) */}
        <aside className="max-h-[48%] shrink-0 overflow-y-auto border-t border-white/10 p-4 lg:max-h-none lg:w-96 lg:border-l lg:border-t-0">
          <div className="grid grid-cols-2 gap-2">
            {stats.map((s) => (
              <div key={s.label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="text-[11px] text-zinc-400">{s.label}</div>
                <div className="mt-0.5 text-sm font-semibold">{s.value}</div>
              </div>
            ))}
          </div>

          {focused && (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <TokenDetail token={focused} onClose={() => setFocusId(null)} />
            </div>
          )}

          <h3 className="mt-5 text-sm font-semibold">Coins created</h3>
          <div className="mt-2 space-y-1.5">
            {[...coins]
             .sort((a, b) => (hasMarket ? b.marketCap - a.marketCap : b.holders - a.holders))
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => setFocusId(c.id)}
                  className={`flex min-h-11 w-full items-center justify-between rounded-lg border px-3 text-left text-sm ${
                    c.id === focusId ? "border-white/40 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <span>
                    ${c.ticker}
                    {c.status === "graduated" && <span className="ml-2 text-xs text-violet-300">graduated</span>}
                  </span>
                    <span className="text-xs text-zinc-400">
                    {hasMarket ? fmtUsd(c.marketCap) : `${c.holders} holders`}
                  </span>
                </button>
              ))}
          </div>

          <h3 className="mt-5 text-sm font-semibold">Transaction history</h3>
          {isDemo && <p className="text-[11px] text-amber-400">Demo transactions, not real onchain data</p>}
          <div className="mt-2 space-y-1.5">
            {creator.transactions.slice(0, 15).map((tx) => {
              const l = TX_LABEL[tx.type];
              return (
                <div key={tx.id} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span>
                      <span className={`font-semibold ${l.cls}`}>{l.label}</span> ${tx.tokenTicker}
                      {tx.amountUsd ? <span className="text-zinc-300"> · {fmtUsd(tx.amountUsd)}</span> : null}
                    </span>
                    <span className="text-zinc-500">{timeAgo(tx.at)}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-zinc-600">{tx.hash.slice(0, 10)}...{tx.hash.slice(-6)}</div>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
            Shows launch records and wallet activity only. It does not indicate intent or whether a creator is trustworthy.
          </p>
        </aside>
      </div>
    </div>
  );
}