import { useEffect, useMemo, useRef, useState } from "react";
import Logo from "./Logo";
import { MASCOT, VIBERS } from "../data/vibers";
import type { Token } from "../types";

type Phase = "menu" | "playing" | "over";
type Kind = "solid" | "move" | "rug";
type Pools = Record<string, string[]>;

interface Zone {
  pair: string; // the pair this zone is named after
  name: string;
  from: number; // height in metres where the zone starts
  sky: [string, string];
  top: string; // colour of the solid steps
  front: string;
  gravity: number; // multipliers that change how the zone plays
  jump: number;
  rug: number;
  move: number;
  tide: number;
}

interface Plat {
  x: number;
  y: number;
  w: number;
  kind: Kind;
  label: string;
  baseX: number;
  amp: number;
  speed: number;
  t: number;
  used: boolean;
  life: number;
  zone: number;
}

interface Game {
  H: number; // visible height in world units
  cam: number; // world y of the top of the screen
  px: number;
  py: number;
  pvx: number;
  pvy: number;
  bx: number;
  by: number;
  bvx: number;
  bvy: number;
  plats: Plat[];
  topY: number;
  climb: number;
  tide: number;
  t: number;
  dir: -1 | 0 | 1;
  dying: number; // seconds since death, or -1
  score: number;
  pools: Pools;
}

interface Imgs {
  player: HTMLImageElement | null;
  buddy: HTMLImageElement | null;
}

interface Props {
  onClose: () => void;
  tokens: Token[];
}

const VW = 360; // world width, the screen scales to fit
const G = 1500;
const JUMP = 800;
const MOVE = 270;
const PLAYER = 44;
const PLAT_W = 84;
const PLAT_H = 18;
const CHAIN_LEN = 96;
const METER = 40; // world units per metre of height
const BEST_KEY = "vibe-jumpers:best-climb";
const VIBER_KEY = "vibe-jumpers:viber";
const PASS_KEY = "vibe-jumpers:passport";
const FALLBACK = ["RH", "SOL", "ETH", "BTC", "VIBE", "PEPE", "DOGE", "BNB", "XRP", "ADA", "AVAX", "LINK"];

// Pair zones: named after the pairs coins launch against. The styles are decorative.
const ZONES: Zone[] = [
  { pair: "ETH", name: "Base Camp", from: 0, sky: ["#080d1a", "#17244a"], top: "#e4ff3c", front: "#8fb300", gravity: 1, jump: 1, rug: 1, move: 1, tide: 1 },
  { pair: "VIBEVIBE", name: "The Vault", from: 20, sky: ["#0b1405", "#1f3a0b"], top: "#b6f000", front: "#5f8a00", gravity: 1, jump: 1.06, rug: 1, move: 1.3, tide: 1.05 },
  { pair: "NVDA", name: "The Foundry", from: 45, sky: ["#04140f", "#0b3a2a"], top: "#6ee05a", front: "#2b8f2e", gravity: 1, jump: 1, rug: 1.1, move: 1.9, tide: 1.1 },
  { pair: "AAPL", name: "The Orchard", from: 75, sky: ["#101418", "#2a323b"], top: "#f3f4f6", front: "#9aa3ad", gravity: 1, jump: 1, rug: 1.8, move: 1.2, tide: 1.15 },
  { pair: "SPCX", name: "Orbit", from: 110, sky: ["#12081f", "#2a1250"], top: "#c4b5fd", front: "#6d4bd6", gravity: 0.82, jump: 1, rug: 1.3, move: 1.5, tide: 1.2 },
];

const PALETTE: Record<Kind, { top: string; front: string }> = {
  solid: { top: "#e4ff3c", front: "#8fb300" },
  move: { top: "#5eead4", front: "#0f8f82" },
  rug: { top: "#ff8a8a", front: "#b32020" },
};

const zoneIndex = (metres: number) => {
  let idx = 0;
  ZONES.forEach((z, i) => {
    if (metres >= z.from) idx = i;
  });
  return idx;
};

function readNum(key: string, fallback: number) {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function writeNum(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable, ignore */
  }
}

function readPass(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(PASS_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writePass(v: string[]) {
  try {
    localStorage.setItem(PASS_KEY, JSON.stringify(v));
  } catch {
    /* storage unavailable, ignore */
  }
}

// real tickers from the radar, busiest first
function tickersOf(tokens: Token[]): string[] {
  const live = [...tokens]
    .sort((a, b) => b.transfers - a.transfers)
    .map((t) => t.ticker.toUpperCase())
    .filter((t) => t && t.length <= 6 && t !== "???");
  return [...new Set(live)];
}

// one ticker pool per zone: coins launched against that pair, or the general pool when there are few
function buildPools(tokens: Token[]): Pools {
  const all = tickersOf(tokens).slice(0, 40);
  const base = all.length >= 6 ? all : [...new Set([...all, ...FALLBACK])];
  const pools: Pools = { ALL: base };
  ZONES.forEach((z) => {
    const mine = tickersOf(tokens.filter((t) => (t.pair ?? "ETH") === z.pair)).slice(0, 20);
    const ticks = mine.length >= 3 ? mine : base;
    pools[z.pair] = [...ticks, z.pair, z.pair];
  });
  return pools;
}

/* ---------------- game logic ---------------- */

function newPlat(x: number, y: number, kind: Kind, pool: string[], zone: number): Plat {
  const half = PLAT_W / 2 + 6;
  const amp = kind === "move" ? 45 + Math.random() * 30 : 0;
  const baseX = Math.min(VW - half - amp, Math.max(half + amp, x));
  return {
    x: baseX,
    y,
    w: PLAT_W,
    kind,
    label: pool[Math.floor(Math.random() * pool.length)],
    baseX,
    amp,
    speed: 1.1 + Math.random() * 0.8,
    t: Math.random() * 6,
    used: false,
    life: 99,
    zone,
  };
}

// adds one row of platforms above the highest one, styled and tuned for the zone it sits in
function spawnRow(g: Game) {
  const d = Math.min(1, -g.topY / METER / 120);
  g.topY -= 98 + d * 55 + Math.random() * 16;
  const sm = -g.topY / METER;
  const zi = zoneIndex(sm);
  const z = ZONES[zi];
  const pool = g.pools[z.pair] ?? g.pools.ALL;

  const half = PLAT_W / 2 + 6;
  const x = half + Math.random() * (VW - half * 2);
  const move = sm >= 18 && Math.random() < Math.min(0.4, (sm - 18) * 0.005 * z.move);
  g.plats.push(newPlat(x, g.topY, move ? "move" : "solid", pool, zi));

  // a decoy rug next to the real step
  if (sm >= 8 && Math.random() < Math.min(0.65, (0.12 + (sm - 8) * 0.006) * z.rug)) {
    for (let tries = 0; tries < 6; tries++) {
      const rx = half + Math.random() * (VW - half * 2);
      if (Math.abs(rx - x) >= PLAT_W + 12) {
        g.plats.push(newPlat(rx, g.topY, "rug", pool, zi));
        break;
      }
    }
  }
}

function makeGame(pools: Pools, H: number): Game {
  const g: Game = {
    H,
    cam: -PLAYER / 2 - H * 0.55,
    px: VW / 2,
    py: -PLAYER / 2,
    pvx: 0,
    pvy: -JUMP * 0.85,
    bx: VW / 2 - 18,
    by: -PLAYER / 2 + 70,
    bvx: 0,
    bvy: 0,
    plats: [
      { x: VW / 2, y: 0, w: 160, kind: "solid", label: "START", baseX: VW / 2, amp: 0, speed: 0, t: 0, used: false, life: 99, zone: 0 },
    ],
    topY: 0,
    climb: 0,
    tide: 300,
    t: 0,
    dir: 0,
    dying: -1,
    score: 0,
    pools,
  };
  while (g.topY > g.cam - 600) spawnRow(g);
  return g;
}

function step(g: Game, dt: number) {
  g.t += dt;
  const dead = g.dying >= 0;
  if (dead) g.dying += dt;

  const z = ZONES[zoneIndex(g.score)];
  const gr = G * z.gravity;
  const jp = JUMP * z.jump;

  if (!dead) {
    g.pvx += (g.dir * MOVE - g.pvx) * Math.min(1, 12 * dt);
    g.px += g.pvx * dt;
    let wrap = 0;
    if (g.px < -PLAYER / 2) wrap = VW + PLAYER;
    else if (g.px > VW + PLAYER / 2) wrap = -(VW + PLAYER);
    if (wrap !== 0) {
      g.px += wrap;
      g.bx += wrap;
    }
  }

  const prevFeet = g.py + PLAYER / 2;
  g.pvy += gr * dt;
  g.py += g.pvy * dt;
  const feet = g.py + PLAYER / 2;

  for (const p of g.plats) {
    if (p.kind === "move") {
      p.t += dt;
      p.x = p.baseX + Math.sin(p.t * p.speed) * p.amp;
    }
    if (p.used) p.life -= dt;
  }

  // bounce on a platform when coming down onto it
  if (!dead && g.pvy > 0) {
    for (const p of g.plats) {
      if (p.used) continue;
      if (prevFeet <= p.y + 6 && feet >= p.y && Math.abs(g.px - p.x) < p.w / 2 + PLAYER * 0.3) {
        g.pvy = p.kind === "rug" ? -jp * 0.92 : -jp;
        g.py = p.y - PLAYER / 2;
        if (p.kind === "rug") {
          p.used = true;
          p.life = 0.4;
        }
        break;
      }
    }
  }

  // the buddy hangs from the player on a chain
  g.bvy += gr * 0.85 * dt;
  g.bvx += (g.px - g.bx) * 2.2 * dt;
  g.bvx *= 1 - Math.min(1, 1.6 * dt);
  g.bx += g.bvx * dt;
  g.by += g.bvy * dt;
  const dx = g.px - g.bx;
  const dy = g.py - g.by;
  const dist = Math.hypot(dx, dy) || 1;
  if (dist > CHAIN_LEN) {
    const nx = dx / dist;
    const ny = dy / dist;
    const ex = dist - CHAIN_LEN;
    g.bx += nx * ex;
    g.by += ny * ex;
    const vn = g.bvx * nx + g.bvy * ny;
    if (vn < 0) {
      g.bvx -= vn * nx;
      g.bvy -= vn * ny;
    }
    g.bvx += nx * ex * 8;
    g.bvy += ny * ex * 8;
  }

  if (!dead) {
    // the Rug Tide rises, and never lets you get too far ahead
    const speed = (26 + Math.min(80, g.score * 0.9)) * z.tide;
    g.tide = Math.min(g.tide - speed * dt, g.py + 520);

    const climbNow = -(g.py + PLAYER / 2);
    if (climbNow > g.climb) g.climb = climbNow;
    g.score = Math.floor(g.climb / METER);

    const target = g.py - g.H * 0.55;
    if (target < g.cam) g.cam += (target - g.cam) * Math.min(1, 12 * dt);

    if (feet > g.tide || g.py - g.cam > g.H + 50) {
      g.dying = 0;
      g.pvy = -420;
    }
  }

  while (g.topY > g.cam - 600) spawnRow(g);
  g.plats = g.plats.filter((p) => p.y < g.cam + g.H + 140 && p.life > 0);
}

/* ---------------- drawing ---------------- */

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPlat(ctx: CanvasRenderingContext2D, p: Plat, cam: number) {
  const zone = ZONES[p.zone] ?? ZONES[0];
  const pal = p.kind === "solid" ? { top: zone.top, front: zone.front } : PALETTE[p.kind];
  const shake = p.used ? (Math.random() - 0.5) * 4 : 0;
  const alpha = p.used ? Math.max(0, p.life / 0.4) : 1;
  const x = p.x - p.w / 2 + shake;
  const y = p.y - cam + (p.used ? (1 - alpha) * 30 : 0);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#000";

  // studs on top, like a block-builder baseplate
  ctx.fillStyle = pal.top;
  const studs = Math.max(2, Math.floor((p.w - 10) / 22));
  for (let i = 0; i < studs; i++) {
    rr(ctx, x + 8 + i * 22, y - 5, 12, 6, 2);
    ctx.fill();
    ctx.stroke();
  }

  // body
  ctx.fillStyle = pal.front;
  rr(ctx, x, y, p.w, PLAT_H, 5);
  ctx.fill();
  ctx.fillStyle = pal.top;
  rr(ctx, x + 1.5, y + 1.5, p.w - 3, 6, 3);
  ctx.fill();
  if (p.kind === "rug") {
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 8 + i * 14, y + PLAT_H - 2);
      ctx.lineTo(x + 16 + i * 14, y + 9);
      ctx.stroke();
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#000";
  }
  rr(ctx, x, y, p.w, PLAT_H, 5);
  ctx.stroke();

  // ticker label
  ctx.font = "700 10px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#000";
  ctx.strokeText(p.label, x + p.w / 2, y + 12);
  ctx.fillStyle = "#fff";
  ctx.fillText(p.label, x + p.w / 2, y + 12);
  ctx.restore();
}

function drawViber(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  tilt: number,
  tag: string,
  tagBg: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  rr(ctx, -size / 2 + 3, -size / 2 + 4, size, size, 9);
  ctx.fill();

  ctx.save();
  rr(ctx, -size / 2, -size / 2, size, size, 9);
  ctx.clip();
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
  } else {
    ctx.fillStyle = "#dff902";
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.fillStyle = "#0c0f08";
    ctx.fillRect(-10, -6, 6, 9);
    ctx.fillRect(4, -6, 6, 9);
    ctx.fillRect(-8, 9, 16, 3);
  }
  ctx.restore();

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#000";
  rr(ctx, -size / 2, -size / 2, size, size, 9);
  ctx.stroke();
  ctx.restore();

  // name tag
  ctx.font = "800 9px 'JetBrains Mono', monospace";
  const tw = ctx.measureText(tag).width + 12;
  ctx.fillStyle = tagBg;
  rr(ctx, cx - tw / 2, cy - size / 2 - 18, tw, 14, 7);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#000";
  ctx.stroke();
  ctx.fillStyle = "#0c0f08";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, cx, cy - size / 2 - 11);
}

function drawChain(ctx: CanvasRenderingContext2D, g: Game) {
  const ax = g.px;
  const ay = g.py - g.cam;
  const bx = g.bx;
  const by = g.by - g.cam;
  const dist = Math.hypot(bx - ax, by - ay);
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2 + Math.max(0, CHAIN_LEN - dist) * 0.9 + 6;
  const n = 8;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#000";
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cx + t * t * bx;
    const y = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * cy + t * t * by;
    const dx = 2 * (1 - t) * (cx - ax) + 2 * t * (bx - cx);
    const dy = 2 * (1 - t) * (cy - ay) + 2 * t * (by - cy);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = i % 2 ? "#e5e7eb" : "#fbbf24";
    if (i % 2) rr(ctx, -6, -3, 12, 6, 3);
    else rr(ctx, -5, -4, 10, 8, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawTide(ctx: CanvasRenderingContext2D, g: Game) {
  const top = g.tide - g.cam;
  if (top > g.H + 20) return;
  const wave = (x: number) => top + Math.sin(x * 0.06 + g.t * 3) * 5 + Math.sin(x * 0.13 - g.t * 2) * 3;

  const grad = ctx.createLinearGradient(0, top, 0, top + 170);
  grad.addColorStop(0, "rgba(255,70,70,0.93)");
  grad.addColorStop(1, "rgba(120,10,20,0.98)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, g.H + 40);
  for (let x = 0; x <= VW; x += 6) ctx.lineTo(x, wave(x));
  ctx.lineTo(VW, g.H + 40);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,210,210,0.75)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= VW; x += 6) {
    if (x === 0) ctx.moveTo(x, wave(x));
    else ctx.lineTo(x, wave(x));
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(255,190,190,0.5)";
  for (let i = 0; i < 9; i++) {
    const bx = (i * 47 + 20) % VW;
    const by = top + 18 + ((g.t * 22 + i * 37) % 130);
    ctx.beginPath();
    ctx.arc(bx, by, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.font = "800 11px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText("RUG TIDE", VW / 2, top + 34);
}

// a dashed line across the tower where each new pair zone begins
function drawGates(ctx: CanvasRenderingContext2D, g: Game) {
  ZONES.forEach((z, i) => {
    if (i === 0) return;
    const y = -z.from * METER - g.cam;
    if (y < -30 || y > g.H + 30) return;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VW, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "800 11px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = `${z.pair} ZONE · ${z.from}m`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#000";
    ctx.strokeText(text, VW / 2, y - 12);
    ctx.fillStyle = z.top;
    ctx.fillText(text, VW / 2, y - 12);
    ctx.restore();
  });
}

function draw(ctx: CanvasRenderingContext2D, g: Game, imgs: Imgs) {
  const H = g.H;
  const [c1, c2] = ZONES[zoneIndex(g.score)].sky;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VW, H);

  // slow parallax pixels and tower rails
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  for (let i = 0; i < 46; i++) {
    const raw = ((i * 211) % 900) - g.cam * 0.18;
    const y = ((raw % H) + H) % H;
    ctx.fillRect((i * 97) % VW, y, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
  }
  ctx.strokeStyle = "rgba(223,249,2,0.12)";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 14]);
  ctx.lineDashOffset = g.cam % 24;
  for (const rx of [8, VW - 8]) {
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    ctx.lineTo(rx, H);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  drawGates(ctx, g);
  for (const p of g.plats) drawPlat(ctx, p, g.cam);

  drawChain(ctx, g);
  const tilt = (g.pvx / MOVE) * 0.18;
  drawViber(ctx, imgs.buddy, g.bx, g.by - g.cam, 38, -tilt, "VIBER", "#ffffff");
  drawViber(ctx, imgs.player, g.px, g.py - g.cam, PLAYER, tilt, "YOU", "#dff902");

  drawTide(ctx, g);
}

/* ---------------- screens ---------------- */

function Avatar({ file, size }: { file?: string; size: number }) {
  const [broken, setBroken] = useState(false);
  if (!file || broken) return <Logo size={size} />;
  return (
    <img
      src={`/vibers/${file}`}
      alt="Viber"
      onError={() => setBroken(true)}
      className="shrink-0 rounded-xl border-[3px] border-black bg-black object-cover shadow-[0_4px_0_#000]"
      style={{ width: size, height: size }}
    />
  );
}

function MenuArt() {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <img
      src="/game-menu.png"
      alt=""
      onError={() => setBroken(true)}
      className="mb-4 w-full rounded-2xl border-[3px] border-black shadow-[0_5px_0_#000]"
    />
  );
}

export default function GameOverlay({ onClose, tokens }: Props) {
  const pools = useMemo(() => buildPools(tokens), [tokens]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ w: 360, h: 640, dpr: 1 });
  const gameRef = useRef<Game | null>(null);
  const imgsRef = useRef<Imgs>({ player: null, buddy: null });
  const padDir = useRef(0);
  const keyDir = useRef(0);
  const shown = useRef(0);

  const [phase, setPhase] = useState<Phase>("menu");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readNum(BEST_KEY, 0));
  const [newBest, setNewBest] = useState(false);
  const [hint, setHint] = useState(false);
  const [stamps, setStamps] = useState<string[]>(() => readPass());
  const [banner, setBanner] = useState<number | null>(null);
  const [viberIdx, setViberIdx] = useState(() =>
    Math.min(readNum(VIBER_KEY, 0), Math.max(0, VIBERS.length - 1))
  );
  const bestRef = useRef(best);

  // keep the canvas sharp on every screen
  useEffect(() => {
    const el = wrapRef.current;
    const cvs = canvasRef.current;
    if (!el || !cvs) return;
    const apply = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cvs.width = Math.max(1, Math.round(w * dpr));
      cvs.height = Math.max(1, Math.round(h * dpr));
      sizeRef.current = { w, h, dpr };
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // load the chosen Viber and a different one as the chained buddy
  useEffect(() => {
    const load = (file?: string) => {
      if (!file) return null;
      const im = new Image();
      im.src = `/vibers/${file}`;
      return im;
    };
    imgsRef.current = {
      player: load(VIBERS[viberIdx]),
      buddy: load(VIBERS.length > 1 ? VIBERS[(viberIdx + 3) % VIBERS.length] : undefined),
    };
  }, [viberIdx]);

  // steering
  const applyDir = () => {
    const g = gameRef.current;
    if (g) g.dir = (padDir.current || keyDir.current) as -1 | 0 | 1;
  };
  const hold = (d: -1 | 1) => {
    padDir.current = d;
    applyDir();
  };
  const release = () => {
    padDir.current = 0;
    applyDir();
  };

  useEffect(() => {
    const keys = new Set<string>();
    const sync = () => {
      const l = keys.has("arrowleft") || keys.has("a");
      const r = keys.has("arrowright") || keys.has("d");
      keyDir.current = l === r ? 0 : l ? -1 : 1;
      const g = gameRef.current;
      if (g) g.dir = (padDir.current || keyDir.current) as -1 | 0 | 1;
    };
    const down = (e: KeyboardEvent) => {
      keys.add(e.key.toLowerCase());
      sync();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      sync();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // the game loop
  useEffect(() => {
    if (phase !== "playing") return;
    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const g = gameRef.current;
      const cvs = canvasRef.current;
      const ctx = cvs ? cvs.getContext("2d") : null;
      if (!g || !cvs || !ctx) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;

      const { w, h, dpr } = sizeRef.current;
      const k = w / VW;
      g.H = h / k;
      step(g, dt);
      ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
      draw(ctx, g, imgsRef.current);

      if (g.score !== shown.current) {
        shown.current = g.score;
        setScore(g.score);
      }

      if (g.dying > 0.9) {
        const final = g.score;
        if (final > bestRef.current) {
          bestRef.current = final;
          setBest(final);
          writeNum(BEST_KEY, final);
          setNewBest(true);
        }
        setScore(final);
        setPhase("over");
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // short "how to play" hint at the start of each run
  useEffect(() => {
    if (phase !== "playing") return;
    setHint(true);
    const t = window.setTimeout(() => setHint(false), 4500);
    return () => window.clearTimeout(t);
  }, [phase]);

  // entering a zone: stamp the passport and show the zone banner
  const zi = zoneIndex(score);
  useEffect(() => {
    if (phase !== "playing") return undefined;
    const z = ZONES[zi];
    setStamps((prev) => {
      if (prev.includes(z.pair)) return prev;
      const next = [...prev, z.pair];
      writePass(next);
      return next;
    });
    if (zi > 0) {
      setBanner(zi);
      const t = window.setTimeout(() => setBanner(null), 2600);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [zi, phase]);

  const start = () => {
    const { w, h } = sizeRef.current;
    gameRef.current = makeGame(pools, h / (w / VW));
    shown.current = 0;
    padDir.current = 0;
    setScore(0);
    setNewBest(false);
    setBanner(null);
    setPhase("playing");
  };

  const pickViber = (i: number) => {
    setViberIdx(i);
    writeNum(VIBER_KEY, i);
  };

  const zone = ZONES[zi];
  const complete = ZONES.every((z) => stamps.includes(z.pair));
  const pad = (d: -1 | 1) => ({
    onPointerDown: () => hold(d),
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    style: { touchAction: "none" as const },
  });

  return (
    <div className="fixed inset-0 z-50 flex select-none flex-col bg-[#05100a] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex min-h-0 w-full max-w-[480px] flex-1 flex-col">
        {/* PLAYFIELD */}
        <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden border-x-4 border-black bg-black">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full"
            style={{ touchAction: "none" }}
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              hold(e.clientX - r.left < r.width / 2 ? -1 : 1);
            }}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onContextMenu={(e) => e.preventDefault()}
          />

          {/* HUD */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
            <button
              onClick={onClose}
              className="btn3d btn3d-dark pointer-events-auto h-11 px-3 text-xs"
              style={{ touchAction: "manipulation" }}
            >
              ← Back
            </button>
            <div className="text-center">
              <div className="rbx-text font-mono text-[10px] uppercase tracking-widest text-white">Height</div>
              <div className="rbx-text font-display text-4xl font-bold leading-none text-[#dff902]">{score}m</div>
            </div>
            <div className="text-right">
              <div className="inline-block rounded-lg border-2 border-black bg-black/60 px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-white">
                {zone.pair} · {zone.name}
              </div>
              <div className="rbx-text mt-1 font-mono text-[10px] uppercase tracking-wide text-white">Best {best}m</div>
            </div>
          </div>

          {hint && phase === "playing" && (
            <div className="rbx-text pointer-events-none absolute inset-x-0 top-24 px-4 text-center font-display text-lg text-white">
              Steer ◀ ▶ and stay above the Rug Tide
            </div>
          )}

          {banner !== null && phase === "playing" && (
            <div
              className="pointer-events-none absolute inset-x-0 top-28 px-4 text-center"
              style={{ animation: "vj-pop 250ms ease-out" }}
            >
              <div className="rbx-text font-mono text-[11px] uppercase tracking-[0.3em] text-white">
                Zone {banner + 1} · stamped
              </div>
              <div className="rbx-text font-display text-3xl font-bold text-[#dff902]">
                {ZONES[banner].pair} · {ZONES[banner].name}
              </div>
            </div>
          )}

          {/* MENU */}
          {phase === "menu" && (
            <div className="absolute inset-0 z-20 overflow-y-auto bg-black/85 px-4 pb-6 pt-16">
              <div
                className="mx-auto flex max-w-sm flex-col items-center text-center"
                style={{ animation: "vj-pop 250ms ease-out" }}
              >
                <MenuArt />
                <h2 className="rbx-text font-display text-5xl font-bold leading-none text-white">VIBE JUMPERS</h2>
                <p className="rbx-text mt-1 font-display text-lg text-[#dff902]">CHAINED CLIMB</p>

                <div className="mt-4 flex w-full items-start gap-3 rounded-2xl border-[3px] border-black bg-[#1b1f23] p-3 text-left shadow-[0_5px_0_#000]">
                  <Avatar file={MASCOT} size={52} />
                  <p className="text-sm leading-snug text-zinc-200">
                    <span className="font-bold text-[#dff902]">Chef Monocle:</span> You and your buddy are chained
                    together. Bounce up the steps, steer with ◀ ▶, and stay above the Rug Tide. Red steps crumble after
                    one bounce, and every zone plays a little differently!
                  </p>
                </div>

                {/* PAIR PASSPORT */}
                <div className="mt-4 w-full rounded-2xl border-[3px] border-black bg-[#1b1f23] p-3 text-left shadow-[0_5px_0_#000]">
                  <p className="rbx-text font-mono text-[11px] uppercase tracking-widest text-white">
                    Pair passport · {stamps.filter((s) => ZONES.some((z) => z.pair === s)).length}/{ZONES.length}
                  </p>
                  <div className="mt-2 grid grid-cols-5 gap-2">
                    {ZONES.map((z) => {
                      const got = stamps.includes(z.pair);
                      return (
                        <div key={z.pair} className="text-center">
                          <div
                            className={`mx-auto grid h-12 w-12 place-items-center rounded-full border-[3px] border-black font-mono text-sm font-bold ${
                              got ? "text-black" : "bg-black/40 text-zinc-600"
                            }`}
                            style={got ? { background: z.top } : undefined}
                          >
                            {got ? "✓" : "?"}
                          </div>
                          <div className={`mt-1 truncate font-mono text-[9px] uppercase ${got ? "text-white" : "text-zinc-600"}`}>
                            {z.pair}
                          </div>
                          <div className="font-mono text-[9px] text-zinc-500">{z.from}m</div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] leading-snug text-zinc-400">
                    {complete
                      ? "Passport complete! You've reached every zone. "
                      : "Reach each zone's height to stamp it. "}
                    Zones are named after the pairs coins launch against, and the steps carry real tickers from the
                    radar. Points only, no money.
                  </p>
                </div>

                {VIBERS.length > 0 && (
                  <div className="mt-5 w-full text-left">
                    <p className="rbx-text font-mono text-[11px] uppercase tracking-widest text-white">Pick your Viber</p>
                    <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-2">
                      {VIBERS.map((f, i) => (
                        <button
                          key={f}
                          onClick={() => pickViber(i)}
                          aria-label={`Viber ${i + 1}`}
                          className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-[3px] ${
                            i === viberIdx ? "border-[#dff902]" : "border-black"
                          }`}
                        >
                          <img src={`/vibers/${f}`} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="rbx-text mt-4 font-mono text-[11px] uppercase tracking-widest text-white">Best: {best}m</p>
                <button onClick={start} className="btn3d btn3d-lime mt-3 h-16 w-full text-2xl">
                  START
                </button>
              </div>
            </div>
          )}

          {/* GAME OVER */}
          {phase === "over" && (
            <div className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-black/85 px-4 py-6">
              <div className="w-full max-w-sm text-center" style={{ animation: "vj-pop 250ms ease-out" }}>
                <p className="rbx-text font-display text-3xl text-red-400">RUGGED!</p>
                <div className="rbx-text mt-1 font-display text-8xl font-bold leading-none text-[#dff902]">{score}m</div>
                <p className="rbx-text mt-1 font-mono text-[11px] uppercase tracking-widest text-white">
                  Zone: {zone.pair} · {zone.name}
                </p>
                {newBest && (
                  <p className="mt-3 inline-block rounded-full border-2 border-black bg-[#dff902] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-black">
                    New best!
                  </p>
                )}
                <p className="rbx-text mt-3 font-mono text-[11px] uppercase tracking-widest text-white">
                  Best: {best}m · Passport {stamps.filter((s) => ZONES.some((z) => z.pair === s)).length}/{ZONES.length}
                </p>
                <button onClick={start} className="btn3d btn3d-lime mt-5 h-16 w-full text-xl">
                  PLAY AGAIN
                </button>
                <button onClick={onClose} className="btn3d btn3d-dark mt-3 h-12 w-full text-sm">
                  Back to the radar
                </button>
              </div>
            </div>
          )}
        </div>

        {/* CONTROLS */}
        <div className="grid grid-cols-2 gap-3 border-x-4 border-black bg-[#0c0e10] p-3">
          <button className="btn3d btn3d-dark h-16 text-3xl" aria-label="Move left" {...pad(-1)}>
            ◀
          </button>
          <button className="btn3d btn3d-dark h-16 text-3xl" aria-label="Move right" {...pad(1)}>
            ▶
          </button>
        </div>
      </div>
    </div>
  );
}