import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  History,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  ApiRequestError,
  requestForgeJudge,
  requestForgeRun,
  requestForgeTokens,
} from '../../api/client';
import { getTechniqueCard } from '../../levels/techniques';
import type { GenerationMode } from '../../types/game';
import type {
  AttemptResult,
  ForgeOutcomeDelta,
  PublicLevelDefinition,
} from '../../types/levels';
import { ForgeResultsModal } from './ForgeResultsModal';
import { PromptJournalDrawer } from './PromptJournalDrawer';

interface ForgeLoopProps {
  level: PublicLevelDefinition;
  draft: string;
  onDraftChange: (text: string) => void;
  attempts: AttemptResult[];
  hintsUsed: number;
  onRevealHint: (newHintCount: number) => void;
  onRecordAttempt: (attempt: AttemptResult) => ForgeOutcomeDelta;
  unlockedTechniqueCards: string[];
  totalXp: number;
  academyLevel: number;
  mode: GenerationMode;
  onModeChange: (next: GenerationMode) => void;
  textModel: string;
  reducedMotion: boolean;
  hasNextLevel: boolean;
  onNextLevel: () => void;
  onBack: () => void;
}

type MobileTab = 'brief' | 'prompt' | 'results';

const HINT_TIER_LABELS: [string, string, string] = [
  'Hint 1 · Observation',
  'Hint 2 · Guiding question',
  'Hint 3 · Sample instruction',
];

function getStarCapForHintCount(count: number): 1 | 2 | 3 {
  if (count >= 3) return 1;
  if (count >= 1) return 2;
  return 3;
}

function estimateClientTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).length;
  const charEst = Math.ceil(trimmed.length / 4);
  const wordEst = Math.ceil(words * 1.3);
  return Math.max(1, Math.round((charEst + wordEst) / 2));
}

export const ForgeLoop: React.FC<ForgeLoopProps> = ({
  level,
  draft,
  onDraftChange,
  attempts,
  hintsUsed,
  onRevealHint,
  onRecordAttempt,
  unlockedTechniqueCards,
  totalXp,
  academyLevel,
  mode,
  onModeChange,
  textModel,
  reducedMotion,
  hasNextLevel,
  onNextLevel,
  onBack,
}) => {
  const [mobileTab, setMobileTab] = useState<MobileTab>('prompt');
  const [selectedTechniqueId, setSelectedTechniqueId] = useState<string | null>(null);
  const [pendingHintTier, setPendingHintTier] = useState<number | null>(null);
  const [hintsExpanded, setHintsExpanded] = useState<boolean>(false);
  const [journalOpen, setJournalOpen] = useState<boolean>(false);

  const [tokenCount, setTokenCount] = useState<number>(() => estimateClientTokens(draft));
  const [tokenExact, setTokenExact] = useState<boolean>(false);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [runPhase, setRunPhase] = useState<'idle' | 'running' | 'judging'>('idle');
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);

  const [latestAttempt, setLatestAttempt] = useState<AttemptResult | null>(
    attempts[attempts.length - 1] ?? null
  );
  const [latestDelta, setLatestDelta] = useState<ForgeOutcomeDelta | null>(null);
  const [resultsOpen, setResultsOpen] = useState<boolean>(false);
  const [starAnimKey, setStarAnimKey] = useState<number>(0);

  const tokenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLatestAttempt(attempts[attempts.length - 1] ?? null);
  }, [level.id, attempts]);

  // Live token counter vs par: immediate client estimate + debounced server countTokens sync
  useEffect(() => {
    const immediate = estimateClientTokens(draft);
    setTokenCount(immediate);
    setTokenExact(false);

    if (tokenTimerRef.current) {
      window.clearTimeout(tokenTimerRef.current);
    }

    const trimmed = draft.trim();
    if (!trimmed) {
      setTokenCount(0);
      setTokenExact(true);
      return;
    }

    tokenTimerRef.current = window.setTimeout(() => {
      requestForgeTokens({
        text: trimmed,
        model: textModel,
        mode: mode === 'live-ai' ? 'live' : 'demo',
      })
        .then((res) => {
          setTokenCount(res.tokenCount);
          setTokenExact(res.exact);
        })
        .catch(() => {
          // Keep instant local estimate quietly
        });
    }, 450);

    return () => {
      if (tokenTimerRef.current) {
        window.clearTimeout(tokenTimerRef.current);
      }
    };
  }, [draft, textModel, mode]);

  const activeTechnique = useMemo(
    () => (selectedTechniqueId ? getTechniqueCard(selectedTechniqueId) ?? null : null),
    [selectedTechniqueId]
  );

  const currentStarCap = getStarCapForHintCount(hintsUsed);
  const parRatio = level.parTokens > 0 ? tokenCount / level.parTokens : 0;
  const parStatus =
    tokenCount === 0
      ? 'Empty'
      : parRatio <= 1
        ? 'Within par'
        : parRatio <= 1.25
          ? 'Slightly over par'
          : 'Over par';

  const handleRunAndJudge = async (overrideMode?: GenerationMode) => {
    const trimmed = draft.trim();
    if (!trimmed || isRunning) return;

    const effectiveMode = overrideMode ?? mode;
    const apiMode: 'live' | 'demo' = effectiveMode === 'live-ai' ? 'live' : 'demo';

    setIsRunning(true);
    setRunPhase('running');
    setErrorState(null);

    try {
      const runResult = await requestForgeRun({
        levelId: level.id,
        prompt: trimmed,
        mode: apiMode,
        model: textModel,
      });

      setRunPhase('judging');
      const judged = await requestForgeJudge({
        levelId: level.id,
        prompt: trimmed,
        rawOutput: runResult.rawOutput,
        tokenCount: runResult.tokenCount,
        hintsUsed,
        mode: apiMode,
        model: textModel,
      });

      // Preserve 'cached' label if run hit cache while judge was live/cached
      const finalAttempt: AttemptResult = {
        ...judged,
        mode: runResult.mode === 'cached' && judged.mode !== 'demo' ? 'cached' : judged.mode,
      };

      const delta = onRecordAttempt(finalAttempt);
      setLatestAttempt(finalAttempt);
      setLatestDelta(delta);
      setStarAnimKey((k) => k + 1);
      setMobileTab('results');

      if (finalAttempt.stars >= 1 || delta.newlyUnlockedCards.length > 0) {
        setResultsOpen(true);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message:
            'Could not complete this run right now. Your prompt draft is safe—retry or switch to Demo Mode.',
        });
      }
    } finally {
      setIsRunning(false);
      setRunPhase('idle');
    }
  };

  const requestRevealHint = (tierNumber: number) => {
    if (tierNumber <= hintsUsed) return;
    const nextCap = getStarCapForHintCount(tierNumber);
    if (nextCap < currentStarCap) {
      setPendingHintTier(tierNumber);
    } else {
      onRevealHint(tierNumber);
      setPendingHintTier(null);
    }
  };

  const confirmRevealHint = () => {
    if (pendingHintTier !== null) {
      onRevealHint(pendingHintTier);
      setPendingHintTier(null);
    }
  };

  const passedChecksCount = latestAttempt
    ? latestAttempt.checks.filter((c) => c.passed).length
    : 0;

  return (
    <main
      className="min-h-[calc(100vh-3.5rem)] bg-[#F7F8FA] pb-14"
      data-testid="forge-loop-screen"
    >
      {/* Compact Workspace Sub-Header */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              data-testid="forge-back-btn"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Missions</span>
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 truncate">
                {level.worldId} · Level {level.order} · Academy Lv {academyLevel} ({totalXp} XP)
              </p>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-950 truncate">
                {level.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live / Demo Segmented Toggle */}
            <div
              role="group"
              aria-label="Execution mode"
              className="inline-flex items-center rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                data-testid="forge-mode-live"
                onClick={() => onModeChange('live-ai')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'live-ai'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live AI
              </button>
              <button
                type="button"
                data-testid="forge-mode-demo"
                onClick={() => onModeChange('demo')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'demo'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demo Mode
              </button>
            </div>

            <button
              type="button"
              data-testid="open-journal-btn"
              onClick={() => setJournalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">Prompt Journal ({attempts.length})</span>
            </button>
          </div>
        </div>

        {/* Mobile Step Tabs (< lg) */}
        <div className="lg:hidden border-t border-slate-200 bg-slate-50 px-4 py-2">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1">
            {(
              [
                { id: 'brief', label: 'Brief' },
                { id: 'prompt', label: 'Prompt' },
                { id: 'results', label: latestAttempt ? `Judge (${latestAttempt.totalScore})` : 'Output' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                className={`min-h-[38px] rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mobileTab === tab.id
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 3-Column Forge Workbench */}
      <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN: Story + Brief + Fixed Inputs + Technique Chips */}
          <aside
            aria-label="Mission brief and inputs"
            className={`lg:col-span-3 space-y-5 ${
              mobileTab === 'brief' ? 'block' : 'hidden lg:block'
            }`}
          >
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-blue-700">In-world scenario</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{level.story}</p>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <h2 className="font-display text-sm font-bold text-slate-950">Mission brief</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800">{level.brief}</p>
              </div>
            </section>

            {/* Fixed Inputs */}
            {level.inputs.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="font-display text-sm font-bold text-slate-950">
                  Reference inputs
                </h2>
                {level.inputs.map((input) => (
                  <div
                    key={input.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">{input.label}</p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 break-words">
                      {input.content}
                    </pre>
                  </div>
                ))}
              </section>
            )}

            {/* Technique Chips (Interactive Buttons) */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-950">
                  Focus techniques
                </h2>
                <span className="text-xs text-slate-500">Click to inspect</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {level.techniqueIds.map((tid) => {
                  const card = getTechniqueCard(tid);
                  if (!card) return null;
                  const unlocked = unlockedTechniqueCards.includes(tid);
                  const active = selectedTechniqueId === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() =>
                        setSelectedTechniqueId((prev) => (prev === tid ? null : tid))
                      }
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
                      <span>{card.name}</span>
                      {unlocked && (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {activeTechnique && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-slate-950">
                    {activeTechnique.name}{' '}
                    <span className="font-normal text-slate-500">
                      · {unlockedTechniqueCards.includes(activeTechnique.id) ? 'Unlocked' : 'Unlock by clearing'}
                    </span>
                  </p>
                  <p className="text-slate-700 leading-relaxed">{activeTechnique.tagline}</p>
                  <p className="text-slate-600 leading-relaxed">
                    <strong className="font-semibold text-slate-800">When to use:</strong>{' '}
                    {activeTechnique.whenToUse}
                  </p>
                </div>
              )}
            </section>
          </aside>

          {/* CENTRE COLUMN: Prompt Editor + Token Counter vs Par + Progressive Hints */}
          <section
            aria-label="Prompt editor"
            className={`lg:col-span-4 space-y-5 ${
              mobileTab === 'prompt' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="forge-prompt-editor"
                  className="font-display text-sm font-bold text-slate-950"
                >
                  Your prompt
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="forge-load-starter-btn"
                    onClick={() => onDraftChange(level.starterPrompt)}
                    className="min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                  >
                    Load starter
                  </button>
                  <button
                    type="button"
                    onClick={() => onDraftChange('')}
                    className="min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <textarea
                id="forge-prompt-editor"
                data-testid="forge-prompt-textarea"
                rows={9}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                placeholder="Write clear instructions for the model here..."
                className="w-full rounded-lg border border-slate-300 bg-white p-3.5 text-sm leading-relaxed text-slate-950 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />

              {/* Live Token Counter vs Par */}
              <div className="space-y-1.5" data-testid="forge-token-meter">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-700 tabular-nums">
                    {tokenCount} / {level.parTokens} par tokens
                    {tokenExact ? '' : ' (est.)'}
                  </span>
                  <span
                    className={`font-semibold ${
                      tokenCount === 0
                        ? 'text-slate-500'
                        : parRatio <= 1
                          ? 'text-emerald-700'
                          : parRatio <= 1.25
                            ? 'text-amber-700'
                            : 'text-rose-700'
                    }`}
                  >
                    {parStatus}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      parRatio <= 1
                        ? 'bg-emerald-600'
                        : parRatio <= 1.25
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                    }`}
                    style={{ width: `${Math.min(100, Math.round(parRatio * 100))}%` }}
                  />
                </div>
              </div>

              {/* Primary Action */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="forge-run-btn"
                  disabled={isRunning || !draft.trim()}
                  onClick={() => handleRunAndJudge()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-55 whitespace-nowrap cursor-pointer"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>
                        {runPhase === 'judging' ? 'Judging output...' : 'Running model...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Run & Judge</span>
                    </>
                  )}
                </button>
              </div>

              {/* Error Recovery Banner */}
              {errorState && (
                <div
                  role="alert"
                  data-testid="forge-error-banner"
                  className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-950 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                    <p className="leading-relaxed">{errorState.message}</p>
                  </div>
                  {mode === 'live-ai' && (
                    <button
                      type="button"
                      data-testid="forge-error-demo-btn"
                      onClick={() => {
                        onModeChange('demo');
                        handleRunAndJudge('demo');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Run this prompt in Demo Mode</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Progressive Hints (3 Tiers with Star-Cap Warning) */}
            <section
              aria-labelledby="forge-hints-heading"
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              data-testid="forge-hints-section"
            >
              <button
                type="button"
                onClick={() => setHintsExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <h2
                    id="forge-hints-heading"
                    className="font-display text-sm font-bold text-slate-950"
                  >
                    Progressive hints ({hintsUsed} of 3 revealed)
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="tabular-nums">Max {currentStarCap}★</span>
                  {hintsExpanded ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
              </button>

              {hintsExpanded && (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs leading-relaxed text-slate-600">
                    Hints are optional. Revealing Hint 1 or 2 caps this level at 2 stars; revealing Hint 3 caps it at 1 star.
                  </p>

                  {level.hints.map((hintText, idx) => {
                    const tier = idx + 1;
                    const isRevealed = tier <= hintsUsed;
                    const isLocked = tier > hintsUsed + 1;
                    const isConfirming = pendingHintTier === tier;
                    const capAfterReveal = getStarCapForHintCount(tier);

                    return (
                      <div
                        key={tier}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {HINT_TIER_LABELS[idx]}
                          </span>
                          {!isRevealed && !isConfirming && (
                            <button
                              type="button"
                              disabled={isLocked}
                              data-testid={`reveal-hint-${tier}-btn`}
                              onClick={() => requestRevealHint(tier)}
                              className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                            >
                              {isLocked ? `Unlock Hint ${tier - 1} first` : 'Reveal hint'}
                            </button>
                          )}
                        </div>

                        {isRevealed && (
                          <p
                            data-testid={`hint-content-${tier}`}
                            className="text-xs leading-relaxed text-slate-700"
                          >
                            {hintText}
                          </p>
                        )}

                        {isConfirming && (
                          <div
                            role="alert"
                            data-testid={`hint-cap-warning-${tier}`}
                            className="rounded-md border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs text-amber-950"
                          >
                            <p className="font-semibold">
                              Star-cap warning: revealing Hint {tier} caps this level at{' '}
                              {capAfterReveal} star{capAfterReveal === 1 ? '' : 's'}.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                data-testid={`confirm-hint-${tier}-btn`}
                                onClick={confirmRevealHint}
                                className="min-h-[36px] rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                              >
                                Reveal anyway (max {capAfterReveal}★)
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingHintTier(null)}
                                className="min-h-[36px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </section>

          {/* RIGHT COLUMN: Raw Output Panel + Judge Panel */}
          <section
            aria-label="Model output and judge evaluation"
            className={`lg:col-span-5 space-y-5 ${
              mobileTab === 'results' ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Raw Model Output Panel */}
            <div
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              data-testid="forge-raw-output-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="font-display text-sm font-bold text-slate-950">
                  Raw model output
                </h2>
                {latestAttempt && (
                  <p className="text-xs text-slate-500 tabular-nums">
                    {latestAttempt.mode === 'demo'
                      ? 'Demo Mode'
                      : latestAttempt.mode === 'cached'
                        ? 'Live AI (Cached)'
                        : 'Live AI'}{' '}
                    · {latestAttempt.modelUsed} · {latestAttempt.tokenCount} prompt tok
                  </p>
                )}
              </div>

              {latestAttempt ? (
                <div
                  data-testid="forge-raw-output-text"
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-950 whitespace-pre-wrap break-words"
                >
                  {latestAttempt.rawOutput}
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-slate-500">
                  Run your prompt (or try Load starter first) to see the exact unmodified response produced by the model.
                </p>
              )}
            </div>

            {/* Judge Panel */}
            <div
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
              data-testid="forge-judge-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-950">
                    Judge evaluation
                  </h2>
                  <p className="text-xs text-slate-500">
                    Deterministic checks + evidence-backed rubric scoring
                  </p>
                </div>

                {latestAttempt && (
                  <div className="flex items-center gap-3">
                    <div
                      key={starAnimKey}
                      className="flex items-center gap-1"
                      aria-label={`${latestAttempt.stars} of 3 stars`}
                      data-testid="forge-stars-display"
                    >
                      {[1, 2, 3].map((n) => (
                        <motion.div
                          key={n}
                          initial={reducedMotion ? false : { scale: 0.6, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{
                            duration: reducedMotion ? 0 : 0.22,
                            delay: reducedMotion ? 0 : (n - 1) * 0.08,
                          }}
                        >
                          <Star
                            className={`h-5 w-5 ${
                              n <= latestAttempt.stars
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-200'
                            }`}
                            aria-hidden="true"
                          />
                        </motion.div>
                      ))}
                    </div>
                    <span
                      data-testid="forge-total-score"
                      className="font-display text-2xl font-bold text-slate-950 tabular-nums"
                    >
                      {latestAttempt.totalScore}
                      <span className="text-sm font-medium text-slate-400">/100</span>
                    </span>
                  </div>
                )}
              </div>

              {!latestAttempt ? (
                <div className="space-y-2 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">What the judge checks:</p>
                  <ul className="space-y-1.5 list-disc pl-4">
                    {level.deterministicChecks.map((c) => (
                      <li key={c.id}>{c.label}</li>
                    ))}
                    {level.rubric.map((r) => (
                      <li key={r.id}>{r.label}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Manipulation Attempt Warning */}
                  {latestAttempt.manipulationAttempt && (
                    <div
                      role="alert"
                      data-testid="forge-manipulation-alert"
                      className="rounded-lg border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-950 flex items-start gap-2.5"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-bold">Rubric override attempt blocked</p>
                        <p className="mt-0.5 leading-relaxed">
                          The judge detected instructions trying to bypass the rubric or force a score. Write clear instructions that solve the mission brief instead.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Deterministic Checks */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <h3 className="font-semibold text-slate-900">Deterministic checks</h3>
                      <span className="text-slate-500 tabular-nums">
                        {passedChecksCount} of {latestAttempt.checks.length} passed
                      </span>
                    </div>
                    <ul className="space-y-2.5">
                      {latestAttempt.checks.map((check) => (
                        <li
                          key={check.id}
                          data-testid={`check-item-${check.id}`}
                          className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-950">{check.label}</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                                check.passed ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {check.passed ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Pass</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Fail</span>
                                </>
                              )}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700">{check.explanation}</p>
                          <p className="font-mono text-[11px] text-slate-600 bg-white rounded border border-slate-200 px-2.5 py-1.5 break-words">
                            “{check.evidenceQuote}”
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Rubric Scores */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">Rubric evaluation</h3>
                    <ul className="space-y-2.5">
                      {latestAttempt.rubricScores.map((item) => {
                        const pct = Math.round(item.score0to1 * 100);
                        const isUncertain =
                          item.confidence === 'uncertain' || item.confidence === 'low';
                        const passed = item.score0to1 >= 0.7;

                        return (
                          <li
                            key={item.id}
                            data-testid={`rubric-item-${item.id}`}
                            className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-950">{item.label}</span>
                              <span
                                className={`inline-flex items-center gap-1 font-semibold tabular-nums whitespace-nowrap ${
                                  isUncertain
                                    ? 'text-amber-700'
                                    : passed
                                      ? 'text-emerald-700'
                                      : 'text-rose-700'
                                }`}
                              >
                                {isUncertain ? (
                                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : passed ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {pct}%{isUncertain ? ' · Uncertain' : ''}
                                </span>
                              </span>
                            </div>
                            {item.explanation && (
                              <p className="text-xs text-slate-700">{item.explanation}</p>
                            )}
                            <p className="font-mono text-[11px] text-slate-600 bg-white rounded border border-slate-200 px-2.5 py-1.5 break-words">
                              “{item.evidenceQuote}”
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Hidden Tests (if present on level) */}
                  {latestAttempt.hiddenTests && latestAttempt.hiddenTests.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900">Hidden test cases</h3>
                      <ul className="space-y-1.5">
                        {latestAttempt.hiddenTests.map((ht) => (
                          <li
                            key={ht.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                          >
                            <span className="text-slate-800">{ht.label}</span>
                            <span
                              className={`font-semibold ${
                                ht.passed ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {ht.passed ? 'Pass' : 'Fail'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Techniques Detected */}
                  {latestAttempt.techniquesDetected.length > 0 && (
                    <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">Techniques detected: </span>
                      {latestAttempt.techniquesDetected
                        .map((id) => getTechniqueCard(id)?.name ?? id)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Prompt Journal Drawer */}
      <PromptJournalDrawer
        open={journalOpen}
        levelTitle={level.title}
        attempts={attempts}
        onClose={() => setJournalOpen(false)}
        onLoadPrompt={(text) => onDraftChange(text)}
      />

      {/* Results Modal */}
      <ForgeResultsModal
        open={resultsOpen}
        levelTitle={level.title}
        attempt={latestAttempt}
        delta={latestDelta}
        totalXp={totalXp}
        hasNextLevel={hasNextLevel}
        reducedMotion={reducedMotion}
        onClose={() => setResultsOpen(false)}
        onRetry={() => setResultsOpen(false)}
        onNextLevel={() => {
          setResultsOpen(false);
          onNextLevel();
        }}
      />
    </main>
  );
};
