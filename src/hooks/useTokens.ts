import { useCallback, useEffect, useState } from "react";
import { provider } from "../data";
import { loadMoreLaunches, searchLaunches } from "../data/liveProvider";
import type { Creator, Token, TokenSnapshot } from "../types";

const MAX_TOKENS = 500;

function merge(
  snapshot: TokenSnapshot,
  tokens: Token[],
  creators: Creator[],
  cursor: string | null | undefined
): TokenSnapshot {
  const ids = new Set(snapshot.tokens.map((t) => t.id));
  const fresh = tokens.filter((t) => !ids.has(t.id));

  const byId = new Map<string, Creator>(snapshot.creators.map((c) => [c.id, { ...c, transactions: [...c.transactions] }]));
  creators.forEach((c) => {
    const have = byId.get(c.id);
    if (!have) {
      byId.set(c.id, c);
      return;
    }
    const seen = new Set(have.transactions.map((t) => t.id));
    c.transactions.forEach((t) => {
      if (!seen.has(t.id)) have.transactions.push(t);
    });
    have.transactions.sort((a, b) => b.at - a.at);
  });

  return {
    ...snapshot,
    tokens: [...snapshot.tokens, ...fresh],
    creators: [...byId.values()],
    cursor: cursor === undefined ? snapshot.cursor : cursor,
  };
}

export function useTokens() {
  const [snapshot, setSnapshot] = useState<TokenSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNote(null);
    provider
      .getTokens()
      .then((s) => !cancelled && setSnapshot(s))
      .catch((e) => !cancelled && setError(e?.message ?? "Failed to load tokens"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);

  const canLoadMore = Boolean(
    snapshot && !snapshot.isDemo && snapshot.cursor != null && snapshot.tokens.length < MAX_TOKENS
  );

  const loadMore = useCallback(async () => {
    if (!snapshot || snapshot.isDemo || busy || snapshot.cursor == null) return;
    setBusy(true);
    setNote(null);
    try {
      const more = await loadMoreLaunches(snapshot.cursor);
      setSnapshot((prev) => (prev ? merge(prev, more.tokens, more.creators, more.cursor) : prev));
      setNote(`Loaded ${more.tokens.length} older launches`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not load older launches");
    } finally {
      setBusy(false);
    }
  }, [snapshot, busy]);

  const searchChain = useCallback(
    async (query: string): Promise<Token[]> => {
      if (!snapshot || snapshot.isDemo) return [];
      setBusy(true);
      setNote(null);
      try {
        const found = await searchLaunches(query);
        if (found.tokens.length === 0) {
          setNote(`No vibe/vibe launches found for "${query.trim()}"`);
          return [];
        }
        const known = new Set(snapshot.tokens.map((t) => t.id));
        const added = found.tokens.filter((t) => !known.has(t.id)).length;
        setSnapshot((prev) => (prev ? merge(prev, found.tokens, found.creators, undefined) : prev));
        setNote(added > 0 ? `Added ${added} coin${added > 1 ? "s" : ""} from the chain` : "That coin is already on the map");
        return found.tokens;
      } catch (e) {
        setNote(e instanceof Error ? e.message : "Chain search failed");
        return [];
      } finally {
        setBusy(false);
      }
    },
    [snapshot]
  );

  return { snapshot, error, loading, reload, loadMore, searchChain, busy, note, canLoadMore };
}