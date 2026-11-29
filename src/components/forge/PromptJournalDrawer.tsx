import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Copy, Minus, Star, X } from 'lucide-react';
import { diffPrompts } from '../../storage/gameStore';
import type { AttemptResult } from '../../types/levels';

interface PromptJournalDrawerProps {
  open: boolean;
  levelTitle: string;
  attempts: AttemptResult[];
  onClose: () => void;
  onLoadPrompt: (promptText: string) => void;
}

export const PromptJournalDrawer: React.FC<PromptJournalDrawerProps> = ({
  open,
  levelTitle,
  attempts,
  onClose,
  onLoadPrompt,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(Math.max(0, attempts.length - 1));

  useEffect(() => {
    if (open) {
      setSelectedIndex(Math.max(0, attempts.length - 1));
    }
  }, [open, attempts.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const current = attempts[selectedIndex] ?? null;
  const previous = selectedIndex > 0 ? attempts[selectedIndex - 1] : null;
  const diff = current && previous ? diffPrompts(previous.prompt, current.prompt) : null;
  const scoreDelta = current && previous ? current.totalScore - previous.totalScore : null;
  const tokenDelta = current && previous ? current.tokenCount - previous.tokenCount : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-journal-title"
      data-testid="prompt-journal-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white text-slate-900 shadow-2xl border-l border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2
              id="prompt-journal-title"
              className="font-display text-lg font-bold text-slate-950 truncate"
            >
              Prompt Journal
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {levelTitle} · {attempts.length} saved attempt{attempts.length === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Prompt Journal"
            data-testid="close-journal-btn"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {attempts.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8 text-center">
            <div className="max-w-sm space-y-2">
              <p className="font-display text-base font-semibold text-slate-900">
                No attempts recorded yet
              </p>
              <p className="text-sm text-slate-600">
                Run your first prompt to start tracking edits, word-level diffs, and score changes.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Attempt Selector Strip */}
            <section aria-label="Attempts list">
              <p className="text-xs font-semibold text-slate-700 mb-2.5">
                Select an attempt to inspect or compare against its predecessor
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {attempts.map((att, idx) => {
                  const isSelected = idx === selectedIndex;
                  return (
                    <button
                      key={att.attemptId}
                      type="button"
                      data-testid={`journal-attempt-${idx + 1}`}
                      onClick={() => setSelectedIndex(idx)}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/60 text-slate-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-950 tabular-nums">
                          Attempt #{idx + 1} · {att.totalScore}/100
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                          {att.mode === 'demo'
                            ? 'Demo Mode'
                            : att.mode === 'cached'
                              ? 'Live AI (Cached)'
                              : 'Live AI'}{' '}
                          · {att.tokenCount} tok
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0" aria-label={`${att.stars} of 3 stars`}>
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${
                              n <= att.stars
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-300'
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {current && (
              <>
                {/* Score Delta & Actions */}
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-900 tabular-nums">
                        Attempt #{selectedIndex + 1}
                        {previous ? ` compared to Attempt #${selectedIndex}` : ' (First attempt)'}
                      </p>
                      {scoreDelta !== null ? (
                        <div
                          data-testid="journal-score-delta"
                          className="flex flex-wrap items-center gap-3 text-xs tabular-nums"
                        >
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              scoreDelta > 0
                                ? 'text-emerald-700'
                                : scoreDelta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {scoreDelta > 0 ? (
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : scoreDelta < 0 ? (
                              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              Score {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} pts (
                              {previous?.totalScore} → {current.totalScore})
                            </span>
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="text-slate-600">
                            Tokens {tokenDelta !== null && tokenDelta > 0 ? `+${tokenDelta}` : tokenDelta}{' '}
                            ({previous?.tokenCount} → {current.tokenCount})
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">
                          Run a revised prompt next to view word-by-word changes and score delta.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onLoadPrompt(current.prompt);
                        onClose();
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Load into editor</span>
                    </button>
                  </div>
                </section>

                {/* Word-Level Diff View */}
                {previous && diff ? (
                  <section aria-labelledby="journal-diff-heading" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3
                        id="journal-diff-heading"
                        className="font-display text-sm font-bold text-slate-950"
                      >
                        Word-level prompt diff (Attempt #{selectedIndex} → #{selectedIndex + 1})
                      </h3>
                      <div className="flex items-center gap-3 text-[11px] text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-200 border border-rose-300" />
                          <span>Removed</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-200 border border-emerald-300" />
                          <span>Added</span>
                        </span>
                      </div>
                    </div>

                    <div
                      data-testid="journal-word-diff"
                      className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed"
                    >
                      {!diff.changed ? (
                        <p className="text-xs text-slate-500">
                          Prompt text is identical to Attempt #{selectedIndex}.
                        </p>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">
                          {diff.tokens.map((tok, i) => {
                            if (tok.kind === 'added') {
                              return (
                                <ins
                                  key={i}
                                  className="mr-1 rounded-xs bg-emerald-100 px-1 py-0.5 text-emerald-950 no-underline"
                                >
                                  {tok.text}
                                </ins>
                              );
                            }
                            if (tok.kind === 'removed') {
                              return (
                                <del
                                  key={i}
                                  className="mr-1 rounded-xs bg-rose-100 px-1 py-0.5 text-rose-900 line-through"
                                >
                                  {tok.text}
                                </del>
                              );
                            }
                            return (
                              <span key={i} className="mr-1 text-slate-800">
                                {tok.text}
                              </span>
                            );
                          })}
                        </p>
                      )}
                    </div>

                    {/* Side-by-Side Comparison */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                        <p className="text-xs font-semibold text-slate-700 tabular-nums">
                          Attempt #{selectedIndex} · {previous.totalScore}/100
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
                          {previous.prompt}
                        </p>
                      </div>
                      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5">
                        <p className="text-xs font-semibold text-slate-900 tabular-nums">
                          Attempt #{selectedIndex + 1} · {current.totalScore}/100
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                          {current.prompt}
                        </p>
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-semibold text-slate-700">Prompt submitted</p>
                    <p className="mt-2 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                      {current.prompt}
                    </p>
                  </section>
                )}

                {/* Raw Output Snapshot */}
                <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-xs font-semibold text-slate-700">Model output recorded</p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                    {current.rawOutput}
                  </p>
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
