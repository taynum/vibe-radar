import Logo from "./Logo";

interface Props {
  onClose: () => void;
}

export default function GameOverlay({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0c0e10] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2 sm:px-5">
        <button
          onClick={onClose}
          className="h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-200 hover:bg-white/10"
        >
          ← Back
        </button>
        <div className="font-display text-sm font-semibold">Vibe Jumpers</div>
      </div>

      <div className="grid flex-1 place-items-center px-6 text-center">
        <div className="max-w-sm">
          <Logo size={80} className="mx-auto" />
          <h2 className="mt-4 text-2xl font-bold">Almost ready</h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            The first playable build of Vibe Jumpers is on its way. Climb the curve, trust the Signal, avoid the rugs.
          </p>
          <button
            onClick={onClose}
            className="mt-6 h-12 w-full rounded-xl border border-violet-400 text-sm font-semibold text-violet-400 hover:bg-violet-400/10"
          >
            Back to the radar
          </button>
        </div>
      </div>
    </div>
  );
}