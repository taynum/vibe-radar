import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import type { Token } from "../types";
import { floatForce, prefersReducedMotion } from "../utils/float";

const EXPLORER = "https://explorer.testnet.chain.robinhood.com/api/v2";
const MAX_PAGES = 3;

interface Holder {
  address: string;
  isContract: boolean;
  pct: number; // share of total supply, in percent
  isCreator: boolean;
}

interface HolderData {
  holders: Holder[];
  totalHolders: number;
}

interface WebNode extends d3.SimulationNodeDatum {
  id: string;
  holder?: Holder;
  r: number;
  isCenter: boolean;
}

interface WebLink extends d3.SimulationLinkDatum<WebNode> {
  isCreator: boolean;
}

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a);
const fmtPct = (p: number) => (p >= 10 ? `${p.toFixed(1)}%` : p >= 0.01 ? `${p.toFixed(2)}%` : "<0.01%");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJson(url: string): Promise<any> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url);
    if (res.status === 429) {
      await sleep(700 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Explorer returned ${res.status}`);
    return res.json();
  }
  throw new Error("The explorer is rate limiting requests. Try again in a minute.");
}

const cache = new Map<string, HolderData>();

async function loadHolders(token: Token): Promise<HolderData> {
  const hit = cache.get(token.id);
  if (hit) return hit;

  const info = await getJson(`${EXPLORER}/tokens/${token.id}`);
  let supply = BigInt(0);
  try {
    supply = BigInt(info.total_supply);
  } catch {
    /* fall back to the sum of holders below */
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw: any[] = [];
  let url = `${EXPLORER}/tokens/${token.id}/holders`;
  for (let p = 0; p < MAX_PAGES; p++) {
    const d = await getJson(url);
    raw.push(...(d.items ?? []));
    if (!d.next_page_params) break;
    const qs = new URLSearchParams(Object.entries(d.next_page_params).map(([k, v]) => [k, String(v)] as [string, string]));
    url = `${EXPLORER}/tokens/${token.id}/holders?${qs}`;
  }

  const parsed = raw.map((h) => {
    let v = BigInt(0);
    try {
      v = BigInt(h.value);
    } catch {
      /* ignore bad balance */
    }
    return { h, v };
  });
  if (supply === BigInt(0)) supply = parsed.reduce((s, x) => s + x.v, BigInt(0));
  if (supply === BigInt(0)) supply = BigInt(1);

  const creator = token.creatorId.toLowerCase();
  const holders: Holder[] = parsed
    .filter((x) => x.v > BigInt(0))
    .sort((a, b) => (b.v > a.v ? 1 : b.v < a.v ? -1 : 0))
    .map(({ h, v }) => {
      const address = String(h.address?.hash ?? h.address ?? "").toLowerCase();
      return {
        address,
        isContract: Boolean(h.address?.is_contract),
        pct: Number((v * BigInt(100000)) / supply) / 1000,
        isCreator: address === creator,
      };
    });

  const data = { holders, totalHolders: Number(info.holders_count) || holders.length };
  cache.set(token.id, data);
  return data;
}

interface Props {
  token: Token;
  onBack: () => void;
}

export default function HolderView({ token, onBack }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [data, setData] = useState<HolderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);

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

  // Load holders
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    loadHolders(token)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e?.message ?? "Could not load holders"));
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  // BUILD the web
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !data || size.w === 0 || size.h === 0) return;
    const { w, h } = size;
    const phone = w < 640;

    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();
    // soft sphere shading shared by every bubble
    const defs = svg.append("defs");
    const hi = defs.append("radialGradient").attr("id", "hv-hi").attr("cx", "32%").attr("cy", "28%").attr("r", "65%");
    hi.append("stop").attr("offset", "0%").attr("stop-color", "#fff").attr("stop-opacity", 0.5);
    hi.append("stop").attr("offset", "45%").attr("stop-color", "#fff").attr("stop-opacity", 0.07);
    hi.append("stop").attr("offset", "100%").attr("stop-color", "#fff").attr("stop-opacity", 0);
    const shade = defs.append("radialGradient").attr("id", "hv-shade").attr("cx", "50%").attr("cy", "50%").attr("r", "55%");
    shade.append("stop").attr("offset", "60%").attr("stop-color", "#000").attr("stop-opacity", 0);
    shade.append("stop").attr("offset", "100%").attr("stop-color", "#000").attr("stop-opacity", 0.5);

    const g = svg.append("g");

    const k = Math.max(0.9, Math.min(1.8, Math.min(w, h) / 360));
    const density = Math.min(1, Math.sqrt(40 / Math.max(1, data.holders.length)));
    const maxR = (phone ? 38 : 52) * k * Math.max(0.55, density);
    const minR = Math.max(4, (phone ? 6 : 8) * k * density);
    const centerR = (phone ? 26 : 32) * k;
    const gap = (phone ? 26 : 44) * k;
    const maxPct = d3.max(data.holders, (x) => x.pct) || 1;
    const rScale = d3.scaleSqrt().domain([0, maxPct]).range([minR, maxR]);

    const nodes: WebNode[] = [
      { id: "center", r: centerR, isCenter: true, fx: w / 2, fy: h / 2, x: w / 2, y: h / 2 },
      ...data.holders.map((hd, i) => {
        const angle = (i / data.holders.length) * Math.PI * 2;
        return {
          id: hd.address,
          holder: hd,
          r: rScale(hd.pct),
          isCenter: false,
          x: w / 2 + Math.cos(angle) * 120 * k,
          y: h / 2 + Math.sin(angle) * 120 * k,
        } as WebNode;
      }),
    ];

    const links: WebLink[] = data.holders.map((hd) => ({
      source: "center",
      target: hd.address,
      isCreator: hd.isCreator,
    }));

    const link = g
      .append("g")
      .selectAll<SVGLineElement, WebLink>("line")
      .data(links)
      .join("line")
      .attr("stroke", (d) => (d.isCreator ? "#dff902" : "rgba(255,255,255,0.16)"))
      .attr("stroke-width", (d) => (d.isCreator ? 2 : 1));

    const node = g
      .append("g")
      .selectAll<SVGGElement, WebNode>("g.node")
      .data(nodes, (d) => d.id)
      .join("g")
      .attr("class", "node")
      .style("cursor", (d) => (d.isCenter ? "default" : "pointer"));

        const fillOf = (d: WebNode) => {
      if (d.isCenter) return "#1b1f23";
      if (d.holder!.isContract) return "#27272a";
      if (d.holder!.isCreator) return "#dff902";
      return "#14b8a6";
    };
    const haloOf = (d: WebNode) => (d.isCenter ? "#dff902" : fillOf(d));

    // glow, body, shadow, highlight (only the body takes clicks)
    node
      .append("circle")
      .attr("r", (d) => d.r * 1.35)
      .attr("fill", haloOf)
      .attr("fill-opacity", (d) => (d.isCenter ? 0.06 : 0.08))
      .attr("pointer-events", "none");
    node
      .append("circle")
      .attr("r", (d) => d.r * 1.14)
      .attr("fill", haloOf)
      .attr("fill-opacity", (d) => (d.isCenter ? 0.1 : 0.15))
      .attr("pointer-events", "none");
    node
      .append("circle")
      .attr("class", "base")
      .attr("r", (d) => d.r)
      .attr("fill", fillOf)
      .attr("fill-opacity", (d) => (d.isCenter ? 1 : 0.92));
    node.append("circle").attr("r", (d) => d.r).attr("fill", "url(#hv-shade)").attr("pointer-events", "none");
    node.append("circle").attr("r", (d) => d.r).attr("fill", "url(#hv-hi)").attr("pointer-events", "none");

    node
      .filter((d) => d.isCenter || d.r >= 18)
      .append("text")
      .text((d) => (d.isCenter ? token.ticker.slice(0, 6) : fmtPct(d.holder!.pct)))
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-size", (d) => (d.isCenter ? 11 : Math.max(8, Math.min(12, d.r / 2.6))))
      .attr("fill", (d) => (!d.isCenter && d.holder!.isCreator ? "#0c0f08" : "#fff"))
      .attr("pointer-events", "none")
      .style("font-weight", 700);

    node
      .filter((d) => !d.isCenter)
      .on("click", (event, d) => {
        event.stopPropagation();
        setFocus(d.id);
      });
    svg.on("click", () => setFocus(null));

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
      .force("charge", d3.forceManyBody().strength(-30 * k))
      .force("collide", d3.forceCollide<WebNode>((d) => d.r + 3))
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
  }, [data, size, token]);

  // STYLE: outlines and focus ring
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const sel = d3.select(svgEl).selectAll<SVGGElement, WebNode>("g.node");
    sel
      .select<SVGCircleElement>("circle.base")
      .attr("stroke", (d) => {
        if (d.isCenter) return "#dff902";
        if (d.id === focus) return "#ffffff";
        if (d.holder!.isCreator) return "#dff902";
        if (d.holder!.isContract) return "#a1a1aa";
        return "rgba(255,255,255,0.18)";
      })
      .attr("stroke-width", (d) => (d.isCenter ? 3 : d.id === focus ? 4 : d.holder!.isContract ? 2 : 1))
      .attr("stroke-dasharray", (d) => (!d.isCenter && d.holder!.isContract && d.id !== focus ? "4 3" : null));
    sel.filter((d) => d.id === focus).raise();
  }, [focus, data, size]);

  // Summary numbers
  const holders = data?.holders ?? [];
  const wallets = holders.filter((x) => !x.isContract);
  const contracts = holders.filter((x) => x.isContract);
  const sum = (arr: Holder[]) => arr.reduce((s, x) => s + x.pct, 0);
  const creatorHolder = holders.find((x) => x.isCreator);
  const focused = holders.find((x) => x.address === focus) ?? null;

  const stats = data
    ? [
        { label: "Holders", value: data.totalHolders.toLocaleString() },
        { label: "Top 3 wallets", value: fmtPct(sum(wallets.slice(0, 3))) },
        { label: "Top 10 wallets", value: fmtPct(sum(wallets.slice(0, 10))) },
        { label: "Contracts", value: fmtPct(sum(contracts)) },
        ...(creatorHolder ? [{ label: "Creator holds", value: fmtPct(creatorHolder.pct) }] : []),
      ]
    : [];

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-[#0c0e10]">
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2 sm:px-5">
        <button
          onClick={onBack}
          className="h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-200 hover:bg-white/10"
        >
          ← Back
        </button>
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold">Holder map</div>
          <div className="truncate text-xs text-zinc-400">
            ${token.ticker} · {token.name}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* WEB */}
        <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden">
          <svg ref={svgRef} width="100%" height="100%" style={{ touchAction: "none", display: "block" }} />

          {!data && !error && (
            <div className="absolute inset-0 grid place-items-center text-sm text-zinc-400">Reading holders...</div>
          )}
          {error && (
            <div className="absolute inset-0 grid place-items-center px-6">
              <div className="w-full max-w-xs rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-center">
                <p className="text-sm text-zinc-300">{error}</p>
                <button
                  onClick={() => setAttempt((a) => a + 1)}
                  className="mt-3 h-11 w-full rounded-lg bg-violet-400 text-sm font-semibold text-black hover:bg-violet-300"
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          <div className="pointer-events-none absolute left-3 top-3 space-y-1 text-[10px] text-zinc-400 sm:text-xs">
            <div>Center = token</div>
            <div>Bubble size = share of supply</div>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-zinc-400" /> contract
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-full bg-violet-400" /> creator wallet
            </div>
          </div>
        </div>

        {/* INFO PANEL (bottom section on phones, side panel on desktop) */}
        <aside className="max-h-[48%] shrink-0 overflow-y-auto border-t border-white/10 p-4 lg:max-h-none lg:w-96 lg:border-l lg:border-t-0">
          {data && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {stats.map((s, i) => (
                  <div
                    key={s.label}
                    className={`rounded-xl border border-white/10 bg-white/[0.03] p-3 ${
                      stats.length % 2 === 1 && i === stats.length - 1 ? "col-span-2" : ""
                    }`}
                  >
                    <div className="text-[11px] text-zinc-400">{s.label}</div>
                    <div className="mt-0.5 text-sm font-semibold">{s.value}</div>
                  </div>
                ))}
              </div>

              {focused && (
                <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs">{short(focused.address)}</span>
                    <span className="font-semibold">{fmtPct(focused.pct)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    {focused.isCreator && <span className="rounded-full bg-violet-400/15 px-2 py-0.5 text-violet-400">Creator</span>}
                    {focused.isContract && <span className="rounded-full bg-white/10 px-2 py-0.5 text-zinc-300">Contract</span>}
                  </div>
                  <a
                    href={`https://explorer.testnet.chain.robinhood.com/address/${focused.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 grid h-11 place-items-center rounded-lg border border-white/10 bg-white/5 text-sm text-zinc-200 hover:bg-white/10"
                  >
                    View on explorer ↗
                  </a>
                </div>
              )}

              <h3 className="mt-5 text-sm font-semibold">Holders</h3>
              <div className="mt-2 space-y-1.5">
                {holders.slice(0, 50).map((hd, i) => (
                  <button
                    key={hd.address}
                    onClick={() => setFocus(hd.address)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm ${
                      hd.address === focus ? "border-white/40 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-5 shrink-0 text-xs text-zinc-500">{i + 1}</span>
                      <span className="truncate font-mono text-xs">{short(hd.address)}</span>
                      {hd.isCreator && <span className="shrink-0 text-[10px] text-violet-400">creator</span>}
                      {hd.isContract && <span className="shrink-0 text-[10px] text-zinc-400">contract</span>}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-300">{fmtPct(hd.pct)}</span>
                  </button>
                ))}
              </div>

              <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
                Holdings are a snapshot from the Robinhood Chain testnet explorer. Contracts (often a bonding curve or
                liquidity pool) are shown separately from wallets. This shows how supply is distributed, not anyone's
                intent.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}