import { useEffect, useMemo, useState } from "react";
import { useTokens } from "./hooks/useTokens";
import TopBar from "./components/TopBar";
import FilterChips from "./components/FilterChips";
import FilterBar, { DEFAULT_FILTERS, matchesFilters, type Filters } from "./components/FilterBar";
import DemoBadge from "./components/DemoBadge";
import BubbleMap from "./components/BubbleMap";
import TokenDetail from "./components/TokenDetail";
import CreatorView from "./components/CreatorView";
import HolderView from "./components/HolderView";
import TickerStrip from "./components/TickerStrip";
import GameBanner from "./components/GameBanner";
import GameOverlay from "./components/GameOverlay";
import PulseOverlay from "./components/PulseOverlay";
import Mascot from "./components/Mascot";
import { LoadingView, ErrorView, EmptyView } from "./components/StatusViews";
import type { FilterKey, SizeMetric, ColorMetric, Token } from "./types";

export default function App() {
  const { snapshot, loading, error, reload, loadMore, searchChain, busy, note, canLoadMore } = useTokens();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sizeBy, setSizeBy] = useState<SizeMetric>("marketCap");
  const [colorBy, setColorBy] = useState<ColorMetric>("priceChange24h");
  const [creatorViewId, setCreatorViewId] = useState<string | null>(null);
  const [holderViewId, setHolderViewId] = useState<string | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [pulseOpen, setPulseOpen] = useState(false);

  // Live chain data has no market cap, so switch to holders automatically
  const marketData = useMemo(() => (snapshot ? snapshot.tokens.some((t) => t.marketCap > 0) : true), [snapshot]);
  const hasSnapshot = Boolean(snapshot);

  useEffect(() => {
    if (!hasSnapshot) return;
    setSizeBy(marketData ? "marketCap" : "holders");
    setColorBy(marketData ? "priceChange24h" : "holders");
  }, [hasSnapshot, marketData]);

  const counts = useMemo(() => {
    const c: Record<FilterKey, number> = { all: 0, new: 0, active: 0, nearGraduation: 0, graduated: 0 };
    snapshot?.tokens.forEach((t) => {
      c.all++;
      c[t.status]++;
    });
    return c;
  }, [snapshot]);

  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    if (!snapshot) return ids;
    const q = query.trim().toLowerCase();
    snapshot.tokens.forEach((t) => {
      const okFilter = filter === "all" || t.status === filter;
      const okQuery = !q || t.name.toLowerCase().includes(q) || t.ticker.toLowerCase().includes(q);
      if (okFilter && okQuery && matchesFilters(t, filters)) ids.add(t.id);
    });
    return ids;
  }, [snapshot, query, filter, filters]);

  const pairs = useMemo(() => {
    const m = new Map<string, number>();
    snapshot?.tokens.forEach((t) => {
      if (t.pair) m.set(t.pair, (m.get(t.pair) ?? 0) + 1);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  }, [snapshot]);

  const coinsByCreator = useMemo(() => {
    const m = new Map<string, Token[]>();
    snapshot?.tokens.forEach((t) => {
      const arr = m.get(t.creatorId) ?? [];
      arr.push(t);
      m.set(t.creatorId, arr);
    });
    return m;
  }, [snapshot]);

  const selected = snapshot?.tokens.find((t) => t.id === selectedId) ?? null;
  const creator = creatorViewId ? snapshot?.creators.find((c) => c.id === creatorViewId) ?? null : null;
  const holderToken = holderViewId ? snapshot?.tokens.find((t) => t.id === holderViewId) ?? null : null;

  const clearAll = () => {
    setQuery("");
    setFilter("all");
    setFilters(DEFAULT_FILTERS);
  };

  const scrollToGame = () => {
    document.getElementById("vibe-jumpers")?.scrollIntoView({ behavior: "smooth" });
  };

  const renderDetail = (t: Token) => (
    <TokenDetail
      token={t}
      onClose={() => setSelectedId(null)}
      creatorCoinCount={coinsByCreator.get(t.creatorId)?.length}
      onViewCreator={() => setCreatorViewId(t.creatorId)}
      onViewHolders={marketData ? undefined : () => setHolderViewId(t.id)}
    />
  );

  return (
    <div className="h-dvh overflow-y-auto scroll-smooth bg-[#0c0e10]">
      {/* FIRST SCREEN: the radar */}
      <section className="relative flex h-dvh flex-col pb-[env(safe-area-inset-bottom)]">
        {!creator && !holderToken && (
          <>
            <TopBar
              query={query}
              onQuery={setQuery}
              sizeBy={sizeBy}
              onSizeBy={setSizeBy}
              colorBy={colorBy}
              onColorBy={setColorBy}
              marketData={marketData}
            />
            {snapshot && <TickerStrip tokens={snapshot.tokens} marketData={marketData} onPick={setSelectedId} />}
            <FilterChips value={filter} onChange={setFilter} counts={counts} />
            <FilterBar filters={filters} onChange={setFilters} onPlay={scrollToGame} onPulse={() => setPulseOpen(true)} pairs={pairs} />
          </>
        )}

        <div className="relative flex min-h-0 flex-1">
          {/* MAP AREA */}
          <main className="relative min-w-0 flex-1">
            {snapshot && !error && (
              <BubbleMap
                tokens={snapshot.tokens}
                visibleIds={visibleIds}
                selectedId={selectedId}
                onSelect={setSelectedId}
                sizeBy={sizeBy}
                colorBy={colorBy}
              />
            )}

            {loading && !snapshot && <LoadingView />}
            {error && <ErrorView message={error} onRetry={reload} />}
            {snapshot && !error && visibleIds.size === 0 && (
              <EmptyView
                onClear={clearAll}
                query={query}
                busy={busy}
                onSearchChain={
                  snapshot.isDemo
                    ? undefined
                    : async () => {
                        const found = await searchChain(query);
                        if (found[0]) {
                          setFilter("all");
                          setFilters(DEFAULT_FILTERS);
                          setSelectedId(found[0].id);
                        }
                      }
                }
              />
            )}

            {snapshot && (
              <div className="pointer-events-none absolute bottom-2 left-3 flex flex-col gap-1">
                <span className="text-[11px] text-zinc-500">
                  {visibleIds.size} / {snapshot.tokens.length} tokens
                </span>
                <DemoBadge isDemo={snapshot.isDemo} updatedAt={snapshot.updatedAt} notice={snapshot.notice} />
              </div>
            )}

            {snapshot && !snapshot.isDemo && (
              <div className="absolute bottom-3 right-3 z-10 flex flex-col items-end gap-1">
                {note && <span className="rounded-lg bg-black/60 px-2 py-1 text-[11px] text-zinc-300">{note}</span>}
                {canLoadMore && (
                  <button
                    onClick={loadMore}
                    disabled={busy}
                    className="h-11 rounded-xl border border-violet-400 bg-black/60 px-4 font-mono text-[11px] uppercase tracking-wide text-violet-400 hover:bg-violet-400/10 disabled:opacity-50"
                  >
                    {busy ? "Loading..." : "Load older launches"}
                  </button>
                )}
              </div>
            )}

            {/* PHONE / TABLET: bottom sheet */}
            {selected && (
              <div className="sheet-in absolute inset-x-0 bottom-0 z-20 max-h-[65%] overflow-y-auto rounded-t-2xl border-t border-white/10 bg-zinc-950/98 p-4 shadow-2xl lg:hidden">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
                {renderDetail(selected)}
              </div>
            )}
          </main>

          {/* DESKTOP: side panel */}
          <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-white/10 p-4 lg:block">
            {selected ? renderDetail(selected) : <p className="text-sm text-zinc-500">Select a token to see details.</p>}
          </aside>

          {holderToken && <HolderView key={holderToken.id} token={holderToken} onBack={() => setHolderViewId(null)} />}

          {/* CREATOR WEB VIEW (covers the whole area) */}
          {creator && snapshot && (
            <CreatorView
              key={creator.id}
              creator={creator}
              coins={coinsByCreator.get(creator.id) ?? []}
              allTokens={snapshot.tokens}
              initialFocusId={selectedId}
              isDemo={snapshot.isDemo}
              onBack={() => setCreatorViewId(null)}
            />
          )}
        </div>
      </section>

      {/* BELOW THE FOLD: the game */}
      <GameBanner onPlay={() => setGameOpen(true)} />
      <Mascot
        tokens={snapshot?.tokens ?? []}
        isDemo={snapshot?.isDemo ?? true}
        hideOnSmall={Boolean(selected)}
        onFilters={(f) => setFilters((prev) => ({ ...prev, ...f }))}
        onQuery={setQuery}
        onFocusToken={(id) => {
          setSelectedId(id);
          document.querySelector("section")?.scrollIntoView({ behavior: "smooth" });
        }}
        onReset={clearAll}
        onPlay={() => setGameOpen(true)}
        searchChain={searchChain}
        onPulse={() => setPulseOpen(true)}
      />
      {gameOpen && <GameOverlay onClose={() => setGameOpen(false)} tokens={snapshot?.tokens ?? []} />}
      {pulseOpen && <PulseOverlay onClose={() => setPulseOpen(false)} />}
    </div>
  );
}