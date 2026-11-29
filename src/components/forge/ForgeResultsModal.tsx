import React, { useEffect } from 'react';
import { ArrowRight, BookOpen, RotateCcw, Star, Trophy, X } from 'lucide-react';
import { motion } from 'motion/react';
import { computeLevelFromXp } from '../../storage/gameStore';
import type { AttemptResult, ForgeOutcomeDelta } from '../../types/levels';

interface ForgeResultsModalProps {
  open: boolean;
  levelTitle: string;
  attempt: AttemptResult | null;
  delta: ForgeOutcomeDelta | null;
  totalXp: number;
  hasNextLevel: boolean;
  reducedMotion: boolean;
  onClose: () => void;
  onRetry: () => void;
  onNextLevel: () => void;
}

export const ForgeResultsModal: React.FC<ForgeResultsModalProps> = ({
  open,
  levelTitle,
  attempt,
  delta,
  totalXp,
  hasNextLevel,
  reducedMotion,
  onClose,
  onRetry,
  onNextLevel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !attempt || !delta) return null;

  const xpInfo = computeLevelFromXp(totalXp);
  const xpPercent = Math.min(
    100,
    Math.round((xpInfo.xpIntoLevel / Math.max(1, xpInfo.xpForNextLevel)) * 100)
  );
  const canRetryForThree = attempt.stars < 3;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forge-results-title"
      data-testid="forge-results-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700">
              {attempt.stars === 3
                ? 'Mastery Forged'
                : attempt.stars >= 1
                  ? 'Challenge Cleared'
                  : 'Attempt Scored'}
            </p>
            <h2
              id="forge-results-title"
              className="mt-1 font-display text-xl font-bold text-slate-950"
            >
              {levelTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close results"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Stars + Score */}
        <div className="mt-5 flex flex-col items-center text-center">
          <div
            className="flex items-center gap-3"
            aria-label={`Earned ${attempt.stars} out of 3 stars`}
          >
            {[1, 2, 3].map((n) => {
              const earned = n <= attempt.stars;
              return (
                <motion.div
                  key={n}
                  initial={reducedMotion ? false : { scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.25,
                    delay: reducedMotion ? 0 : (n - 1) * 0.1,
                  }}
                >
                  <Star
                    className={`h-10 w-10 ${
                      earned ? 'fill-amber-400 text-amber-500' : 'text-slate-200'
                    }`}
                    aria-hidden="true"
                  />
                </motion.div>
              );
            })}
          </div>

          <p className="mt-3 font-display text-3xl font-bold text-slate-950 tabular-nums">
            {attempt.totalScore}
            <span className="text-lg font-semibold text-slate-400"> / 100</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {attempt.rawStars !== undefined && attempt.rawStars > attempt.stars
              ? `Score earned ${attempt.rawStars} stars, capped at ${attempt.stars} star${attempt.stars === 1 ? '' : 's'} because hints were revealed.`
              : attempt.stars === 3
                ? 'All checks and rubric targets cleared cleanly.'
                : 'Refine your prompt to tighten criteria and push for 3 stars.'}
          </p>
        </div>

        {/* XP Gained & Level Progress */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <Trophy className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>
                Academy Level {xpInfo.level}
                {delta.leveledUp ? ' · Level Up!' : ''}
              </span>
            </span>
            <span className="font-semibold text-blue-700 tabular-nums">
              +{delta.xpGained} XP
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${xpPercent}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 tabular-nums">
            {xpInfo.xpIntoLevel} / {xpInfo.xpForNextLevel} XP toward Level {xpInfo.level + 1} · Total{' '}
            {totalXp} XP
          </p>
        </div>

        {/* Newly Unlocked Technique Cards */}
        {delta.newlyUnlockedCards.length > 0 && (
          <div className="mt-5 space-y-2.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <BookOpen className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              <span>
                Technique Card{delta.newlyUnlockedCards.length === 1 ? '' : 's'} Unlocked (
                {delta.newlyUnlockedCards.length})
              </span>
            </p>
            <ul className="space-y-2">
              {delta.newlyUnlockedCards.map((card) => (
                <li
                  key={card.id}
                  className="rounded-lg border border-blue-200 bg-blue-50/50 p-3"
                >
                  <p className="text-xs font-bold text-slate-950">
                    {card.name}{' '}
                    <span className="font-normal text-slate-500">· {card.category}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700">{card.tagline}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Primary & Secondary Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          {canRetryForThree && (
            <button
              type="button"
              data-testid="results-retry-btn"
              onClick={onRetry}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry for 3 stars</span>
            </button>
          )}
          <button
            type="button"
            data-testid="results-next-btn"
            onClick={onNextLevel}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            <span>{hasNextLevel ? 'Next level' : 'Back to missions'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
