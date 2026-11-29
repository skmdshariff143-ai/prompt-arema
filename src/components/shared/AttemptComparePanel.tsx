import React from 'react';
import { diffPrompts } from '../../storage/gameStore';

export interface ComparableAttempt {
  id: string;
  attemptNumber: number;
  prompt: string;
  promptNote?: string | null;
  modeLabel: string;
  understoodSummary: string;
  outcomeSummary: string;
  outcomeSignature: string;
  passed: boolean;
  visualPreview?: React.ReactNode;
}

interface AttemptComparePanelProps {
  attempts: ComparableAttempt[];
  leftId: string;
  rightId: string;
  onSelectLeft: (id: string) => void;
  onSelectRight: (id: string) => void;
  darkSurface?: boolean;
  comparisonSummary?: string | null;
  evidenceDetails?: React.ReactNode;
}

export const AttemptComparePanel: React.FC<AttemptComparePanelProps> = ({
  attempts,
  leftId,
  rightId,
  onSelectLeft,
  onSelectRight,
  darkSurface = false,
  comparisonSummary = null,
  evidenceDetails = null,
}) => {
  if (attempts.length < 2) {
    return (
      <div
        className={`rounded-xl border p-6 text-sm ${
          darkSurface
            ? 'border-slate-800 bg-slate-900/80 text-slate-300'
            : 'border-slate-200 bg-white text-slate-600'
        }`}
      >
        <h3
          className={`font-display text-base font-bold ${
            darkSurface ? 'text-white' : 'text-slate-950'
          }`}
        >
          Compare two attempts side by side
        </h3>
        <p className="mt-2 leading-relaxed">
          Edit your prompt and generate a second attempt to compare exactly what wording changed and what effect it had on the tested outcome.
        </p>
      </div>
    );
  }

  const left = attempts.find((a) => a.id === leftId) ?? attempts[attempts.length - 2];
  const right = attempts.find((a) => a.id === rightId) ?? attempts[attempts.length - 1];
  const diff = diffPrompts(left.prompt, right.prompt);
  const effectChanged = left.outcomeSignature !== right.outcomeSignature;

  const surface = darkSurface
    ? 'border-slate-800 bg-slate-900/90 text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const muted = darkSurface ? 'text-slate-300' : 'text-slate-600';
  const selectClass = darkSurface
    ? 'max-w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100'
    : 'max-w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900';

  return (
    <section className={`min-w-0 rounded-xl border p-4 sm:p-6 ${surface}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-4">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold">
            Side-by-side comparison
          </h3>
          <p className={`text-xs ${muted}`}>
            Inspect the changed instruction and its observed effect.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="sr-only" htmlFor="compare-left">
            First attempt
          </label>
          <select
            id="compare-left"
            value={left.id}
            onChange={(e) => onSelectLeft(e.target.value)}
            className={selectClass}
          >
            {attempts.map((a) => (
              <option key={a.id} value={a.id}>
                Attempt #{a.attemptNumber} ({a.passed ? 'Passed' : 'Needs work'})
              </option>
            ))}
          </select>
          <span className={muted}>vs</span>
          <label className="sr-only" htmlFor="compare-right">
            Second attempt
          </label>
          <select
            id="compare-right"
            value={right.id}
            onChange={(e) => onSelectRight(e.target.value)}
            className={selectClass}
          >
            {attempts.map((a) => (
              <option key={a.id} value={a.id}>
                Attempt #{a.attemptNumber} ({a.passed ? 'Passed' : 'Needs work'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Prompt Diff Block */}
      <div className="mt-4 min-w-0">
        <p className="text-xs font-semibold">
          What changed in your prompt (Attempt #{left.attemptNumber} → Attempt #{right.attemptNumber})
        </p>
        {!diff.changed ? (
          <p className={`mt-1.5 text-xs ${muted}`}>
            No prompt wording changed between Attempt #{left.attemptNumber} and Attempt #{right.attemptNumber}.
          </p>
        ) : (
          <div
            className={`mt-2 flex flex-wrap items-baseline gap-x-1 gap-y-1 rounded-lg border p-3 text-xs leading-relaxed break-words ${
              darkSurface
                ? 'border-slate-800 bg-slate-950/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            {diff.tokens.map((tok, i) => {
              if (tok.kind === 'removed') {
                return (
                  <span
                    key={i}
                    className={`break-words line-through ${
                      darkSurface
                        ? 'bg-rose-950/80 text-rose-300 px-1 rounded-xs'
                        : 'bg-rose-100 text-rose-900 px-1 rounded-xs'
                    }`}
                  >
                    {tok.text}
                  </span>
                );
              }
              if (tok.kind === 'added') {
                return (
                  <span
                    key={i}
                    className={`break-words font-semibold ${
                      darkSurface
                        ? 'bg-emerald-950/80 text-emerald-300 px-1 rounded-xs'
                        : 'bg-emerald-100 text-emerald-900 px-1 rounded-xs'
                    }`}
                  >
                    {tok.text}
                  </span>
                );
              }
              return (
                <span key={i} className="break-words">
                  {tok.text}
                </span>
              );
            })}
          </div>
        )}

        <p className={`mt-2.5 text-xs font-medium leading-relaxed ${muted}`}>
          <strong className={darkSurface ? 'text-slate-100' : 'text-slate-900'}>
            Observed effect:
          </strong>{' '}
          {comparisonSummary
            ? comparisonSummary
            : effectChanged
              ? `Behavior changed — Attempt #${left.attemptNumber}: ${left.outcomeSummary} → Attempt #${right.attemptNumber}: ${right.outcomeSummary}`
              : `No behavioral change observed between Attempt #${left.attemptNumber} and Attempt #${right.attemptNumber}.`}
        </p>

        {evidenceDetails && <div className="mt-3">{evidenceDetails}</div>}
      </div>

      {/* Side-by-side columns */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {[left, right].map((item) => (
          <div
            key={item.id}
            className={`min-w-0 rounded-lg border p-4 ${
              darkSurface
                ? 'border-slate-800 bg-slate-950/60'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">
                Attempt #{item.attemptNumber} · {item.modeLabel}
              </span>
              <span
                className={`font-semibold ${
                  item.passed
                    ? darkSurface
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                    : darkSurface
                      ? 'text-amber-400'
                      : 'text-amber-700'
                }`}
              >
                {item.passed ? 'Met criteria' : 'Needs revision'}
              </span>
            </div>

            {item.visualPreview && <div className="mt-3">{item.visualPreview}</div>}

            <div className="mt-3 space-y-2.5 text-xs break-words">
              <div>
                <p className="font-semibold opacity-80">Original prompt</p>
                <p
                  className={`mt-0.5 rounded-md border px-2.5 py-2 leading-relaxed ${
                    darkSurface
                      ? 'border-slate-800 bg-slate-900 text-slate-200'
                      : 'border-slate-200/80 bg-white text-slate-800'
                  }`}
                >
                  “{item.prompt}”
                </p>
                {item.promptNote && (
                  <p className={`mt-1 text-[11px] font-medium ${muted}`}>
                    {item.promptNote}
                  </p>
                )}
              </div>
              <div>
                <p className="font-semibold opacity-80">What the AI understood</p>
                <p className={`mt-0.5 leading-relaxed ${muted}`}>
                  {item.understoodSummary}
                </p>
              </div>
              <div>
                <p className="font-semibold opacity-80">Observed result</p>
                <p className={`mt-0.5 leading-relaxed ${muted}`}>
                  {item.outcomeSummary}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
