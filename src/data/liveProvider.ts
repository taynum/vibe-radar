import type { Creator, CreatorTx, DataProvider, Token, TokenSnapshot } from "../types";

const EXPLORER = "https://explorer.testnet.chain.robinhood.com/api/v2";
const FACTORY = "0xe794217880011f9ca6961340ed5c16ec9559fea0";
const ZERO = "0x0000000000000000000000000000000000000000";
const PAGE_SIZE = 80;
const MAX_PAGES = 12;
const CONCURRENCY = 4;
const CACHE_KEY = "vibe-radar:live:v5";
const CACHE_MS = 5 * 60 * 1000;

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

async function mapPool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

function readCache(): TokenSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (Date.now() - c.savedAt > CACHE_MS) return null;
    return c.snapshot as TokenSnapshot;
  } catch {
    return null;
  }
}

function writeCache(snapshot: TokenSnapshot) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), snapshot }));
  } catch {
    /* storage unavailable, ignore */
  }
}

interface Launch {
  txHash: string;
  creator: string;
}

interface Row {
  token: Token;
  txHash: string;
}

// A CreationFeePaid event marks one vibe/vibe launch and names its creator wallet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseCreationLog(log: any, fallbackTx?: string): Launch | null {
  const call = log?.decoded?.method_call;
  if (typeof call !== "string" || !call.startsWith("CreationFeePaid")) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const creator = log.decoded.parameters?.find((p: any) => p.name === "creator")?.value;
  const txHash = log.transaction_hash ?? log.transaction?.hash ?? fallbackTx;
  if (!creator || !txHash) return null;
  return { txHash, creator: String(creator).toLowerCase() };
}

// Reads the factory's event log, newest first, and says where to continue for older ones
async function fetchLaunches(
  cursor: string | null,
  want: number
): Promise<{ launches: Launch[]; cursor: string | null }> {
  const found = new Map<string, Launch>();
  let url = cursor ? `${EXPLORER}/addresses/${FACTORY}/logs?${cursor}` : `${EXPLORER}/addresses/${FACTORY}/logs`;
  let next: string | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await getJson(url);
    for (const log of data.items ?? []) {
      const launch = parseCreationLog(log);
      if (launch && !found.has(launch.txHash)) found.set(launch.txHash, launch);
    }
    const np = data.next_page_params;
    next = np
      ? new URLSearchParams(Object.entries(np).map(([k, v]) => [k, String(v)] as [string, string])).toString()
      : null;
    if (!next || found.size >= want) break;
    url = `${EXPLORER}/addresses/${FACTORY}/logs?${next}`;
  }
  return { launches: [...found.values()], cursor: next };
}

// A launch transaction mints the new token (a transfer from the zero address)
async function resolveToken(l: Launch): Promise<Row | null> {
  const tr = await getJson(`${EXPLORER}/transactions/${l.txHash}/token-transfers`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = tr.items ?? [];
  const mint =
    items.find((t) => t?.from?.hash?.toLowerCase() === ZERO && t?.token) ?? items.find((t) => t?.token);
  const tk = mint?.token;
  if (!tk) return null;

  const address = String(tk.address_hash ?? tk.address).toLowerCase();
  // the pair is the other token that moves in the launch transaction (none means ETH)
  const other = items.find((t) => t?.token && String(t.token.address_hash ?? t.token.address).toLowerCase() !== address);
  const otherSymbol: string = String(other?.token?.symbol ?? "").toUpperCase();
  const pair = !other ? "ETH" : otherSymbol === "WETH" ? "ETH" : otherSymbol || "OTHER";
  let name: string = tk.name ?? "";
  let symbol: string = tk.symbol ?? "";
  let holders = Number(tk.holders_count);

  if (!Number.isFinite(holders) || !name) {
    const info = await getJson(`${EXPLORER}/tokens/${address}`).catch(() => null);
    if (info) {
      holders = Number(info.holders_count);
      name = name || info.name || "";
      symbol = symbol || info.symbol || "";
    }
  }
  if (!Number.isFinite(holders)) holders = 0;

  const counters = await getJson(`${EXPLORER}/tokens/${address}/counters`).catch(() => null);
  const transfers = Number(counters?.transfers_count ?? 0) || 0;

    let stamp = mint.timestamp ?? mint.block_timestamp;
  if (!stamp) {
    const tx = await getJson(`${EXPLORER}/transactions/${l.txHash}`).catch(() => null);
    stamp = tx?.timestamp;
  }
  const parsed = stamp ? new Date(stamp).getTime() : NaN;
  const launchedAt = Number.isFinite(parsed) ? parsed : Date.now();
  const isNew = Date.now() - launchedAt < 6 * 60 * 60 * 1000;

  return {
    txHash: l.txHash,
    token: {
      id: address,
      name: name || symbol || "Unnamed",
      ticker: symbol || "???",
      marketCap: 0,
      volume24h: 0,
      priceChange24h: 0,
      uniqueTraders: holders,
      launchedAt,
      graduationProgress: 0,
      status: isNew ? "new" : "active",
      creatorId: l.creator,
      pair,
      holders,
      transfers,
    },
  };
}

async function resolveAll(launches: Launch[]): Promise<Row[]> {
  const resolved = await mapPool(launches, CONCURRENCY, (l) => resolveToken(l).catch(() => null));
  const byId = new Map<string, Row>();
  resolved.forEach((r) => {
    if (r && !byId.has(r.token.id)) byId.set(r.token.id, r);
  });
  return [...byId.values()];
}

function buildCreators(rows: Row[]): Creator[] {
  const creatorMap = new Map<string, Creator>();
  rows.forEach(({ token, txHash }) => {
    const c = creatorMap.get(token.creatorId) ?? { id: token.creatorId, address: token.creatorId, transactions: [] };
    const tx: CreatorTx = {
      id: `${token.id}-create`,
      type: "create",
      tokenId: token.id,
      tokenTicker: token.ticker,
      at: token.launchedAt,
      hash: txHash,
    };
    c.transactions.push(tx);
    creatorMap.set(token.creatorId, c);
  });
  creatorMap.forEach((c) => c.transactions.sort((a, b) => b.at - a.at));
  return [...creatorMap.values()];
}

export const liveProvider: DataProvider = {
  async getTokens() {
    const cached = readCache();
    if (cached) return cached;

    const { launches, cursor } = await fetchLaunches(null, PAGE_SIZE);
    if (launches.length === 0) throw new Error("No launches found on the explorer");

    const rows = await resolveAll(launches);
    if (rows.length === 0) throw new Error("Could not read any tokens from the explorer");

    const snapshot: TokenSnapshot = {
      tokens: rows.map((r) => r.token),
      creators: buildCreators(rows),
      updatedAt: Date.now(),
      isDemo: false,
      cursor,
    };
    writeCache(snapshot);
    return snapshot;
  },
};

// Next batch of older launches, continuing from where the last one stopped
export async function loadMoreLaunches(
  cursor: string | null
): Promise<{ tokens: Token[]; creators: Creator[]; cursor: string | null }> {
  if (!cursor) return { tokens: [], creators: [], cursor: null };
  const { launches, cursor: next } = await fetchLaunches(cursor, PAGE_SIZE);
  const rows = await resolveAll(launches);
  return { tokens: rows.map((r) => r.token), creators: buildCreators(rows), cursor: next };
}

// Finds the launch behind a token by reading its creation transaction.
// Only tokens whose creation transaction holds a factory CreationFeePaid event count as vibe/vibe launches.
async function findLaunchOf(address: string): Promise<Launch | null> {
  const info = await getJson(`${EXPLORER}/addresses/${address}`);
  const txHash = info.creation_transaction_hash ?? info.creation_tx_hash;
  if (!txHash) return null;
  const logs = await getJson(`${EXPLORER}/transactions/${txHash}/logs`);
  for (const log of logs.items ?? []) {
    const emitter = typeof log.address === "string" ? log.address : log.address?.hash;
    if (emitter && String(emitter).toLowerCase() !== FACTORY) continue;
    const launch = parseCreationLog(log, txHash);
    if (launch) return launch;
  }
  return null;
}

// Searches the whole chain by name, ticker, or address and keeps only vibe/vibe launches
export async function searchLaunches(query: string): Promise<{ tokens: Token[]; creators: Creator[] }> {
  const q = query.trim();
  if (q.length < 2) return { tokens: [], creators: [] };

  const res = await getJson(`${EXPLORER}/search?q=${encodeURIComponent(q)}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hits: any[] = (res.items ?? []).filter((x: any) => x.type === "token" && (x.address_hash || x.address)).slice(0, 8);

  const rows = await mapPool(hits, 3, async (hit) => {
    try {
      const address = String(hit.address_hash ?? hit.address).toLowerCase();
      const launch = await findLaunchOf(address);
      if (!launch) return null;
      const row = await resolveToken(launch);
      return row && row.token.id === address ? row : null;
    } catch {
      return null;
    }
  });

  const good = rows.filter((r): r is Row => r !== null);
  return { tokens: good.map((r) => r.token), creators: buildCreators(good) };
}