import { useEffect, useRef } from "react";
import type { SizeMetric, ColorMetric } from "../types";
import Logo from "./Logo";

interface Props {
  query: string;
  onQuery: (q: string) => void;
  sizeBy: SizeMetric;
  onSizeBy: (m: SizeMetric) => void;
  colorBy: ColorMetric;
  onColorBy: (m: ColorMetric) => void;
  marketData: boolean;
}

const MARKET_SIZE: { value: SizeMetric; label: string }[] = [
  { value: "marketCap", label: "Size: Market cap" },
  { value: "volume24h", label: "Size: 24h volume" },
  { value: "uniqueTraders", label: "Size: Unique traders" },
];
const CHAIN_SIZE: { value: SizeMetric; label: string }[] = [
  { value: "holders", label: "Size: Holders" },
  { value: "transfers", label: "Size: Transfers" },
];
const MARKET_COLOR: { value: ColorMetric; label: string }[] = [
  { value: "priceChange24h", label: "Color: 24h change" },
  { value: "graduationProgress", label: "Color: Graduation" },
];
const CHAIN_COLOR: { value: ColorMetric; label: string }[] = [
  { value: "holders", label: "Color: Holders" },
  { value: "activity", label: "Color: Activity" },
];
const selectCls =
  "h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-transparent px-3 font-mono text-[11px] uppercase tracking-wide text-zinc-200 outline-none focus:border-violet-400/60 sm:flex-none [&>option]:bg-zinc-900 [&>option]:normal-case";

export default function TopBar({ query, onQuery, sizeBy, onSizeBy, colorBy, onColorBy, marketData }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const sizeOptions = marketData ? MARKET_SIZE : CHAIN_SIZE;
  const colorOptions = marketData ? MARKET_COLOR : CHAIN_COLOR;

  // Ctrl+K (or Cmd+K) jumps to search, like vibe/vibe
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-3 py-2 sm:px-5">
      <div className="flex shrink-0 items-center gap-2 font-display text-base font-bold tracking-tight sm:text-lg">
        <Logo size={40} />
        <span>
          vibe<span className="text-violet-400">/</span>radar
        </span>
      </div>

      <span
        aria-current="page"
        className="hidden h-11 items-center border-b-2 border-white px-1 font-mono text-[11px] uppercase tracking-widest text-white md:flex"
      >
        Bubble map
      </span>

      <div className="relative min-w-0 flex-1 sm:max-w-md">
        <svg
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search tokens or tickers..."
          className="h-11 w-full rounded-xl border border-white/10 bg-transparent pl-9 pr-14 text-sm outline-none placeholder:text-zinc-500 focus:border-violet-400/60"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 md:block">
          Ctrl K
        </kbd>
      </div>

      <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
        <select value={sizeBy} onChange={(e) => onSizeBy(e.target.value as SizeMetric)} className={selectCls}>
          {sizeOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select value={colorBy} onChange={(e) => onColorBy(e.target.value as ColorMetric)} className={selectCls}>
          {colorOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <span className="hidden select-none items-center rounded-xl border border-violet-400 px-3 py-2 font-mono text-[11px] uppercase tracking-wide text-violet-400 xl:inline-flex">
        Community prototype
      </span>
    </header>
  );
}