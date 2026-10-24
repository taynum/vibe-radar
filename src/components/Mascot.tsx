import { useEffect, useRef, useState } from "react";
import Logo from "./Logo";
import { MASCOT } from "../data/vibers";
import { timeAgo } from "../utils/format";
import type { Token } from "../types";
import type { Filters, AgeFilter } from "./FilterBar";

interface Props {
  tokens: Token[];
  isDemo: boolean;
  hideOnSmall: boolean;
  onFilters: (f: Partial<Filters>) => void;
  onQuery: (q: string) => void;
  onFocusToken: (id: string) => void;
  onReset: () => void;
  onPlay: () => void;
    searchChain: (q: string) => Promise<Token[]>;
  onPulse: () => void;
}

interface Reply {
  text: string;
  results?: Token[];
  chips?: string[];
}

interface Msg extends Reply {
  id: number;
  from: "bot" | "me";
}

const HOUR = 3600000;
const HOLDER_STEPS = [5, 10, 50, 100, 500];
const TRANSFER_STEPS = [10, 50, 100, 500, 1000];
const RESET_F: Partial<Filters> = { minHolders: 0, minTransfers: 0, age: "any", pair: "all" };
const CHIPS = ["New coins", "Most active", "Hot themes", "Pairs", "Chain stats", "What is vibe/vibe?", "How does this work?"];
const NOT_ADVICE = "Testnet coins have no real value, and nothing here is financial advice.";

const OVERVIEW =
    "I'm Chef Monocle, your guide to vibe/radar and the vibe/vibe corner of Robinhood Chain. Every bubble is a recent coin from the vibe/vibe testnet: bigger and greener means more holders. Tap a bubble for details, filter by pair, open the Chain pulse for network stats, or ask me about vibe/vibe, pairs, holders and the chain.";

const TOPICS: { keys: string[]; text: string }[] = [
  {
    keys: ["vibe/vibe", "vibevibe", "vibe vibe", "launchpad"],
    text: "vibe/vibe is a token launchpad on the Robinhood Chain testnet. Anyone can launch a coin: it starts on a bonding curve and graduates into a regular trading pool once enough has been bought. Each coin picks a pair, the asset it trades against, such as ETH, VIBEVIBE, or a tokenized stock like NVDA. This radar is a community-built map of its recent launches. It isn't official, and the testnet may change before mainnet.",
  },
  {
    keys: ["robinhood chain", "robinhood", "rh chain", "rh ecosystem"],
    text: "Robinhood Chain is an EVM-compatible layer 2 network built for onchain apps and tokenized assets. The testnet here (chain ID 46630) is a practice network, so its coins have no real value. Try “Chain stats” to see how busy it is right now. Mainnet details may differ.",
  },
  {
    keys: ["tax", "taxes", "fee", "fees"],
    text: "In the launch data I've seen, coins on vibe/vibe can carry a small trading tax (roughly 1 to 3 percent), split between a project treasury, holders and burning depending on the coin, and every launch pays a creation fee. Check a coin's own settings on vibe/vibe before trading it.",
  },
  {
    keys: ["launch a", "create a", "how to launch", "how do i launch", "how do i create", "make a coin", "make a token"],
    text: "To launch a coin, use vibe/vibe's own Create page. This radar only reads launches, it can't create or trade anything. A launch pays a creation fee and picks a pair. Try it on the testnet first.",
  },
  {
    keys: ["bonding", "curve"],
    text: "A bonding curve is the price rule a new coin starts on: the more people buy, the higher the price climbs along the curve. When enough has been bought, the coin graduates to a normal trading pool.",
  },
  {
    keys: ["graduat"],
    text: "Graduation is when a coin finishes its bonding curve and moves to a regular trading pool. This radar can't read graduation progress from public chain data yet, so it doesn't show it.",
  },
  {
    keys: ["holder map", "holdermap"],
    text: "The holder map shows who owns a coin: the coin sits in the middle, each wallet is a bubble sized by its share of the supply, and contracts (like a bonding curve) are dashed and counted separately from wallets. It shows how supply is spread, not anyone's intent.",
  },
  {
    keys: ["holder"],
    text: "Holders are the wallets that own a coin. More holders means the supply is spread across more wallets, but it says nothing about price or what happens next.",
  },
  {
    keys: ["transfer", "activity"],
    text: "Transfers count every time the coin moved between wallets (buys, sells and plain transfers). It's a rough measure of activity, not of price.",
  },
  {
    keys: ["creator"],
    text: "The creator wallet is the wallet that launched the coin, read from the launch event on the chain. Open it from a coin's panel to see the coins that wallet launched recently.",
  },
  {
    keys: ["testnet"],
    text: "This is the Robinhood Chain testnet, a practice network. The coins have no real value, so it's a safe place to explore.",
  },
];

const THEMES: Record<string, string[]> = {
  cat: ["cat", "kit", "kitty", "meow", "nyan", "mew"],
  dog: ["dog", "doge", "inu", "shib", "pup", "floki", "wif"],
  frog: ["frog", "pepe", "kek", "toad"],
  ai: ["ai", "gpt", "grok", "agent", "claude", "neural"],
  food: ["pizza", "burger", "taco", "sushi", "chef", "cook", "kimchi", "egg", "bread"],
  space: ["moon", "mars", "rocket", "space", "star", "alien"],
};

const STOP = new Set([
  "the", "a", "an", "me", "show", "find", "search", "coins", "coin", "tokens", "token", "for", "about", "with",
  "any", "some", "please", "give", "list", "of", "to", "is", "are", "i", "want", "looking", "look", "need", "get",
  "that", "have", "has", "on", "in", "and", "or", "which", "like", "based", "related",
  "narrative", "narratives", "best", "great", "nice", "top", "suggest", "recommend", "ape", "buy",
]);

const snapDown = (steps: number[], v: number) => steps.reduce((acc, s) => (s <= v ? s : acc), 0);

// which name themes are busiest right now, from the coins on the map
function themeStats(list: Token[]) {
  return Object.entries(THEMES)
    .map(([theme, syns]) => {
      const hits = list.filter((t) => [theme, ...syns].some((s) => matchTerm(t, s)));
      return {
        theme,
        hits,
        transfers: hits.reduce((sum, t) => sum + t.transfers, 0),
      };
    })
    .filter((x) => x.hits.length > 0)
    .sort((a, b) => b.transfers - a.transfers);
}
const top = (arr: Token[], key: (t: Token) => number, n = 5) => [...arr].sort((a, b) => key(b) - key(a)).slice(0, n);
const matchTerm = (t: Token, s: string) => {
  const hay = `${t.name} ${t.ticker}`.toLowerCase();
  return s.length <= 2 ? hay.split(/[^a-z0-9]+/).some((w) => w.startsWith(s)) : hay.includes(s);
};

function Face({ size }: { size: number }) {
  const [broken, setBroken] = useState(false);
  if (!MASCOT || broken) return <Logo size={size} />;
  return (
    <img
      src={`/vibers/${MASCOT}`}
      alt="Chef Monocle"
      onError={() => setBroken(true)}
      className="rounded-xl border-[3px] border-black bg-black object-cover shadow-[0_4px_0_#000]"
      style={{ width: size, height: size }}
    />
  );
}

export default function Mascot(props: Props) {
  const { tokens, isDemo, hideOnSmall, onFilters, onQuery, onFocusToken, onReset, onPlay, searchChain, onPulse } = props;

  const [open, setOpen] = useState(false);
  const [bubble, setBubble] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    { id: 1, from: "bot", text: OVERVIEW, chips: CHIPS },
  ]);
  const idRef = useRef(2);
  const endRef = useRef<HTMLDivElement>(null);

  // a short "tap me" nudge
  useEffect(() => {
    const t1 = window.setTimeout(() => setBubble(true), 3000);
    const t2 = window.setTimeout(() => setBubble(false), 10000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, open]);

  async function reply(raw: string): Promise<Reply> {
    const q = raw.toLowerCase().trim();
    const has = (re: RegExp) => re.test(q);
    const list = tokens;

    // narrative / "what should I ape" questions: be honest, then show what's busy by theme
    if (
      has(/\b(narratives?|themes?|sectors?|categories|recommend|suggest|ape|aping|what to (buy|ape))\b/) ||
      has(/\b(good|best|top|great|strong|nice|solid) (coin|coins|token|tokens|narrative|narratives|one|ones|project|projects)\b/)
    ) {
      const stats = themeStats(list);
      const base =
        "I can't pick a winner or tell you what to ape, because I can't see prices or what a coin is about, only its name, ticker, holders and activity. ";
      if (stats.length === 0) {
        return { text: base + `The coin names don't show clear themes right now. ${NOT_ADVICE}`, chips: CHIPS };
      }
      const lines = stats
        .slice(0, 4)
        .map((s) => `${s.theme.toUpperCase()}: ${s.hits.length} coins, ${s.transfers.toLocaleString()} transfers`)
        .join(" | ");
      return {
        text:
          base +
          `What I can show is which name themes are busiest right now: ${lines}. Tap a theme to see its coins, then check them yourself on vibe/vibe. ${NOT_ADVICE}`,
        chips: [...stats.slice(0, 4).map((s) => `${s.theme} coins`), "Most active", "New coins"],
      };
    }

    // I explain and filter, I don't tip
    if (has(/\b(buy|invest|gem|gems|100x|1000x|moon|pump|profit|should i|worth it|safe coin|best coin|good coin|next big)\b/)) {
      return {
        text: `I can't tell you what to buy, and nobody can predict a winner. What I can do is filter by facts: holders, activity and age. ${NOT_ADVICE} Try one of these, then check any coin yourself on vibe/vibe.`,
        chips: CHIPS,
      };
    }

    const asks = has(/\b(what|what's|whats|explain|how|why|meaning|mean)\b/);
    if (asks) {
      const topic = TOPICS.find((t) => t.keys.some((k) => q.includes(k)));
      if (topic) return { text: topic.text, chips: CHIPS };
      if (has(/\b(this|radar|work|works|you|bot|chef|it)\b/)) return { text: OVERVIEW, chips: CHIPS };
    }

    if (has(/^(hi|hello|hey|yo|sup|gm)\b/) || has(/\bhelp\b/)) return { text: OVERVIEW, chips: CHIPS };

    if (has(/\bopen\b.*\bpulse\b|\bpulse page\b/)) {
      onPulse();
      setOpen(false);
      return { text: "Opening the Chain pulse page." };
    }

    // the wider chain: live numbers from the explorer
    if (
      has(/\b(chain stats?|chain pulse|network stats?|ecosystem|gas|block time|tx today)\b/) ||
      has(/\btransactions? today\b/) ||
      (has(/\b(chain|network)\b/) && has(/\b(busy|active|activity|status|doing|health|numbers|today|stats?)\b/))
    ) {
      try {
        const res = await fetch("https://explorer.testnet.chain.robinhood.com/api/v2/stats");
        if (!res.ok) throw new Error("explorer error");
        const s = await res.json();
        const fmt = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
        return {
          text: `Robinhood Chain testnet right now: ${fmt.format(Number(s.transactions_today) || 0)} transactions today, ${fmt.format(Number(s.total_transactions) || 0)} in total, ${fmt.format(Number(s.total_addresses) || 0)} addresses, and about ${Math.round(Number(s.average_block_time) || 0)} ms per block. Testnet tokens have no price or volume data, so I can't say anything about market value. ${NOT_ADVICE}`,
          chips: ["Open chain pulse", "Pairs", "New coins"],
        };
      } catch {
        return { text: "I couldn't reach the explorer just now. Try again in a moment.", chips: CHIPS };
      }
    }

    // pairs: what a coin was launched against
    if (list.length > 0) {
      const counts = new Map<string, number>();
      list.forEach((t) => counts.set(t.pair ?? "ETH", (counts.get(t.pair ?? "ETH") ?? 0) + 1));
      const qWords = q.split(/[^a-z0-9]+/);
      const pairHit = [...counts.keys()].find((p) => qWords.includes(p.toLowerCase()));
      if (has(/\bpairs?\b/) || (pairHit && has(/\b(coins?|tokens?|launched|launches|against|vs|paired)\b/))) {
        if (pairHit) {
          const hits = list.filter((t) => (t.pair ?? "ETH") === pairHit);
          onFilters({ ...RESET_F, pair: pairHit });
          onQuery("");
          return {
            text: `${hits.length} coin${hits.length > 1 ? "s" : ""} on the map ${hits.length > 1 ? "were" : "was"} launched against ${pairHit}, and the map now shows only ${hits.length > 1 ? "them" : "it"}. (A pair is the asset a coin is priced against.)`,
            results: top(hits, (t) => t.holders),
            chips: CHIPS,
          };
        }
        const summary = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `${p} ${c}`).join(", ");
        return {
          text: `A pair is the asset a coin trades against: ETH by default, vibe/vibe's own VIBEVIBE token, a tokenized stock like NVDA, and more. On the map right now: ${summary}. Ask for one, like “NVDA coins”, and I'll filter the map to it.`,
          chips: [...[...counts.keys()].slice(0, 4).map((p) => `${p} coins`), "Chain stats"],
        };
      }
    }

    if (has(/\b(game|play|jump|jumpers|arcade)\b/)) {
      onPlay();
      setOpen(false);
      return { text: "Opening Vibe Jumpers! Steer ◀ ▶ and stay above the Rug Tide." };
    }

    if (has(/\b(reset|clear|show all|everything|all coins)\b/)) {
      onReset();
      return { text: "Done, the map is showing everything again.", chips: CHIPS };
    }

    if (list.length === 0) return { text: "The coins are still loading. Give me a moment, then ask again." };

    if (has(/\bnew(est)?\b|latest|fresh|just launched|recent/)) {
      let age: AgeFilter = "1h";
      let pool = list.filter((t) => Date.now() - t.launchedAt <= HOUR);
      if (pool.length < 3) {
        age = "6h";
        pool = list.filter((t) => Date.now() - t.launchedAt <= 6 * HOUR);
      }
      if (pool.length < 3) {
        age = "24h";
        pool = list.filter((t) => Date.now() - t.launchedAt <= 24 * HOUR);
      }
      onFilters({ ...RESET_F, age });
      onQuery("");
      return {
        text: `Here are the newest launches (${age === "1h" ? "last hour" : age === "6h" ? "last 6 hours" : "last 24 hours"}). The map now highlights them. ${NOT_ADVICE}`,
        results: top(pool, (t) => t.launchedAt),
        chips: CHIPS,
      };
    }

    if (has(/\bold(er|est)?\b|past|earlier|history/)) {
      const pool = list.filter((t) => Date.now() - t.launchedAt > 24 * HOUR);
      if (pool.length === 0) {
        return {
          text: "No coins older than a day are on the map yet. Press “Load older launches” on the map, or tell me a coin name and I'll search the chain.",
          chips: CHIPS,
        };
      }
      onFilters({ ...RESET_F, age: "older" });
      onQuery("");
      return { text: "These launched more than a day ago. The map highlights them now.", results: top(pool, (t) => t.holders), chips: CHIPS };
    }

    if (has(/\b(active|activity|trending|hot|busy|popular|transfers?)\b/)) {
      const best = top(list, (t) => t.transfers, 10);
      onFilters({ ...RESET_F, minTransfers: snapDown(TRANSFER_STEPS, best[best.length - 1].transfers) });
      onQuery("");
      return {
        text: `These coins have the most transfers right now, so they're the busiest. Busy doesn't mean good, so look at each one. ${NOT_ADVICE}`,
        results: best.slice(0, 5),
        chips: CHIPS,
      };
    }

    if (has(/\b(holders?|holding|biggest|largest|community|spread)\b/)) {
      const best = top(list, (t) => t.holders, 10);
      onFilters({ ...RESET_F, minHolders: snapDown(HOLDER_STEPS, best[best.length - 1].holders) });
      onQuery("");
      return {
        text: `These have the most holders, so their supply is spread across the most wallets. Open the holder map on a coin to check who holds what. ${NOT_ADVICE}`,
        results: best.slice(0, 5),
        chips: CHIPS,
      };
    }

    // themes (cat, dog, ai...) and plain name searches
    const words = q.replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
    for (const [theme, syns] of Object.entries(THEMES)) {
      if (words.includes(theme) || words.some((w) => syns.includes(w))) {
        let bestTerm = "";
        let bestHits: Token[] = [];
        for (const s of [theme, ...syns]) {
          const hits = list.filter((t) => matchTerm(t, s));
          if (hits.length > bestHits.length) {
            bestHits = hits;
            bestTerm = s;
          }
        }
        if (bestHits.length > 0) {
          onFilters(RESET_F);
          onQuery(bestTerm);
          return {
            text: `Coins with “${bestTerm}” in the name (I can only search names and tickers, not what a coin is about). ${NOT_ADVICE}`,
            results: top(bestHits, (t) => t.holders),
            chips: CHIPS,
          };
        }
      }
    }

    const word = words[0];
    if (!word) return { text: "I didn't catch that. Try one of these:", chips: CHIPS };

    const hits = list.filter((t) => matchTerm(t, word));
    if (hits.length > 0) {
      onFilters(RESET_F);
      onQuery(word);
      return { text: `Coins matching “${word}”.`, results: top(hits, (t) => t.holders), chips: CHIPS };
    }

    if (!isDemo && words.length <= 2 && word.length >= 3) {
      const found = await searchChain(word);
      if (found.length > 0) {
        onFilters(RESET_F);
        onQuery(word);
        return { text: `Found it on the chain and added it to the map.`, results: found.slice(0, 5), chips: CHIPS };
      }
    }
    return { text: `I couldn't find a vibe/vibe coin matching “${word}”. Try another name, or one of these:`, chips: CHIPS };
  }

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setMessages((m) => [...m, { id: idRef.current++, from: "me", text }]);
    setInput("");
    setBusy(true);
    try {
      const r = await reply(text);
      setMessages((m) => [...m, { id: idRef.current++, from: "bot", ...r }]);
    } catch {
      setMessages((m) => [
        ...m,
        { id: idRef.current++, from: "bot", text: "Something went wrong on my side. Try again in a moment.", chips: CHIPS },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const showOnMap = (id: string) => {
    onFocusToken(id);
    if (window.innerWidth < 640) setOpen(false);
  };

  return (
    <>
      {/* THE WANDERING MASCOT */}
      <div className={`pointer-events-none fixed inset-x-0 bottom-2 z-40 h-24 ${hideOnSmall ? "hidden lg:block" : ""}`}>
        <div className="mascot-walker absolute bottom-0" style={open ? { animationPlayState: "paused" } : undefined}>
          {bubble && !open && (
            <div className="pointer-events-none absolute -top-10 left-0 w-max max-w-[220px] rounded-xl border-[3px] border-black bg-white px-3 py-1 text-xs font-bold text-black shadow-[0_3px_0_#000]">
              Need a guide? Tap me!
            </div>
          )}
          <button
            onClick={() => {
              setOpen((o) => !o);
              setBubble(false);
            }}
            aria-label="Open Chef Monocle, the guide"
            className="pointer-events-auto block"
            style={{ touchAction: "manipulation" }}
          >
            <div className="mascot-bob">
              <div className="mascot-face">
                <Face size={60} />
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* THE CHAT */}
      {open && (
        <div className="fixed inset-x-0 bottom-0 z-[60] flex h-[78dvh] flex-col rounded-t-3xl border-[3px] border-black bg-[#12161a] pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_40px_rgba(0,0,0,0.6)] sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[34rem] sm:w-96 sm:rounded-3xl">
          <div className="flex items-center gap-3 border-b-[3px] border-black px-3 py-2">
            <Face size={40} />
            <div className="min-w-0 flex-1">
              <div className="font-display text-base font-bold leading-tight">Chef Monocle</div>
              <div className="font-mono text-[10px] uppercase tracking-wide text-zinc-500">Your vibe/radar guide</div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="btn3d btn3d-dark h-10 w-10 text-lg"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {messages.map((m) => (
              <div key={m.id} className={m.from === "me" ? "flex justify-end" : "flex justify-start"}>
                <div className="max-w-[88%]">
                  <div
                    className={`rounded-2xl border-2 border-black px-3 py-2 text-sm leading-snug ${
                      m.from === "me" ? "bg-[#dff902] font-semibold text-black" : "bg-[#1f252b] text-zinc-100"
                    }`}
                  >
                    {m.text}
                  </div>

                  {m.results && m.results.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {m.results.map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border-2 border-black bg-[#171c21] px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold">
                              ${t.ticker} <span className="font-normal text-zinc-400">{t.name}</span>
                            </div>
                            <div className="font-mono text-[10px] text-zinc-400">
                              {t.holders.toLocaleString()} holders · {t.transfers.toLocaleString()} transfers · {timeAgo(t.launchedAt)}
                            </div>
                          </div>
                          <button
                            onClick={() => showOnMap(t.id)}
                            className="btn3d btn3d-lime h-10 shrink-0 px-3 text-[11px]"
                          >
                            Show
                          </button>
                        </div>
                      ))}
                      <a
                        href="https://testnet.vibevibe.fun"
                        target="_blank"
                        rel="noreferrer"
                        className="block px-1 pt-1 font-mono text-[11px] uppercase tracking-wide text-[#dff902] hover:underline"
                      >
                        Check coins on vibe/vibe ↗
                      </a>
                    </div>
                  )}

                  {m.chips && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.chips.map((c) => (
                        <button
                          key={c}
                          onClick={() => send(c)}
                          disabled={busy}
                          className="min-h-9 rounded-full border-2 border-black bg-[#2b3038] px-3 text-xs font-bold text-white hover:bg-[#363c46] disabled:opacity-50"
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="rounded-2xl border-2 border-black bg-[#1f252b] px-3 py-2 text-sm text-zinc-400">Thinking...</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t-[3px] border-black p-3">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") send(input);
                }}
                placeholder="Ask me, e.g. new coins, cat coins..."
                className="h-12 min-w-0 flex-1 rounded-xl border-2 border-black bg-[#0c0e10] px-3 text-sm outline-none placeholder:text-zinc-500 focus:border-[#dff902]"
              />
              <button onClick={() => send(input)} disabled={busy || !input.trim()} className="btn3d btn3d-lime h-12 px-4 text-sm">
                Send
              </button>
            </div>
            <p className="mt-2 text-center text-[10px] leading-tight text-zinc-500">
              I filter by facts and never give buy or sell tips. {NOT_ADVICE}
            </p>
          </div>
        </div>
      )}
    </>
  );
}