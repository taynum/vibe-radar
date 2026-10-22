interface Props {
  progress: number; // 0..1
  large?: boolean;
}

export default function GraduationBar({ progress, large }: Props) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-zinc-400">Graduation progress</span>
        <span className="font-mono font-semibold text-zinc-100">{pct}%</span>
      </div>
      <div className={`w-full overflow-hidden rounded-full bg-white/10 ${large ? "h-3" : "h-2"}`}>
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${pct}%`,
            backgroundColor: "#3ddc84",
            backgroundImage:
              "repeating-linear-gradient(135deg, rgba(255,255,255,0.22) 0 6px, transparent 6px 12px)",
          }}
        />
      </div>
      <p className="mt-1 text-[10px] text-zinc-500">Demo value, not the real protocol threshold</p>
    </div>
  );
}