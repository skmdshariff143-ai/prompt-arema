import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { GenerationMode, MissionDefinition } from '../../types/game';

interface MissionBriefPanelProps {
  mission: MissionDefinition;
  prompt: string;
  onPromptChange: (value: string) => void;
  mode: GenerationMode;
  onModeChange: (mode: GenerationMode) => void;
  isSubmitting: boolean;
  submitLabel: string;
  onSubmit: (overrideMode?: GenerationMode) => void;
  errorState: { message: string; code?: string } | null;
  onClearError: () => void;
  darkSurface?: boolean;
  accentButtonClass?: string;
  extraMaterials?: React.ReactNode;
  hideBriefSection?: boolean;
  hidePromptSection?: boolean;
}

export const MissionBriefPanel: React.FC<MissionBriefPanelProps> = ({
  mission,
  prompt,
  onPromptChange,
  mode,
  onModeChange,
  isSubmitting,
  submitLabel,
  onSubmit,
  errorState,
  onClearError,
  darkSurface = false,
  accentButtonClass = 'bg-blue-700 hover:bg-blue-800 text-white',
  extraMaterials,
  hideBriefSection = false,
  hidePromptSection = false,
}) => {
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const [showDemoGuide, setShowDemoGuide] = useState(false);

  const surfaceClass = darkSurface
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  const mutedText = darkSurface ? 'text-slate-300' : 'text-slate-600';
  const subtleText = darkSurface ? 'text-slate-400' : 'text-slate-500';
  const dividerClass = darkSurface ? 'border-slate-800' : 'border-slate-200';

  const revealNextHint = () => {
    setHintLevel((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3));
  };

  return (
    <div className="space-y-6">
      {!hideBriefSection && (
        <section className={`rounded-xl border p-5 sm:p-6 ${surfaceClass}`}>
          <p className={`text-xs font-medium ${subtleText}`}>
            {mission.worldName} · Skill: {mission.skillTaught}
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight">
            {mission.title}
          </h1>
          <p className={`mt-3 text-sm leading-relaxed ${mutedText}`}>
            {mission.brief}
          </p>

          <div className={`mt-5 border-t pt-4 ${dividerClass}`}>
            <h2 className="text-sm font-semibold">Success criteria</h2>
            <ul className={`mt-2 space-y-1.5 text-sm ${mutedText}`}>
              {mission.successCriteria.map((criterion, idx) => (
                <li key={criterion} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold tabular-nums mt-0.5 opacity-70">
                    {idx + 1}.
                  </span>
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`mt-4 border-t pt-4 ${dividerClass}`}>
            <h2 className="text-sm font-semibold">Rules and limits</h2>
            <ul className={`mt-1.5 space-y-1 text-xs leading-relaxed ${subtleText}`}>
              {mission.limits.map((limit) => (
                <li key={limit}>• {limit}</li>
              ))}
            </ul>
          </div>

          {extraMaterials && (
            <div className={`mt-4 border-t pt-4 ${dividerClass}`}>
              {extraMaterials}
            </div>
          )}
        </section>
      )}

      {!hidePromptSection && (
        <section className={`rounded-xl border p-5 sm:p-6 ${surfaceClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold">Your prompt</h2>
              <p className={`text-xs ${subtleText}`}>
                Mode:{' '}
                <strong className={darkSurface ? 'text-slate-100' : 'text-slate-900'}>
                  {mode === 'live-ai' ? 'Live AI (Server)' : 'Demo Mode (Local)'}
                </strong>
              </p>
            </div>

            <div
              className={`inline-flex rounded-lg p-1 ${
                darkSurface ? 'bg-slate-800' : 'bg-slate-100'
              }`}
              role="group"
              aria-label="Execution mode"
            >
              <button
                type="button"
                onClick={() => {
                  onClearError();
                  onModeChange('live-ai');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'live-ai'
                    ? darkSurface
                      ? 'bg-slate-950 text-white'
                      : 'bg-white text-slate-950 shadow-xs'
                    : darkSurface
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live AI
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearError();
                  onModeChange('demo');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'demo'
                    ? darkSurface
                      ? 'bg-slate-950 text-white'
                      : 'bg-white text-slate-950 shadow-xs'
                    : darkSurface
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demo Mode
              </button>
            </div>
          </div>

          {mode === 'demo' && (
            <div
              className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                darkSurface
                  ? 'border-amber-500/30 bg-amber-950/30 text-amber-100'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span>
                  Demo Mode active — runs locally using explicit supported instructions.
                </span>
                <button
                  type="button"
                  onClick={() => setShowDemoGuide((v) => !v)}
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
                >
                  <span>{showDemoGuide ? 'Hide rules' : 'Supported instructions'}</span>
                  {showDemoGuide ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {showDemoGuide && (
                <ul className="mt-2 space-y-1 opacity-90">
                  {mission.demoSupportedInstructions.map((line) => (
                    <li key={line}>• {line}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <label htmlFor={`prompt-input-${mission.id}`} className="sr-only">
            Write your prompt for {mission.title}
          </label>
          <textarea
            id={`prompt-input-${mission.id}`}
            rows={5}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="Write plain English instructions for what the AI should create..."
            className={`mt-3 w-full rounded-lg border p-3.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              darkSurface
                ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500'
                : 'border-slate-300 bg-slate-50/70 text-slate-950 placeholder:text-slate-400'
            }`}
          />

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => onPromptChange(mission.starterPrompt)}
                className={`font-semibold underline underline-offset-4 cursor-pointer ${
                  darkSurface
                    ? 'text-amber-300 hover:text-amber-200'
                    : 'text-blue-700 hover:text-blue-900'
                }`}
              >
                {mission.starterLabel}
              </button>
              {prompt.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => onPromptChange('')}
                  className={`inline-flex items-center gap-1 cursor-pointer ${subtleText} hover:underline`}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isSubmitting || prompt.trim().length === 0}
              onClick={() => onSubmit()}
              className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${accentButtonClass}`}
            >
              {isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{isSubmitting ? 'Working...' : submitLabel}</span>
            </button>
          </div>

          {/* Live AI Error Recovery Path */}
          {errorState && (
            <div
              role="alert"
              className={`mt-4 rounded-lg border p-4 text-sm ${
                darkSurface
                  ? 'border-rose-500/40 bg-rose-950/40 text-rose-100'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p className="font-semibold">Live AI request did not finish</p>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    {errorState.message}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearError();
                        onSubmit('live-ai');
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        darkSurface
                          ? 'bg-slate-800 text-white hover:bg-slate-700'
                          : 'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Retry Live AI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearError();
                        onModeChange('demo');
                        onSubmit('demo');
                      }}
                      className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                    >
                      Run in Demo Mode instead
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Three-Level Progressive Hints */}
          <div className={`mt-5 border-t pt-4 ${dividerClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <HelpCircle className="h-4 w-4 opacity-75" aria-hidden="true" />
                <span>Progressive hints ({hintLevel} of 3 shown)</span>
              </div>
              <div className="flex items-center gap-3">
                {hintLevel > 0 && (
                  <button
                    type="button"
                    onClick={() => setHintLevel(0)}
                    className={`text-xs ${subtleText} hover:underline cursor-pointer`}
                  >
                    Hide hints
                  </button>
                )}
                {hintLevel < 3 && (
                  <button
                    type="button"
                    onClick={revealNextHint}
                    className={`text-xs font-semibold underline underline-offset-4 cursor-pointer ${
                      darkSurface ? 'text-sky-300' : 'text-blue-700'
                    }`}
                  >
                    {hintLevel === 0
                      ? 'Hint 1: What to look for'
                      : hintLevel === 1
                        ? 'Hint 2: Guiding question'
                        : 'Hint 3: Sample instruction'}
                  </button>
                )}
              </div>
            </div>

            {hintLevel >= 1 && (
              <div className={`mt-3 space-y-2.5 text-xs leading-relaxed ${mutedText}`}>
                <div>
                  <span className="font-semibold">1. Observation: </span>
                  {mission.hints.observation}
                </div>
                {hintLevel >= 2 && (
                  <div>
                    <span className="font-semibold">2. Guiding question: </span>
                    {mission.hints.guidingQuestion}
                  </div>
                )}
                {hintLevel >= 3 && (
                  <div
                    className={`rounded-lg border p-3 ${
                      darkSurface
                        ? 'border-slate-700 bg-slate-950/70'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <p className="font-semibold">3. Sample instruction:</p>
                    <p className="mt-1 italic">{mission.hints.sampleInstruction}</p>
                    <button
                      type="button"
                      onClick={() => onPromptChange(mission.hints.sampleInstruction)}
                      className={`mt-2 font-semibold underline underline-offset-4 cursor-pointer ${
                        darkSurface ? 'text-sky-300' : 'text-blue-700'
                      }`}
                    >
                      Copy sample into prompt box
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
