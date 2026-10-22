import type { Token } from "../types";
import { fmtUsd } from "../utils/format";

interface Props {
  tokens: Token[];
  marketData: boolean;
  onPick: (id: string) => void;
}

export default function TickerStrip({ tokens, marketData, onPick }: Props) {
  const top = [...tokens]
    .sort((a, b) => (marketData ? b.marketCap - a.marketCap : b.transfers - a.transfers))
    .slice(0, 20);
  if (top.length === 0) return null;

  // list is doubled so the scrolling loop has no visible seam
  const items = [...top, ...top];

  return (
    <div className="ticker group relative overflow-hidden border-b border-white/10 bg-black/30" aria-label="Most active coins">
      <div className="ticker-track flex w-max items-center pl-4 group-hover:[animation-play-state:paused]">
        {items.map((t, i) => (
          <button
            key={`${t.id}-${i}`}
            onClick={() => onPick(t.id)}
            className="flex min-h-10 shrink-0 items-center gap-2 pr-6 font-mono text-[11px] uppercase tracking-wide text-zinc-300 hover:text-white"
          >
            <span className="text-zinc-500">#{(i % top.length) + 1}</span>
            <span className="font-semibold text-white">{t.ticker.slice(0, 8)}</span>
            <span className="text-violet-400">{marketData ? fmtUsd(t.marketCap) : `${t.transfers} tx`}</span>
          </button>
        ))}
      </div>
    </div>
  );
}