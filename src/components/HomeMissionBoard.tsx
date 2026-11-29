import React, { useState } from 'react';
import { ArrowRight, BookOpen, Box, CheckCircle2, Flame, Lock, Star } from 'lucide-react';
import { MISSIONS } from '../missions/registry';
import { MissionDefinition, SkillEvidence, WorldId } from '../types/game';
import type { ForgeProgressionState, PublicLevelDefinition } from '../types/levels';
import {
  CompletionStreakSummary,
  WorldProgressSummary,
} from '../utils/missionProgress';

interface HomeMissionBoardProps {
  completedMissions: WorldId[];
  skills: SkillEvidence[];
  worldProgress: Record<WorldId, WorldProgressSummary>;
  completionStreak: CompletionStreakSummary;
  progression: ForgeProgressionState;
  featuredForgeLevel: PublicLevelDefinition;
  onPlayForgeLevel: (levelId: string) => void;
  onPlayMission: (id: WorldId) => void;
  onPlayArena3d: () => void;
  onOpenSkills: () => void;
}

const WorldProgressBar: React.FC<{
  worldName: string;
  progress: WorldProgressSummary;
}> = ({ worldName, progress }) => {
  const statusColorClass =
    progress.percent === 100
      ? 'text-emerald-700'
      : progress.percent > 0
        ? 'text-blue-700'
        : 'text-slate-500';

  const barFillClass =
    progress.percent === 100
      ? 'fill-emerald-600'
      : progress.percent > 0
        ? 'fill-blue-600'
        : 'fill-slate-300';

  return (
    <div className="mt-4" data-testid={`world-progress-block-${progress.worldId}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className="font-medium text-slate-700 tabular-nums"
          data-testid={`world-progress-label-${progress.worldId}`}
        >
          {progress.label}
        </span>
        <span className={`font-semibold tabular-nums whitespace-nowrap ${statusColorClass}`}>
          {progress.statusText}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${worldName} attempt progress`}
        aria-valuenow={progress.completedAttempts}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, progress.totalAttempts)}
        aria-valuetext={progress.label}
        data-testid={`world-progress-bar-${progress.worldId}`}
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"
      >
        <svg className="block h-full w-full" preserveAspectRatio="none" aria-hidden="true">
          <rect
            x="0"
            y="0"
            width={`${progress.percent}%`}
            height="100%"
            rx="4"
            className={barFillClass}
          />
        </svg>
      </div>
    </div>
  );
};

const MissionImage: React.FC<{ mission: MissionDefinition; eager?: boolean }> = ({
  mission,
  eager = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex aspect-4/3 w-full items-center justify-center bg-slate-100 p-6 text-center">
        <div>
          <p className="font-display text-base font-bold text-slate-800">
            {mission.worldName}
          </p>
          <p className="mt-1 text-xs text-slate-600">{mission.title}</p>
        </div>
      </div>
    );
  }

  return (
    <img
      src={mission.imageUrl}
      alt={mission.imageAlt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="aspect-4/3 w-full object-cover"
    />
  );
};

export const HomeMissionBoard: React.FC<HomeMissionBoardProps> = ({
  completedMissions,
  skills,
  worldProgress,
  completionStreak,
  progression,
  featuredForgeLevel,
  onPlayForgeLevel,
  onPlayMission,
  onPlayArena3d,
  onOpenSkills,
}) => {
  const mainWorlds = MISSIONS.filter((m) => m.id !== 'graduation');
  const graduationMission = MISSIONS.find((m) => m.id === 'graduation')!;
  const graduationUnlocked = completedMissions.includes('builder');
  const graduationProgress = worldProgress.graduation;
  const featuredProgress = progression.levelProgress[featuredForgeLevel.id];

  const uniqueSkillsCount = new Set(skills.map((s) => s.skillId)).size;
  const streakSlots = Array.from({ length: completionStreak.maxSlots }, (_, idx) => ({
    index: idx,
    entry: completionStreak.entries[idx] ?? null,
  }));

  const latestWin =
    completionStreak.entries.length > 0
      ? completionStreak.entries[completionStreak.entries.length - 1]
      : null;

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#F7F8FA] pb-16">
      <div className="mx-auto max-w-[1240px] px-4 pt-8 sm:px-6 sm:pt-12">
        {/* Compact Hero Header + Completion Streak Tracker */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-blue-700">
              Interactive AI Prompt Workshop · No account required
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl text-balance">
              Write a prompt. Test what it builds. Make it better.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Practice giving clear instructions across software building, visual design, strategy simulations, data analysis, and source-grounded research. Every attempt shows what the AI understood, what happened under real testing, and what to refine next.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Missions completed:{' '}
                <strong className="text-slate-950">
                  {completedMissions.length} of {MISSIONS.length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Skills demonstrated:{' '}
                <strong className="text-slate-950">{uniqueSkillsCount} of 5</strong>
              </span>
              {uniqueSkillsCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenSkills}
                    className="font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 cursor-pointer"
                  >
                    Inspect skill evidence
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Completion Streak Indicator (Last 5 Successful Missions) */}
          <aside
            aria-labelledby="completion-streak-heading"
            data-testid="completion-streak-panel"
            className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Flame
                  className={`h-4 w-4 shrink-0 ${
                    completionStreak.isFullStreak
                      ? 'text-amber-600'
                      : completionStreak.count > 0
                        ? 'text-emerald-600'
                        : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <h2
                  id="completion-streak-heading"
                  className="font-display text-sm font-bold text-slate-950"
                >
                  Completion Streak
                </h2>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                  completionStreak.isFullStreak
                    ? 'text-amber-700'
                    : completionStreak.count > 0
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
                data-testid="completion-streak-count"
              >
                {completionStreak.count} of {completionStreak.maxSlots}
                {completionStreak.isFullStreak ? ' · Full streak' : ''}
              </span>
            </div>

            <ol
              aria-label="Last 5 successful missions"
              className="mt-3.5 grid grid-cols-5 gap-2"
            >
              {streakSlots.map(({ index, entry }) => {
                const isFilled = Boolean(entry);
                const barClass = !isFilled
                  ? 'bg-slate-200'
                  : completionStreak.isFullStreak
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';

                return (
                  <li
                    key={entry ? entry.id : `empty-slot-${index + 1}`}
                    data-testid={`streak-slot-${index + 1}`}
                    data-filled={isFilled ? 'true' : 'false'}
                    title={entry ? entry.detail : `Slot ${index + 1}: Not completed yet`}
                    className="min-w-0"
                  >
                    <div className={`h-2 w-full rounded-full ${barClass}`} />
                    <div className="mt-1.5 flex items-center gap-1 min-w-0">
                      {isFilled && entry ? (
                        <>
                          <CheckCircle2
                            className={`h-3 w-3 shrink-0 ${
                              completionStreak.isFullStreak
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[11px] font-semibold text-slate-800">
                            {entry.shortName}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                          #{index + 1}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600">
              {completionStreak.count === 0 ? (
                'Based on your last 5 successful missions. Complete any world to light up slot #1.'
              ) : completionStreak.isFullStreak && latestWin ? (
                <>
                  Last 5 wins achieved · Latest:{' '}
                  <strong className="font-semibold text-slate-900">{latestWin.worldName}</strong>
                  {completionStreak.totalSuccesses > completionStreak.maxSlots
                    ? ` · ${completionStreak.totalSuccesses} total wins`
                    : ''}
                  .
                </>
              ) : (
                <>
                  {completionStreak.count} of {completionStreak.maxSlots} recent wins logged ·{' '}
                  {completionStreak.maxSlots - completionStreak.count} more to reach a 5-mission
                  streak.
                </>
              )}
            </p>
          </aside>
        </section>

        {/* Prompt Arena v2 · Prompt Forge Sample Level (W1-L1) */}
        <section aria-labelledby="forge-foundation-heading" className="mt-10">
          <div className="rounded-xl border border-blue-200 bg-white p-6">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8 space-y-2">
                <p className="text-xs font-semibold text-blue-700 tabular-nums">
                  Prompt Forge · {featuredForgeLevel.worldId} Level {featuredForgeLevel.order} · Academy Level {progression.level} ({progression.xp} XP) · {progression.unlockedTechniqueCards.length} Technique Cards
                </p>
                <h2
                  id="forge-foundation-heading"
                  className="font-display text-xl sm:text-2xl font-bold text-slate-950"
                >
                  {featuredForgeLevel.title}
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 max-w-2xl">
                  {featuredForgeLevel.story}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        className={`h-3.5 w-3.5 ${
                          n <= (featuredProgress?.bestStars ?? 0)
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                    <span className="ml-1">
                      {featuredProgress
                        ? `Best ${featuredProgress.bestScore}/100 · ${featuredProgress.attemptsCount} attempt${featuredProgress.attemptsCount === 1 ? '' : 's'}`
                        : 'Not attempted yet'}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    <span>Par {featuredForgeLevel.parTokens} tokens</span>
                  </span>
                </div>
              </div>
              <div className="flex items-center lg:justify-end lg:col-span-4">
                <button
                  type="button"
                  data-testid="launch-forge-w1l1-btn"
                  onClick={() => onPlayForgeLevel(featuredForgeLevel.id)}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <span>
                    {featuredProgress ? 'Continue W1-L1' : 'Play W1-L1'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Five Core Illustrated Worlds */}
        <section aria-labelledby="worlds-heading" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="worlds-heading" className="font-display text-xl font-bold text-slate-950">
              Choose a world to play
            </h2>
            <p className="text-xs text-slate-500">
              Builder Lab is recommended first, or jump straight into any world.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {mainWorlds.map((mission, idx) => {
              const isDone = completedMissions.includes(mission.id);
              const progress = worldProgress[mission.id];
              const ctaClass = mission.recommendedFirst
                ? 'bg-blue-700 text-white hover:bg-blue-800'
                : 'bg-slate-900 text-white hover:bg-slate-800';

              return (
                <article
                  key={mission.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="overflow-hidden border-b border-slate-200 bg-slate-100">
                    <MissionImage mission={mission} eager={idx < 3} />
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium">
                        {mission.worldName}
                        {mission.recommendedFirst ? ' · Recommended first' : ''}
                      </span>
                      {isDone && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 whitespace-nowrap">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Completed</span>
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-lg font-bold leading-snug text-slate-950">
                      {mission.title}
                    </h3>

                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {mission.skillTaught}.
                    </p>

                    <div className="mt-auto pt-2">
                      <WorldProgressBar worldName={mission.worldName} progress={progress} />

                      <button
                        type="button"
                        onClick={() => onPlayMission(mission.id)}
                        className={`mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${ctaClass}`}
                      >
                        <span>{isDone ? 'Play again' : 'Play'}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Interactive 3D Game Showcase: Crystal Bastion 3D */}
        <section aria-labelledby="arena3d-heading" className="mt-10">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0F172A] text-slate-100 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
              <div className="p-6 sm:p-7 lg:col-span-8">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Interactive Three.js 3D Arena · Real-Time Defense</span>
                </div>
                <h2
                  id="arena3d-heading"
                  className="mt-2 font-display text-2xl font-bold text-white"
                >
                  Crystal Bastion 3D
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300 max-w-2xl">
                  Take direct control of the Guardian in a live 3D twilight courtyard. Dodge telegraphed strikes, unleash Frost Pulse waves across 4 escalating assaults, switch camera angles, and compete on the Top Defenders leaderboard.
                </p>
              </div>
              <div className="flex items-center justify-start lg:justify-end p-6 pt-0 lg:pt-6 lg:col-span-4">
                <button
                  type="button"
                  onClick={onPlayArena3d}
                  data-testid="launch-arena3d-btn"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 px-6 py-3 text-sm font-bold text-slate-950 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Play Crystal Bastion 3D</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Graduation Challenge (Unlocks after Builder Lab) */}
        <section aria-labelledby="graduation-heading" className="mt-10">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="grid grid-cols-1 lg:grid-cols-12 lg:items-stretch">
              <div className="overflow-hidden border-b border-slate-200 bg-slate-100 lg:col-span-4 lg:border-b-0 lg:border-r">
                <MissionImage mission={graduationMission} />
              </div>

              <div className="flex flex-col justify-between p-6 lg:col-span-8">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium">
                      {graduationMission.worldName} · Skill transfer challenge
                    </span>
                    {completedMissions.includes('graduation') ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Completed</span>
                      </span>
                    ) : !graduationUnlocked ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Complete Builder Lab to unlock</span>
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-700">Unlocked</span>
                    )}
                  </div>

                  <h2
                    id="graduation-heading"
                    className="mt-2 font-display text-xl font-bold text-slate-950"
                  >
                    {graduationMission.title}
                  </h2>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {graduationMission.brief}
                  </p>

                  <div className="max-w-md">
                    <WorldProgressBar
                      worldName={graduationMission.worldName}
                      progress={graduationProgress}
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
                  <p className="text-xs text-slate-500">
                    Skill tested: {graduationMission.skillTaught}
                  </p>
                  {graduationUnlocked ? (
                    <button
                      type="button"
                      onClick={() => onPlayMission('graduation')}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                    >
                      <span>
                        {completedMissions.includes('graduation')
                          ? 'Replay challenge'
                          : 'Play challenge'}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPlayMission('builder')}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <span>Start Builder Lab to unlock</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};

