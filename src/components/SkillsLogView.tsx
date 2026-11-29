import React from 'react';
import { ArrowLeft, CheckCircle2, Circle } from 'lucide-react';
import { MISSIONS, SKILL_CATALOG } from '../missions/registry';
import { SkillEvidence, SkillId, WorldId } from '../types/game';

interface SkillsLogViewProps {
  completedMissions: WorldId[];
  skills: SkillEvidence[];
  onBackHome: () => void;
  onPlayMission: (id: WorldId) => void;
}

export const SkillsLogView: React.FC<SkillsLogViewProps> = ({
  completedMissions,
  skills,
  onBackHome,
  onPlayMission,
}) => {
  const skillOrder: SkillId[] = [
    'setting_goal',
    'describing_constraints',
    'conditional_behavior',
    'testing_output',
    'revising_instruction',
  ];

  const missionTitleMap = Object.fromEntries(
    MISSIONS.map((m) => [m.id, m.worldName])
  );

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#F7F8FA] pb-16">
      <div className="mx-auto max-w-[1040px] px-4 pt-8 sm:px-6">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Mission Board</span>
        </button>

        <header className="mt-4 max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-slate-950">
            Demonstrated Prompting Skills
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Progress is recorded strictly from concrete actions you took in missions—never from prompt length, fancy vocabulary, or an arbitrary prompt score. Mission completion and skill evidence are tracked separately.
          </p>
        </header>

        {/* Demonstrated Skills Evidence */}
        <section className="mt-8 space-y-4">
          {skillOrder.map((skillId) => {
            const def = SKILL_CATALOG[skillId];
            const evidences = skills.filter((s) => s.skillId === skillId);
            const demonstrated = evidences.length > 0;

            return (
              <article
                key={skillId}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {demonstrated ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="mt-0.5 h-5 w-5 shrink-0 text-slate-300"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-950">
                        {def.label}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {def.description}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      demonstrated ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {demonstrated
                      ? `Demonstrated (${evidences.length} record${evidences.length === 1 ? '' : 's'})`
                      : 'Not demonstrated yet'}
                  </span>
                </div>

                {demonstrated && (
                  <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-700">
                    {evidences.map((ev, idx) => (
                      <li key={`${ev.timestamp}-${idx}`}>
                        <strong className="font-semibold text-slate-900">
                          {missionTitleMap[ev.missionId] ?? ev.missionId}:
                        </strong>{' '}
                        {ev.summary}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </section>

        {/* Mission Completion Summary */}
        <section className="mt-10 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-slate-950">
            Mission Completion
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {MISSIONS.map((m) => {
              const done = completedMissions.includes(m.id);
              const locked =
                m.requiresMission && !completedMissions.includes(m.requiresMission);
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {m.worldName}: {m.title}
                    </p>
                    <p className="text-xs text-slate-500">{m.skillTaught}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span
                      className={`text-xs font-semibold ${
                        done
                          ? 'text-emerald-700'
                          : locked
                            ? 'text-slate-400'
                            : 'text-slate-600'
                      }`}
                    >
                      {done ? 'Completed' : locked ? 'Locked' : 'In progress'}
                    </span>
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => onPlayMission(m.id)}
                        className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
};
