import React, { useState } from 'react';
import { ArrowRight, Box, CheckCircle2, Lock } from 'lucide-react';
import { MISSIONS } from '../missions/registry';
import { MissionDefinition, SkillEvidence, WorldId } from '../types/game';

interface HomeMissionBoardProps {
  completedMissions: WorldId[];
  skills: SkillEvidence[];
  onPlayMission: (id: WorldId) => void;
  onPlayArena3d: () => void;
  onOpenSkills: () => void;
}

const MissionImage: React.FC<{ mission: MissionDefinition }> = ({ mission }) => {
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
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="aspect-4/3 w-full object-cover"
    />
  );
};

export const HomeMissionBoard: React.FC<HomeMissionBoardProps> = ({
  completedMissions,
  skills,
  onPlayMission,
  onPlayArena3d,
  onOpenSkills,
}) => {
  const mainWorlds = MISSIONS.filter((m) => m.id !== 'graduation');
  const graduationMission = MISSIONS.find((m) => m.id === 'graduation')!;
  const graduationUnlocked = completedMissions.includes('builder');

  const uniqueSkillsCount = new Set(skills.map((s) => s.skillId)).size;

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#F7F8FA] pb-16">
      <div className="mx-auto max-w-[1240px] px-4 pt-8 sm:px-6 sm:pt-12">
        {/* Compact Hero Header */}
        <section className="max-w-3xl">
          <p className="text-xs font-semibold text-blue-700">
            Interactive AI Prompt Workshop · No account required
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            Write a prompt. Test what it builds. Make it better.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Practice giving clear instructions across software building, visual design, strategy simulations, data analysis, and source-grounded research. Every attempt shows what the AI understood, what happened under real testing, and what to refine next.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="tabular-nums">
              Missions completed: <strong className="text-slate-950">{completedMissions.length} of {MISSIONS.length}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Skills demonstrated: <strong className="text-slate-950">{uniqueSkillsCount} of 5</strong>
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
            {mainWorlds.map((mission) => {
              const isDone = completedMissions.includes(mission.id);
              const ctaClass = mission.recommendedFirst
                ? 'bg-blue-700 text-white hover:bg-blue-800'
                : 'bg-slate-900 text-white hover:bg-slate-800';

              return (
                <article
                  key={mission.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="overflow-hidden border-b border-slate-200 bg-slate-100">
                    <MissionImage mission={mission} />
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

                    <div className="mt-auto pt-5">
                      <button
                        type="button"
                        onClick={() => onPlayMission(mission.id)}
                        className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${ctaClass}`}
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
