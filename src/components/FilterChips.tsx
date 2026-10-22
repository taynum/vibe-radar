import type { FilterKey } from "../types";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "active", label: "Active" },
  { key: "nearGraduation", label: "Near graduation" },
  { key: "graduated", label: "Graduated" },
];

interface Props {
  value: FilterKey;
  onChange: (k: FilterKey) => void;
  counts: Record<FilterKey, number>;
}

export default function FilterChips({ value, onChange, counts }: Props) {
  return (
    <div className="flex items-end gap-6 border-b border-white/10 px-3 sm:px-5">
      <h1 className="hidden pb-2 font-display text-xl font-bold tracking-tight md:block">Token map</h1>

      <div role="tablist" className="no-scrollbar flex min-w-0 flex-1 gap-5 overflow-x-auto">
           {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => {
          const active = value === f.key;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(f.key)}
              className={`h-11 shrink-0 whitespace-nowrap border-b-2 text-sm transition ${
                active
                  ? "border-white font-semibold text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {f.label}
              <span className="ml-1.5 font-mono text-[11px] text-zinc-500">{counts[f.key]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}