import type { Token } from "../types";

export type AgeFilter = "any" | "1h" | "6h" | "24h" | "older";

export interface Filters {
  minHolders: number;
  minTransfers: number;
  age: AgeFilter;
}

export const DEFAULT_FILTERS: Filters = { minHolders: 0, minTransfers: 0, age: "any" };

const HOUR = 60 * 60 * 1000;

export function matchesFilters(t: Token, f: Filters): boolean {
  if (t.holders < f.minHolders) return false;
  if (t.transfers < f.minTransfers) return false;
  const age = Date.now() - t.launchedAt;
  switch (f.age) {
    case "1h":
      return age <= HOUR;
    case "6h":
      return age <= 6 * HOUR;
    case "24h":
      return age <= 24 * HOUR;
    case "older":
      return age > 24 * HOUR;
    default:
      return true;
  }
}

const HOLDER_OPTIONS = [0, 5, 10, 50, 100, 500];
const TRANSFER_OPTIONS = [0, 10, 50, 100, 500, 1000];
const AGE_OPTIONS: { value: AgeFilter; label: string }[] = [
  { value: "any", label: "Launched: any time" },
  { value: "1h", label: "Launched: last hour" },
  { value: "6h", label: "Launched: last 6 hours" },
  { value: "24h", label: "Launched: last 24 hours" },
  { value: "older", label: "Launched: older than 24h" },
];

const selectCls = (active: boolean) =>
  `h-11 shrink-0 rounded-xl border bg-transparent px-3 font-mono text-[11px] uppercase tracking-wide outline-none [&>option]:bg-zinc-900 [&>option]:normal-case ${
    active ? "border-violet-400 text-violet-400" : "border-white/10 text-zinc-300"
  }`;

interface Props {
  filters: Filters;
  onChange: (f: Filters) => void;
  onPlay: () => void;
}

export default function FilterBar({ filters, onChange, onPlay }: Props) {
  const active = filters.minHolders > 0 || filters.minTransfers > 0 || filters.age !== "any";

  return (
    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-white/10 px-3 py-2 sm:px-5">
      <span className="shrink-0 font-mono text-[11px] uppercase tracking-widest text-zinc-500">Filters</span>

      <select
        value={filters.minHolders}
        onChange={(e) => onChange({ ...filters, minHolders: Number(e.target.value) })}
        className={selectCls(filters.minHolders > 0)}
      >
        {HOLDER_OPTIONS.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "Holders: any" : `Holders: ${n}+`}
          </option>
        ))}
      </select>

      <select
        value={filters.minTransfers}
        onChange={(e) => onChange({ ...filters, minTransfers: Number(e.target.value) })}
        className={selectCls(filters.minTransfers > 0)}
      >
        {TRANSFER_OPTIONS.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "Transfers: any" : `Transfers: ${n}+`}
          </option>
        ))}
      </select>

      <select
        value={filters.age}
        onChange={(e) => onChange({ ...filters, age: e.target.value as AgeFilter })}
        className={selectCls(filters.age !== "any")}
      >
        {AGE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      {active && (
        <button
          onClick={() => onChange(DEFAULT_FILTERS)}
          className="h-11 shrink-0 rounded-xl border border-white/10 px-3 font-mono text-[11px] uppercase tracking-wide text-zinc-400 hover:text-white"
        >
          Reset
        </button>
      )}

      <button
        onClick={onPlay}
        className="ml-auto h-11 shrink-0 rounded-xl border border-violet-400 px-4 font-mono text-[11px] uppercase tracking-wide text-violet-400 hover:bg-violet-400/10"
      >
        ▼ Play Vibe Jumpers
      </button>
    </div>
  );
}