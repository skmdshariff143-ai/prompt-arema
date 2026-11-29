import React, { useEffect, useRef, useState } from 'react';
import { FastForward, Pause, Play, RotateCcw } from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CRYSTAL_X,
  CRYSTAL_Y,
} from '../../engines/arenaEngine';
import { ArenaUnitSnapshot, BattleResult } from '../../types/game';

interface ArenaCanvasProps {
  battle: BattleResult;
  defenseRadius: number;
  reducedMotion: boolean;
}

function drawUnit(ctx: CanvasRenderingContext2D, unit: ArenaUnitSnapshot) {
  ctx.save();
  ctx.translate(unit.x, unit.y);

  // Slow frost ring
  if (unit.slowed) {
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Block aura
  if (unit.blocking) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Dash trail
  if (unit.dashing) {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(-Math.cos(unit.facing) * 14, -Math.sin(unit.facing) * 14, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rotate body toward facing
  ctx.save();
  ctx.rotate(unit.facing);

  // Silhouette body
  ctx.fillStyle = unit.primaryColor;
  ctx.strokeStyle = '#0B1120';
  ctx.lineWidth = 2;

  if (unit.silhouette === 'golem') {
    // Broad octagonal body
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(10, -15);
    ctx.lineTo(16, -6);
    ctx.lineTo(16, 6);
    ctx.lineTo(10, 15);
    ctx.lineTo(-14, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (unit.silhouette === 'ranger') {
    // Sleek angled cloak
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (unit.silhouette === 'mage') {
    // Diamond robe + crown trim
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = unit.accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Knight shoulders + helm
    ctx.beginPath();
    ctx.roundRect(-12, -14, 24, 28, 7);
    ctx.fill();
    ctx.stroke();
  }

  // Helmet / Center emblem
  ctx.fillStyle = unit.accentColor;
  ctx.beginPath();
  ctx.arc(3, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Equipment rendered visibly
  ctx.strokeStyle = unit.accentColor;
  ctx.fillStyle = unit.accentColor;
  ctx.lineWidth = 3;

  if (unit.equipment === 'shield') {
    ctx.beginPath();
    ctx.arc(13, 0, 11, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
  } else if (unit.equipment === 'spear') {
    ctx.beginPath();
    ctx.moveTo(4, 9);
    ctx.lineTo(25, 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 9);
    ctx.lineTo(22, 5);
    ctx.lineTo(22, 13);
    ctx.closePath();
    ctx.fill();
  } else if (unit.equipment === 'staff') {
    ctx.beginPath();
    ctx.moveTo(2, 10);
    ctx.lineTo(20, 10);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(22, 10, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (unit.equipment === 'hammer') {
    ctx.beginPath();
    ctx.moveTo(4, 8);
    ctx.lineTo(18, 8);
    ctx.stroke();
    ctx.fillRect(16, 2, 7, 13);
  } else if (unit.equipment === 'orb') {
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.arc(16, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // blade
    ctx.beginPath();
    ctx.moveTo(8, 7);
    ctx.lineTo(24, 1);
    ctx.stroke();
  }

  ctx.restore();

  // Name & HP bar above unit
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(unit.name, 0, -28);

  const barW = 36;
  const barH = 4;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-barW / 2, -23, barW, barH);
  const pct = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
  ctx.fillStyle = unit.isScout ? '#F43F5E' : '#10B981';
  ctx.fillRect(-barW / 2, -23, barW * pct, barH);

  ctx.restore();
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  battle,
  defenseRadius,
  reducedMotion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);

  useEffect(() => {
    setFrameIndex(0);
    setIsPlaying(true);
  }, [battle]);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = reducedMotion ? 180 : speed === 2 ? 45 : 90;
    const id = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= battle.frames.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, speed, battle.frames.length, reducedMotion]);

  const currentFrame = battle.frames[frameIndex] ?? battle.frames[battle.frames.length - 1];

  // Draw frame to canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentFrame) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Stone courtyard floor
    ctx.fillStyle = '#111C30';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle tile grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= ARENA_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= ARENA_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_WIDTH, y);
      ctx.stroke();
    }

    // Outer brass arena boundary
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, ARENA_WIDTH - 20, ARENA_HEIGHT - 20);

    if (battle.mode === 'solo') {
      // Defense zone ring
      ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(CRYSTAL_X, CRYSTAL_Y, defenseRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Defense zone label
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.textAlign = 'center';
      ctx.fillText('DEFENSE ZONE', CRYSTAL_X, CRYSTAL_Y - defenseRadius + 14);

      // Center Sapphire Crystal
      const crystalAlive = currentFrame.crystalHp > 0;
      ctx.save();
      ctx.translate(CRYSTAL_X, CRYSTAL_Y);
      ctx.fillStyle = crystalAlive ? '#0EA5E9' : '#475569';
      ctx.strokeStyle = crystalAlive ? '#E0F2FE' : '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.lineTo(14, -4);
      ctx.lineTo(9, 16);
      ctx.lineTo(-9, 16);
      ctx.lineTo(-14, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crystal HP bar
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-26, 22, 52, 6);
      ctx.fillStyle =
        currentFrame.crystalHp > 50
          ? '#38BDF8'
          : currentFrame.crystalHp > 20
            ? '#F59E0B'
            : '#EF4444';
      ctx.fillRect(-26, 22, (52 * currentFrame.crystalHp) / currentFrame.crystalMaxHp, 6);
      ctx.restore();
    } else {
      // Symmetric duel centerline & medallion
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(CRYSTAL_X, 14);
      ctx.lineTo(CRYSTAL_X, ARENA_HEIGHT - 14);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
      ctx.beginPath();
      ctx.arc(CRYSTAL_X, CRYSTAL_Y, 44, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active combat effects
    for (const fx of currentFrame.activeEffects) {
      if (fx.type === 'slow' && fx.targetX !== undefined && fx.targetY !== undefined) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(fx.x, fx.y);
        ctx.lineTo(fx.targetX, fx.targetY);
        ctx.stroke();
      } else if (fx.type === 'slash') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 18, -0.7, 1.3);
        ctx.stroke();
      } else if (fx.type === 'crystal_hit') {
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Draw units
    for (const u of currentFrame.units) {
      drawUnit(ctx, u);
    }
  }, [currentFrame, battle.mode, defenseRadius]);

  // Latest event caption at or before current time
  const visibleEvents = battle.events.filter((e) => e.time <= (currentFrame?.time ?? 0) + 0.05);
  const latestCaption =
    visibleEvents[visibleEvents.length - 1]?.message ?? 'Match starting...';

  return (
    <div className="space-y-3">
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-4">
          <span className="font-mono font-semibold tabular-nums text-amber-300">
            Time: {(currentFrame?.time ?? 0).toFixed(1)}s / 30.0s
          </span>
          {battle.mode === 'solo' ? (
            <span className="font-mono font-semibold tabular-nums text-sky-300">
              Crystal HP: {currentFrame?.crystalHp ?? 0}%
            </span>
          ) : (
            <span className="font-mono tabular-nums text-slate-200">
              {currentFrame?.units[0]?.name}: {currentFrame?.units[0]?.hp ?? 0} HP ·{' '}
              {currentFrame?.units[1]?.name}: {currentFrame?.units[1]?.hp ?? 0} HP
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          Seed #{battle.seed} · Sim v{battle.simVersion}
        </span>
      </div>

      {/* Canvas Stage */}
      <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#0B1322]">
        <canvas
          ref={canvasRef}
          width={ARENA_WIDTH}
          height={ARENA_HEIGHT}
          className="block h-auto w-full"
          aria-label="Top-down 2D Fighter Arena simulation"
        />
      </div>

      {/* Live Accessible Caption Bar */}
      <div
        role="status"
        aria-live="polite"
        className="rounded-lg border border-slate-800 bg-slate-950/90 px-3.5 py-2 text-xs text-slate-200"
      >
        <span className="font-semibold text-amber-300">Battle caption: </span>
        <span>{latestCaption}</span>
      </div>

      {/* Keyboard-Accessible Playback Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (frameIndex >= battle.frames.length - 1) {
              setFrameIndex(0);
              setIsPlaying(true);
            } else {
              setIsPlaying((p) => !p);
            }
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? 'Pause' : frameIndex >= battle.frames.length - 1 ? 'Replay' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFrameIndex(0);
            setIsPlaying(true);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restart</span>
        </button>

        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
        >
          <FastForward className="h-3.5 w-3.5" />
          <span>Speed: {speed}×</span>
        </button>

        <div className="flex flex-1 items-center gap-2 min-w-[140px]">
          <label htmlFor="battle-scrub" className="sr-only">
            Battle timeline scrubber
          </label>
          <input
            id="battle-scrub"
            type="range"
            min={0}
            max={Math.max(0, battle.frames.length - 1)}
            value={frameIndex}
            onChange={(e) => {
              setIsPlaying(false);
              setFrameIndex(Number(e.target.value));
            }}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
