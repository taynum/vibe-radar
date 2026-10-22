export function LoadingView() {
  return (
    <div className="absolute inset-0 grid place-items-center px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative h-24 w-24">
          <span className="absolute left-1 top-3 h-10 w-10 animate-pulse rounded-full bg-violet-500/40" />
          <span className="absolute right-1 top-0 h-7 w-7 animate-pulse rounded-full bg-green-500/40 [animation-delay:200ms]" />
          <span className="absolute bottom-1 left-8 h-12 w-12 animate-pulse rounded-full bg-red-500/30 [animation-delay:400ms]" />
        </div>
        <p className="text-sm text-zinc-300">Loading tokens...</p>
      </div>
    </div>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="absolute inset-0 grid place-items-center px-6">
      <div className="w-full max-w-sm rounded-2xl border border-red-500/30 bg-red-500/5 p-5 text-center">
        <div className="text-2xl">⚠️</div>
        <h2 className="mt-2 text-base font-semibold">Something went wrong</h2>
        <p className="mt-1 text-sm text-zinc-400">{message}</p>
        <button
          onClick={onRetry}
          className="mt-4 h-11 w-full rounded-lg bg-violet-400 text-sm font-semibold text-black hover:bg-violet-300"
        >
          Try again
        </button>
      </div>
    </div>
  );
}

interface EmptyProps {
  onClear: () => void;
  query?: string;
  onSearchChain?: () => void;
  busy?: boolean;
}

export function EmptyView({ onClear, query, onSearchChain, busy }: EmptyProps) {
  const q = (query ?? "").trim();
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-6">
      <div className="pointer-events-auto w-full max-w-xs rounded-2xl border border-white/10 bg-zinc-950/90 p-5 text-center">
        <div className="text-2xl">🫧</div>
        <h2 className="mt-2 text-base font-semibold">No tokens match</h2>
        <p className="mt-1 text-sm text-zinc-400">Try a different search or filter.</p>
        {onSearchChain && q.length >= 2 && (
          <button
            onClick={onSearchChain}
            disabled={busy}
            className="mt-4 h-11 w-full rounded-lg bg-violet-400 text-sm font-semibold text-black hover:bg-violet-300 disabled:opacity-50"
          >
            {busy ? "Searching the chain..." : `Search the chain for “${q}”`}
          </button>
        )}
        <button
          onClick={onClear}
          className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-white/5 text-sm text-zinc-200 hover:bg-white/10"
        >
          Clear search and filters
        </button>
      </div>
    </div>
  );
}