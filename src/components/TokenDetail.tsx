import type { Token, TokenStatus } from "../types";
import GraduationBar from "./GraduationBar";
import { fmtUsd, timeAgo } from "../utils/format";

const STATUS: Record<TokenStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-sky-500/15 text-sky-300" },
  active: { label: "Active", cls: "bg-white/10 text-zinc-300" },
  nearGraduation: { label: "Near graduation", cls: "bg-amber-500/15 text-amber-300" },
  graduated: { label: "Graduated", cls: "bg-violet-500/15 text-violet-300" },
};

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a);

interface Props {
  token: Token;
  onClose: () => void;
  creatorCoinCount?: number;
  onViewCreator?: () => void;
  onViewHolders?: () => void;
}

export default function TokenDetail({ token, onClose, creatorCoinCount, onViewCreator, onViewHolders }: Props) {
  const hasMarket = token.marketCap > 0;
  const up = token.priceChange24h >= 0;
  const s = STATUS[token.status];

  const stats = hasMarket
    ? [
        { label: "Market cap", value: fmtUsd(token.marketCap) },
        { label: "24h volume", value: fmtUsd(token.volume24h) },
        { label: "Unique traders", value: token.uniqueTraders.toLocaleString() },
        { label: "Launched", value: timeAgo(token.launchedAt) },
      ]
    : [
        { label: "Holders", value: token.holders.toLocaleString() },
        { label: "Transfers", value: token.transfers.toLocaleString() },
        { label: "Launched", value: timeAgo(token.launchedAt) },
        { label: "Creator", value: short(token.creatorId) },
      ];

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{token.name}</h2>
          <p className="text-sm text-zinc-400">${token.ticker}</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
        >
          ✕
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}>{s.label}</span>
        {token.pair && (
          <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] uppercase text-zinc-300">
            vs {token.pair}
          </span>
        )}
        {hasMarket && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              up ? "bg-green-500/15 text-green-400" : "bg-red-500/15 text-red-400"
            }`}
          >
            {up ? "+" : ""}
            {token.priceChange24h}% 24h
          </span>
        )}
      </div>

      {hasMarket && (
        <div className="mt-4">
          <GraduationBar progress={token.graduationProgress} large />
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {stats.map((st) => (
          <div key={st.label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-zinc-400">{st.label}</div>
            <div className="mt-0.5 break-all text-sm font-semibold">{st.value}</div>
          </div>
        ))}
      </div>

      {!hasMarket && (
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
          Market cap and graduation progress aren't available from public chain data yet.
        </p>
      )}

        {onViewHolders && (
        <button
          onClick={onViewHolders}
          className="mt-4 h-11 w-full rounded-xl border border-white/25 bg-white/[0.04] text-sm font-semibold text-zinc-100 hover:bg-white/10"
        >
          View holder map
        </button>
      )}

      {onViewCreator && (
        <button
          onClick={onViewCreator}
          className="mt-4 h-11 w-full rounded-xl border border-violet-400 bg-transparent text-sm font-semibold text-violet-400 hover:bg-violet-400/10"
        >
          View creator wallet{creatorCoinCount ? ` · ${creatorCoinCount} coin${creatorCoinCount > 1 ? "s" : ""}` : ""}
        </button>
      )}

      {hasMarket ? (
        <button
          disabled
          className="mt-2 h-11 w-full cursor-not-allowed rounded-lg border border-white/10 bg-white/5 text-sm text-zinc-500"
        >
          Token page link (available with live data)
        </button>
      ) : (
        <a
          href={`https://explorer.testnet.chain.robinhood.com/token/${token.id}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 grid h-11 w-full place-items-center rounded-lg border border-white/10 bg-white/5 text-sm text-zinc-200 hover:bg-white/10"
        >
          View on explorer ↗
        </a>
      )}
    </div>
  );
}