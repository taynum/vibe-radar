import type { Creator, CreatorTx, DataProvider, Token, TokenStatus } from "../types";

// Seeded RNG so the demo looks the same on every reload
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PREFIXES = ["Moon", "Pepe", "Vibe", "Rocket", "Hood", "Bull", "Degen", "Chad", "Wojak", "Sigma", "Alpha", "Turbo", "Giga", "Based", "Frog", "Ape"];
const SUFFIXES = ["Coin", "Inu", "Cat", "Dog", "Bot", "Fi", "Swap", "King", "Gang", "DAO", "Pump", "Wif"];

function deriveStatus(progress: number, launchedAt: number): TokenStatus {
  if (progress >= 1) return "graduated";
  if (progress >= 0.75) return "nearGraduation";
  if (Date.now() - launchedAt < 6 * 60 * 60 * 1000) return "new";
  return "active";
}

function hex(rand: () => number, len: number) {
  let s = "";
  for (let i = 0; i < len; i++) s += Math.floor(rand() * 16).toString(16);
  return s;
}

function generateTokens(count = 120): Token[] {
  const rand = mulberry32(42);
  const now = Date.now();
  const tokens: Token[] = [];

  for (let i = 0; i < count; i++) {
    const name = PREFIXES[Math.floor(rand() * PREFIXES.length)] + SUFFIXES[Math.floor(rand() * SUFFIXES.length)];
    const ticker = name.slice(0, 4).toUpperCase() + (i % 10);
    const marketCap = Math.round(5_000 + Math.pow(rand(), 3.2) * 900_000);
    const progress = Math.min(1, marketCap / 600_000 + rand() * 0.15);
    const launchedAt = now - Math.floor(rand() * 72 * 60 * 60 * 1000);

    tokens.push({
      id: `demo-${i}`,
      name,
      ticker,
      marketCap,
      volume24h: Math.round(marketCap * (0.1 + rand() * 1.4)),
      priceChange24h: Math.round((rand() * 160 - 55) * 10) / 10,
      uniqueTraders: Math.round(5 + rand() * 600),
      launchedAt,
      graduationProgress: Math.round(progress * 1000) / 1000,
      status: deriveStatus(progress, launchedAt),
      creatorId: "",
      holders: 3 + ((i * 37) % 480),
      transfers: 10 + ((i * 911) % 3900),
    });
  }
  return tokens;
}

// Separate RNG so tokens stay identical to before
function assignCreators(tokens: Token[]): Creator[] {
  const rand = mulberry32(7);
  const now = Date.now();
  const creatorCount = Math.max(34, Math.round(tokens.length * 0.28));

  const creators: Creator[] = Array.from({ length: creatorCount }, (_, i) => ({
    id: `creator-${i}`,
    address: "0x" + hex(rand, 40),
    transactions: [],
  }));

  // skewed: some creators launch many coins, many launch only one
  tokens.forEach((t) => {
    const idx = Math.floor(Math.pow(rand(), 1.8) * creatorCount);
    t.creatorId = creators[idx].id;
  });

  creators.forEach((c) => {
    const mine = tokens.filter((t) => t.creatorId === c.id);
    const txs: CreatorTx[] = [];
    mine.forEach((t) => {
      txs.push({ id: `${t.id}-create`, type: "create", tokenId: t.id, tokenTicker: t.ticker, at: t.launchedAt, hash: "0x" + hex(rand, 64) });
      if (t.status === "graduated") {
        txs.push({
          id: `${t.id}-grad`,
          type: "graduate",
          tokenId: t.id,
          tokenTicker: t.ticker,
          at: Math.min(now, t.launchedAt + (1 + rand() * 10) * 3600000),
          hash: "0x" + hex(rand, 64),
        });
      }
      const extra = Math.floor(rand() * 3);
      for (let k = 0; k < extra; k++) {
        txs.push({
          id: `${t.id}-x${k}`,
          type: rand() < 0.5 ? "buy" : "sell",
          tokenId: t.id,
          tokenTicker: t.ticker,
          amountUsd: Math.round(200 + rand() * 8000),
          at: t.launchedAt + rand() * (now - t.launchedAt),
          hash: "0x" + hex(rand, 64),
        });
      }
    });
    txs.sort((a, b) => b.at - a.at);
    c.transactions = txs;
  });

  return creators.filter((c) => tokens.some((t) => t.creatorId === c.id));
}

let attempts = 0;

export const mockProvider: DataProvider = {
  async getTokens() {
    const params = new URLSearchParams(window.location.search);
    await new Promise((r) => setTimeout(r, 900)); // fake latency to test loading state

    // Test link: ?fail=1 fails on the first try so you can test "Try again"
    if (params.get("fail") === "1" && attempts++ < (import.meta.env.DEV ? 2 : 1)) {
      throw new Error("Couldn't load token data. Check your connection and try again.");
    }

    // Test link: ?tokens=500 changes how many bubbles are generated
    const count = Math.min(1000, Math.max(20, Number(params.get("tokens")) || 120));
    const tokens = generateTokens(count);
    const creators = assignCreators(tokens);
    return { tokens, creators, updatedAt: Date.now(), isDemo: true };
  },
};