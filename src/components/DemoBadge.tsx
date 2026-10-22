interface Props {
  isDemo: boolean;
  updatedAt: number;
  notice?: string;
}

export default function DemoBadge({ isDemo, updatedAt, notice }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
      {isDemo ? (
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-400">DEMO DATA</span>
      ) : (
        <span className="rounded-full bg-violet-400/15 px-2 py-0.5 font-semibold text-violet-400">TESTNET DATA</span>
      )}
      {!isDemo && <span>Robinhood Chain testnet, no real value</span>}
      <span>Updated {new Date(updatedAt).toLocaleTimeString()}</span>
      {notice && <span className="text-amber-400">{notice}</span>}
    </div>
  );
}