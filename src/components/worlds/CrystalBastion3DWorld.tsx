import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  Arena3dLeaderboardResponse,
  fetchArena3dLeaderboard,
  submitArena3dScore,
} from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  BastionHudSnapshot,
  CameraPreset,
  CrystalBastionEngine,
} from '../../game3d/engine';

interface CrystalBastion3DWorldProps {
  onBack: () => void;
}

const INITIAL_HUD: BastionHudSnapshot = {
  phase: 'title',
  wave: 1,
  totalWaves: 4,
  crystalHp: 100,
  crystalMaxHp: 100,
  score: 0,
  combo: 0,
  enemiesRemaining: 0,
  dashCooldownRatio: 0,
  pulseCooldownRatio: 0,
  cameraPreset: 'tactical',
  muted: false,
  bannerText: null,
};

export function CrystalBastion3DWorld({ onBack }: CrystalBastion3DWorldProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CrystalBastionEngine | null>(null);
  const scoreSubmittedRef = useRef(false);

  const { user, signInWithGoogle, getIdToken } = useAuth();
  const [hud, setHud] = useState<BastionHudSnapshot>(INITIAL_HUD);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [leaderboard, setLeaderboard] = useState<Arena3dLeaderboardResponse | null>(null);
  const [savingScore, setSavingScore] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new CrystalBastionEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const handleDockShortcut = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !e.repeat) {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleDockShortcut);

    return () => {
      window.removeEventListener('keydown', handleDockShortcut);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Load leaderboard when signed in & opening modal or title
  useEffect(() => {
    if (!user) {
      setLeaderboard(null);
      return;
    }
    let cancelled = false;
    getIdToken()
      .then((token) => (token ? fetchArena3dLeaderboard(token) : null))
      .then((data) => {
        if (!cancelled && data) setLeaderboard(data);
      })
      .catch(() => {
        // Silent fallback: never expose internal sync details
      });
    return () => {
      cancelled = true;
    };
  }, [user, getIdToken]);

  // Auto-submit score on Victory or Game Over when signed in
  useEffect(() => {
    if (hud.phase === 'playing') {
      scoreSubmittedRef.current = false;
      return;
    }
    if ((hud.phase === 'victory' || hud.phase === 'gameover') && !scoreSubmittedRef.current) {
      if (!user) return;
      scoreSubmittedRef.current = true;
      setSavingScore(true);
      getIdToken()
        .then((token) => {
          if (!token) return null;
          return submitArena3dScore(token, {
            score: hud.score,
            waveReached: hud.wave,
            crystalHpPct: Math.round((hud.crystalHp / Math.max(1, hud.crystalMaxHp)) * 100),
            playerName: user.displayName || user.email?.split('@')[0] || 'Defender',
          });
        })
        .then((data) => {
          if (data) {
            setLeaderboard({
              topScores: data.topScores,
              personalBest: data.personalBest,
            });
          }
        })
        .catch(() => {
          // Ignore transient submit failure
        })
        .finally(() => {
          setSavingScore(false);
        });
    }
  }, [hud.phase, hud.score, hud.wave, hud.crystalHp, hud.crystalMaxHp, user, getIdToken]);

  const handleStart = () => {
    scoreSubmittedRef.current = false;
    engineRef.current?.startNewGame();
  };

  const handleCamera = (preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  };

  const hpPercent = Math.max(0, Math.min(100, Math.round((hud.crystalHp / hud.crystalMaxHp) * 100)));

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0B1221] text-slate-100 overflow-hidden select-none"
      data-testid="crystal-bastion-shell"
    >
      {/* Dedicated Three.js WebGL Mount (strictly isolated from HUD DOM) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6 sm:p-10">
          <div className="flex items-start justify-between gap-4">
            {/* Bespoke inline SVG Title Lockup in calm upper-left space */}
            <div className="pointer-events-auto max-w-md">
              <svg
                viewBox="0 0 380 86"
                className="w-72 sm:w-96 h-auto drop-shadow-[0_6px_18px_rgba(2,6,23,0.8)]"
                role="img"
                aria-label="Crystal Bastion 3D"
              >
                <defs>
                  <linearGradient id="bastionTitleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F8FAFC" />
                    <stop offset="65%" stopColor="#7DD3FC" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                </defs>
                <polygon
                  points="22,12 36,28 22,52 8,28"
                  fill="#38BDF8"
                  stroke="#F59E0B"
                  strokeWidth="2.5"
                />
                <polygon points="22,18 29,28 22,42 15,28" fill="#E0F2FE" opacity="0.85" />
                <text
                  x="50"
                  y="39"
                  fill="url(#bastionTitleGrad)"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  fontWeight="800"
                  fontSize="28"
                  letterSpacing="2"
                >
                  CRYSTAL BASTION
                </text>
                <text
                  x="52"
                  y="64"
                  fill="#CBD5E1"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  fontWeight="600"
                  fontSize="12"
                  letterSpacing="3.2"
                >
                  INTERACTIVE 3D ARENA · 4 WAVES
                </text>
              </svg>

              <p className="mt-2 text-sm text-slate-200/90 max-w-sm leading-relaxed drop-shadow">
                Step onto the courtyard in real-time 3D. Intercept Scouts, Wisps, and Siege Golems
                before their telegraphed strikes shatter the central crystal.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  data-testid="bastion-start-btn"
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm px-5 py-3 shadow-lg transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Defense
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  data-testid="bastion-exit-btn"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A]/90 hover:bg-[#1E293B] border border-slate-600/80 text-slate-100 font-semibold text-sm px-4 py-3 transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Missions
                </button>
              </div>
            </div>

            {leaderboard?.personalBest && (
              <div className="pointer-events-auto hidden sm:block rounded-xl bg-[#0F172A]/90 border border-slate-700/90 px-4 py-3 text-right">
                <div className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                  Personal Best
                </div>
                <div className="text-xl font-bold tabular-nums text-white mt-0.5">
                  {leaderboard.personalBest.score.toLocaleString()} pts
                </div>
                <div className="text-xs text-slate-300 tabular-nums">
                  Wave {leaderboard.personalBest.waveReached} · {leaderboard.personalBest.crystalHpPct}% Crystal
                </div>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3">
            <div className="rounded-lg bg-[#0F172A]/90 border border-slate-700/80 px-3.5 py-2 text-xs text-slate-200 tracking-wide">
              WASD / Arrows Move · Space Strike · Shift Dash · E Pulse · Esc Pause · H Hide Controls
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A]/90 border border-slate-700/80 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {hud.muted ? 'Sound Off' : 'Sound On'}
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          {/* Top Minimal Telemetry Row */}
          <div className="flex items-start justify-between gap-3">
            {/* Crystal HP + Wave */}
            <div className="pointer-events-auto rounded-xl bg-[#0F172A]/90 border border-slate-700/80 px-3.5 py-2.5 min-w-[210px] sm:min-w-[240px]">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-sky-300">
                  <Shield className="w-3.5 h-3.5" />
                  Crystal Integrity
                </span>
                <span className="tabular-nums text-white">{hpPercent}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full rounded bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hpPercent > 50 ? 'bg-sky-400' : hpPercent > 25 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${hpPercent}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                <span>
                  Wave {hud.wave} / {hud.totalWaves}
                </span>
                <span>{hud.enemiesRemaining} foes left</span>
              </div>
            </div>

            {/* Wave Banner (transient) */}
            {hud.bannerText && (
              <div className="hidden md:block rounded-lg bg-[#0F172A]/90 border border-amber-500/60 px-4 py-2 text-xs font-bold tracking-wider uppercase text-amber-300">
                {hud.bannerText}
              </div>
            )}

            {/* Score + Combo + Pause */}
            <div className="pointer-events-auto flex items-center gap-2">
              <div className="rounded-xl bg-[#0F172A]/90 border border-slate-700/80 px-3.5 py-2 text-right">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Score
                </div>
                <div className="text-lg font-bold tabular-nums text-white leading-tight">
                  {hud.score.toLocaleString()}
                </div>
                {hud.combo > 1 && (
                  <div className="text-[11px] font-semibold text-amber-400 tabular-nums">
                    {hud.combo}× Combo
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                data-testid="bastion-pause-btn"
                aria-label="Pause game"
                className="rounded-xl bg-[#0F172A]/90 hover:bg-slate-800 border border-slate-700/80 p-3 text-slate-100 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Collapsible Bottom Control Dock (<= 15% viewport height) */}
          <div className="pointer-events-auto flex flex-col items-center">
            <button
              type="button"
              onClick={() => setDockExpanded((prev) => !prev)}
              data-testid="bastion-dock-toggle"
              className="inline-flex items-center gap-1.5 rounded-t-lg bg-[#0F172A]/90 hover:bg-slate-800 border border-b-0 border-slate-700/80 px-3 py-1 text-[11px] font-semibold text-slate-300 cursor-pointer"
            >
              {dockExpanded ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  Hide Controls (H)
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Show Controls (H)
                </>
              )}
            </button>

            {dockExpanded && (
              <div
                data-testid="bastion-control-dock"
                className="w-full max-w-2xl rounded-xl bg-[#0F172A]/92 border border-slate-700/85 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
              >
                {/* Action triggers (also work on touch/mouse) */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerStrike()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Strike <span className="opacity-75">[Space]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerDash()}
                    disabled={hud.dashCooldownRatio > 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                  >
                    <Wind className="w-3.5 h-3.5" />
                    Dash <span className="opacity-75">[Shift]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerPulse()}
                    disabled={hud.pulseCooldownRatio > 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Pulse <span className="opacity-75">[E]</span>
                  </button>
                </div>

                {/* Camera Presets + Sound */}
                <div className="flex items-center gap-1.5">
                  {(['tactical', 'action', 'orbit'] as CameraPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleCamera(preset)}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold capitalize cursor-pointer border ${
                        hud.cameraPreset === preset
                          ? 'bg-slate-100 text-slate-950 border-slate-100'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                    className="rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 p-1.5 text-slate-200 cursor-pointer"
                  >
                    {hud.muted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PAUSE / VICTORY / GAME OVER MODAL */}
      {(hud.phase === 'paused' || hud.phase === 'victory' || hud.phase === 'gameover') && (
        <div
          className="absolute inset-0 bg-[#020617]/75 flex items-center justify-center p-4"
          data-testid="bastion-modal"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  {hud.phase === 'paused'
                    ? 'Bastion Paused'
                    : hud.phase === 'victory'
                      ? 'Crystal Defended'
                      : 'Crystal Shattered'}
                </div>
                <h2 className="text-2xl font-extrabold text-white mt-1">
                  {hud.phase === 'paused'
                    ? 'Take a Breather'
                    : hud.phase === 'victory'
                      ? 'Victory Across All 4 Waves!'
                      : `Fell on Wave ${hud.wave}`}
                </h2>
              </div>
              <Trophy
                className={`w-8 h-8 ${
                  hud.phase === 'victory' ? 'text-amber-400' : 'text-slate-500'
                }`}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="text-lg font-bold tabular-nums text-white">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Wave</div>
                <div className="text-lg font-bold tabular-nums text-white">
                  {hud.wave} / {hud.totalWaves}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Crystal HP</div>
                <div className="text-lg font-bold tabular-nums text-sky-300">{hpPercent}%</div>
              </div>
            </div>

            {/* Leaderboard Section */}
            <div className="mt-5 rounded-xl bg-slate-900/90 border border-slate-800 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Top Defenders Leaderboard
                </span>
                {savingScore && <span className="text-[11px] text-amber-300">Saving run...</span>}
              </div>

              {!user ? (
                <div className="mt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-300">
                    Sign in with Google to save your 3D scores and compare with top defenders.
                  </p>
                  <button
                    type="button"
                    onClick={() => signInWithGoogle().catch(() => {})}
                    className="shrink-0 rounded-lg bg-white hover:bg-slate-100 text-slate-950 font-semibold text-xs px-3.5 py-2 cursor-pointer"
                  >
                    Sign in with Google
                  </button>
                </div>
              ) : leaderboard && leaderboard.topScores.length > 0 ? (
                <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
                  {leaderboard.topScores.slice(0, 5).map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between text-xs rounded-md bg-slate-950/70 px-2.5 py-1.5"
                    >
                      <span className="text-slate-200 truncate">
                        <span className="text-amber-400 font-bold mr-2">#{idx + 1}</span>
                        {entry.playerName}
                      </span>
                      <span className="tabular-nums text-slate-300 font-semibold shrink-0 ml-2">
                        {entry.score.toLocaleString()} pts · W{entry.waveReached}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-400">
                  Finish a run to claim the first spot on the leaderboard.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold px-4 py-2.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Return to Missions
              </button>
              {hud.phase === 'paused' ? (
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold px-5 py-2.5 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Resume
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStart}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold px-5 py-2.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Play Again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
