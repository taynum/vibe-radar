import { useCallback, useEffect, useState } from "react";

const EXPLORER = "https://explorer.testnet.chain.robinhood.com/api/v2";

interface TopToken {
  symbol: string;
  name: string;
  holders: number;
  address: string;
}

interface Pulse {
  txToday: number;
  txTotal: number;
  addresses: number;
  blockMs: number;
  gas: number;
  top: TopToken[];
  hidden: number;
  at: number;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
// names that look like ads or phishing (links, "claim", "airdrop"...)
const SPAM = /www\.|https?:|t\.me|\.(com|xyz|io|net|org|app|fun|club)\b|airdrop|claim|visit|reward/i;

async function getJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Explorer returned ${res.status}`);
  return res.json();
}

async function load(): Promise<Pulse> {
  const [stats, tokens] = await Promise.all([getJson(`${EXPLORER}/stats`), getJson(`${EXPLORER}/tokens?type=ERC-20`)]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = tokens.items ?? [];
  const clean = items.filter((t) => !SPAM.test(`${t.symbol ?? ""} ${t.name ?? ""}`));
  return {
    txToday: Number(stats.transactions_today) || 0,
    txTotal: Number(stats.total_transactions) || 0,
    addresses: Number(stats.total_addresses) || 0,
    blockMs: Number(stats.average_block_time) || 0,
    gas: Number(stats.gas_prices?.average) || 0,
    top: clean.slice(0, 10).map((t) => ({
      symbol: String(t.symbol ?? "?"),
      name: String(t.name ?? ""),
      holders: Number(t.holders_count) || 0,
      address: String(t.address_hash ?? t.address ?? ""),
    })),
    hidden: items.length - clean.length,
    at: Date.now(),
  };
}

interface Props {
  onClose: () => void;
}

export default function PulseOverlay({ onClose }: Props) {
  const [data, setData] = useState<Pulse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(() => {
    setData(null);
    setError(null);
    load()
      .then(setData)
      .catch((e) => setError(e?.message ?? "Could not load the chain stats"));
  }, []);

  useEffect(() => {
    run();
  }, [run]);

  const cards = data
    ? [
        { label: "Transactions today", value: compact.format(data.txToday) },
        { label: "Total transactions", value: compact.format(data.txTotal) },
        { label: "Addresses", value: compact.format(data.addresses) },
        { label: "Avg block time", value: data.blockMs >= 1000 ? `${(data.blockMs / 1000).toFixed(2)} s` : `${Math.round(data.blockMs)} ms` },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0c0e10] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2 sm:px-5">
        <button
          onClick={onClose}
          className="h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-200 hover:bg-white/10"
        >
          ← Back
        </button>
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold">Chain pulse</div>
          <div className="truncate text-xs text-zinc-400">Robinhood Chain testnet, the whole network</div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl p-4">
          {!data && !error && <p className="py-16 text-center text-sm text-zinc-400">Reading the chain...</p>}

          {error && (
            <div className="mx-auto mt-10 max-w-xs rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-center">
              <p className="text-sm text-zinc-300">{error}</p>
              <button
                onClick={run}
                className="mt-3 h-11 w-full rounded-lg bg-violet-400 text-sm font-semibold text-black hover:bg-violet-300"
              >
                Try again
              </button>
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {cards.map((c) => (
                  <div key={c.label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="text-[11px] text-zinc-400">{c.label}</div>
                    <div className="mt-0.5 font-display text-2xl font-bold text-violet-400">{c.value}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">
                Gas price about {data.gas || "?"} gwei · updated {new Date(data.at).toLocaleTimeString()}
              </p>

              <h3 className="mt-6 text-sm font-semibold">Most-held tokens on the testnet</h3>
              <div className="mt-2 space-y-1.5">
                {data.top.map((t, i) => (
                  <a
                    key={t.address + i}
                    href={`https://explorer.testnet.chain.robinhood.com/token/${t.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 text-sm hover:bg-white/10"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="w-5 shrink-0 text-xs text-zinc-500">{i + 1}</span>
                      <span className="truncate">
                        <span className="font-semibold">{t.symbol}</span>{" "}
                        <span className="text-xs text-zinc-400">{t.name}</span>
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-zinc-300">{compact.format(t.holders)} holders</span>
                  </a>
                ))}
              </div>
              {data.hidden > 0 && (
                <p className="mt-2 text-[11px] text-zinc-500">
                  {data.hidden} spam-looking token{data.hidden > 1 ? "s were" : " was"} hidden.
                </p>
              )}

              <p className="mt-6 rounded-xl border border-white/10 p-3 text-[11px] leading-relaxed text-zinc-500">
                The testnet has no price, volume or liquidity data, so this page shows activity and holders only.
                Holder counts on testnet tokens can come from free airdrops, so they say little about real demand.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}