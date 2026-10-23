import { useState } from "react";
import { VIBERS } from "../data/vibers";

interface Props {
  onPlay: () => void;
}

function ViberThumb({ file }: { file: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <img
      src={`/vibers/${file}`}
      alt="Vibe Viber"
      onError={() => setBroken(true)}
      className="h-14 w-14 shrink-0 rounded-xl border border-white/10 object-cover sm:h-16 sm:w-16"
      loading="lazy"
    />
  );
}

export default function GameBanner({ onPlay }: Props) {
  const [artBroken, setArtBroken] = useState(false);

  return (
    <section id="vibe-jumpers" className="border-t border-white/10 bg-[#0c0e10] px-4 py-8 sm:px-8 lg:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="grid items-center gap-6 lg:grid-cols-[1.35fr_1fr] lg:gap-10">
          {/* KEY ART */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_0_50px_rgba(223,249,2,0.08)]">
            {artBroken ? (
              <div className="grid aspect-[3/2] place-items-center bg-[radial-gradient(circle_at_30%_30%,rgba(223,249,2,0.18),transparent_60%)] text-center">
                <div>
                  <h2 className="font-display text-4xl font-bold sm:text-6xl">VIBE JUMPERS</h2>
                  <p className="mt-2 font-mono text-xs uppercase tracking-widest text-violet-400">
                    Jump in. Vibe out. Level up.
                  </p>
                </div>
              </div>
            ) : (
              <img
                src="/vibe-jumpers-banner.png"
                alt="Vibe Jumpers: Jump in. Vibe out. Level up."
                onError={() => setArtBroken(true)}
                className="block h-auto w-full"
                loading="lazy"
              />
            )}
          </div>

          {/* LORE + BUTTON */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-violet-400">
              Community mini-game · Climb the Curve
            </p>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
              Every coin on vibe/vibe starts as a tiny tower on the bonding curve. Jump in, spot the green Signal, and
              climb before the Rug Tide rises. One step is real. The rest are rugs.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {["One-tap controls", "Beat your best", "No wallet needed"].map((c) => (
                <span
                  key={c}
                  className="rounded-full border border-white/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wide text-zinc-400"
                >
                  {c}
                </span>
              ))}
            </div>

            <button
              onClick={onPlay}
              className="mt-6 h-14 w-full rounded-2xl bg-violet-400 px-10 font-display text-lg font-bold tracking-wide text-black transition hover:bg-violet-300"
            >
              PLAY GAME
            </button>
          </div>
        </div>

        {/* PICK YOUR VIBER (only shows when images are listed in src/data/vibers.ts) */}
        {VIBERS.length > 0 && (
          <div className="mt-8">
            <p className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">Pick your Viber</p>
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-2">
              {VIBERS.map((f) => (
                <ViberThumb key={f} file={f} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}