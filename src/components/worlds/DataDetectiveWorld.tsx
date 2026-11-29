import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  GitCompareArrows,
  HelpCircle,
  PencilLine,
  RefreshCw,
} from 'lucide-react';
import { ApiRequestError, requestDataPlan } from '../../api/client';
import {
  buildComparisonEvidence,
  buildDemoDataPlan,
  buildWinnerExplanation,
  CHANGED_REFUNDS_STALL_DATA,
  DATA_METRIC_META,
  describeDataAttemptComparison,
  executeDataAnalysis,
  formatRupees,
  getEffectiveMetric,
  TECH_FEST_STALL_DATA,
} from '../../engines/dataEngine';
import { getMissionById } from '../../missions/registry';
import {
  DataAnalysisPlan,
  DataAttempt,
  DataMethodCheckResult,
  GenerationMode,
  ResolvedDataMetric,
  SkillId,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';

interface DataDetectiveWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: DataAttempt[];
  onSaveAttempt: (attempt: DataAttempt) => void;
  onUpdateAttempt: (attemptId: string, updater: (prev: DataAttempt) => DataAttempt) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  onGoNext: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type MobileStep = 'brief' | 'create' | 'analyze' | 'compare';

const CLARIFICATION_CHOICES: Array<{
  metric: ResolvedDataMetric;
  label: string;
  detail: string;
}> = [
  {
    metric: 'net_revenue',
    label: 'Net revenue after refunds',
    detail: '(units sold − units refunded) × unit price',
  },
  {
    metric: 'gross_revenue',
    label: 'Gross revenue before refunds',
    detail: 'units sold × unit price',
  },
  {
    metric: 'units_sold',
    label: 'Total units sold',
    detail: 'sum of units sold',
  },
];

const PREDICTION_OPTIONS: Array<{
  value: 'Gaming' | 'Robotics' | 'Food';
  label: string;
  hint: string;
}> = [
  {
    value: 'Gaming',
    label: 'Yes — Gaming takes #1',
    hint: 'Fewer Game pass refunds raise Gaming’s kept revenue',
  },
  {
    value: 'Robotics',
    label: 'No — Robotics stays #1',
    hint: 'Robotics stays ahead of Gaming',
  },
  {
    value: 'Food',
    label: 'Food takes #1',
    hint: 'Food leads the stall ranking',
  },
];

export const DataDetectiveWorld: React.FC<DataDetectiveWorldProps> = ({
  prompt,
  onPromptChange,
  attempts,
  onSaveAttempt,
  onUpdateAttempt,
  onRecordSkill,
  onMissionComplete,
  onGoNext,
  mode,
  onModeChange,
  textModel,
  showThoughtProcess,
  onToggleThoughtProcess,
}) => {
  const mission = getMissionById('data')!;
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [rightTab, setRightTab] = useState<'analysis' | 'compare'>('analysis');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts.length >= 1 ? attempts[attempts.length - 1].id : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);
  const [selectedPrediction, setSelectedPrediction] = useState<'Gaming' | 'Robotics' | 'Food' | null>(
    null
  );
  const [showCalcDetails, setShowCalcDetails] = useState(false);
  const [showCompareCalcDetails, setShowCompareCalcDetails] = useState(false);

  const methodCheckRef = useRef<HTMLElement | null>(null);

  const activeAttempt =
    attempts.find((a) => a.id === selectedAttemptId) ?? attempts[attempts.length - 1] ?? null;

  const activeAttemptIdx = activeAttempt
    ? attempts.findIndex((a) => a.id === activeAttempt.id)
    : -1;
  const previousExecutedAttempt =
    activeAttemptIdx > 0
      ? [...attempts.slice(0, activeAttemptIdx)].reverse().find((a) => Boolean(a.execution)) ?? null
      : null;

  useEffect(() => {
    if (attempts.length > 0 && !attempts.some((a) => a.id === selectedAttemptId)) {
      setSelectedAttemptId(attempts[attempts.length - 1].id);
    }
    if (attempts.length >= 2) {
      setCompareLeftId((prev) =>
        attempts.some((a) => a.id === prev) ? prev : attempts[attempts.length - 2].id
      );
      setCompareRightId(attempts[attempts.length - 1].id);
    }
  }, [attempts, selectedAttemptId]);

  useEffect(() => {
    setShowCalcDetails(false);
    if (activeAttempt?.methodCheck) {
      setSelectedPrediction(
        activeAttempt.methodCheck.predictedWinner as 'Gaming' | 'Robotics' | 'Food'
      );
    } else {
      setSelectedPrediction(null);
    }
  }, [activeAttempt?.id]);

  const jumpToPromptEditor = () => {
    setMobileStep('create');
    window.requestAnimationFrame(() => {
      const textarea = document.getElementById(
        `prompt-input-${mission.id}`
      ) as HTMLTextAreaElement | null;
      if (textarea) {
        textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
        textarea.focus();
      }
    });
  };

  const openCompareView = () => {
    if (attempts.length >= 2) {
      setCompareLeftId((prev) =>
        attempts.some((a) => a.id === prev) ? prev : attempts[attempts.length - 2].id
      );
      setCompareRightId(attempts[attempts.length - 1].id);
    }
    setRightTab('compare');
    setMobileStep('compare');
  };

  const jumpToMethodCheck = () => {
    setRightTab('analysis');
    setMobileStep('analyze');
    window.requestAnimationFrame(() => {
      methodCheckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleRunAnalysis = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setErrorState(null);

    try {
      let plan: DataAnalysisPlan;
      let usedMode: GenerationMode = activeMode;
      let modelUsed = 'local-demo-rules';

      if (activeMode === 'live-ai') {
        const res = await requestDataPlan(trimmed, textModel);
        plan = res.plan;
        usedMode = 'live-ai';
        modelUsed = res.modelUsed;
      } else {
        plan = buildDemoDataPlan(trimmed);
        usedMode = 'demo';
      }

      const execution = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
      const passed = Boolean(execution?.answersOrganizerQuestion);

      const newAttempt: DataAttempt = {
        id: `data-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        modelUsed,
        plan,
        execution,
        answersOrganizerQuestion: passed,
        methodCheck: null,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setRightTab('analysis');
      setMobileStep('analyze');

      onRecordSkill('setting_goal', 'Asked an AI analyst to evaluate Tech Fest stall sales.');
      if (plan.fromPrompt.length >= 2) {
        onRecordSkill(
          'describing_constraints',
          'Specified explicit analysis rules (metric, grouping, or ranking) in Data Detective.'
        );
      }
      if (attempts.length >= 1) {
        const prev = attempts[attempts.length - 1];
        if (prev.prompt.trim() !== trimmed) {
          onRecordSkill(
            'revising_instruction',
            'Revised the Data Detective analysis prompt after inspecting calculated totals.'
          );
        }
      }
      if (passed) {
        onMissionComplete();
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message:
            'Could not run the analysis right now. Your prompt is preserved—retry or use Demo Mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExplicitMetricChoice = (choiceMetric: ResolvedDataMetric) => {
    if (!activeAttempt) return;
    const choiceMeta = DATA_METRIC_META[choiceMetric];
    const updatedPlan: DataAnalysisPlan = {
      ...activeAttempt.plan,
      explicitUiOverride: {
        metric: choiceMetric,
        label: choiceMeta.label,
        selectedAt: new Date().toISOString(),
      },
    };
    const execution = executeDataAnalysis(updatedPlan, TECH_FEST_STALL_DATA);
    const passed = Boolean(execution?.answersOrganizerQuestion);

    onUpdateAttempt(activeAttempt.id, (prev) => ({
      ...prev,
      plan: updatedPlan,
      execution,
      answersOrganizerQuestion: passed,
      methodCheck: null,
    }));

    onRecordSkill(
      'describing_constraints',
      `Clarified an ambiguous Data Detective prompt by selecting "${choiceMeta.label}".`
    );
    if (passed) {
      onMissionComplete();
    }
  };

  const handleRunMethodCheck = () => {
    if (!activeAttempt || !activeAttempt.execution || !selectedPrediction) return;
    const updatedExecution = executeDataAnalysis(activeAttempt.plan, CHANGED_REFUNDS_STALL_DATA);
    if (!updatedExecution) return;

    const actualWinner = updatedExecution.winner.label;
    const predictionMatched = actualWinner === selectedPrediction;

    const methodCheck: DataMethodCheckResult = {
      predictedWinner: selectedPrediction,
      actualWinner,
      predictionCorrect: predictionMatched,
      result: updatedExecution,
      completedAt: new Date().toISOString(),
    };

    onUpdateAttempt(activeAttempt.id, (prev) => ({
      ...prev,
      methodCheck,
    }));

    onRecordSkill(
      'testing_output',
      'Tested a saved analysis plan against changed refund data (Gaming refunds 20 → 5).'
    );
    if (updatedExecution.answersOrganizerQuestion && actualWinner === 'Gaming') {
      onRecordSkill(
        'conditional_behavior',
        'Verified that the net-revenue method updates the winner automatically when refunds drop.'
      );
      onMissionComplete();
    }
  };

  const winnerExplanation = activeAttempt?.execution
    ? buildWinnerExplanation(activeAttempt.execution, previousExecutedAttempt?.execution ?? null)
    : null;

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!activeAttempt) {
      return {
        tip: 'The organizer wants net revenue after full refunds summed by stall—notice that one stall has two separate item rows in the table. Write your own calculation prompt, or load the starter draft to see how a different metric changes the winner.',
        checkHow: 'Click "Run analysis" to calculate the totals and verify each stall’s math.',
      };
    }

    if (!activeAttempt.execution) {
      return {
        tip: 'Your prompt left the metric ambiguous. Edit your prompt to name the exact metric, or choose one explicitly in the clarification card.',
        checkHow: 'Your explicit button choice is logged separately from your original prompt words.',
      };
    }

    if (!activeAttempt.execution.answersOrganizerQuestion) {
      return {
        tip: winnerExplanation?.observation ?? activeAttempt.execution.alignmentNote,
        checkHow:
          'Revise your prompt to calculate net revenue after full refunds per stall, then compare both attempts.',
      };
    }

    if (!activeAttempt.methodCheck) {
      return {
        tip: `${winnerExplanation?.observation ?? 'Your analysis matches the organizer’s brief.'} Mission complete!`,
        checkHow:
          'You can return to the Mission Board now, or run the optional "Check my method" test below to see how your saved rule responds when refund counts change.',
      };
    }

    const updatedWinner = activeAttempt.methodCheck.result.winner;
    return {
      tip: `Method check verified! Your saved rule updated automatically to #1 ${updatedWinner.label} (${updatedWinner.formattedValue}) while preserving your original attempt.`,
      checkHow: 'Compare your attempts side by side or return to the Mission Board.',
    };
  };

  const coach = getCoachGuidance();

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => {
    const effective = getEffectiveMetric(a.plan);
    const metricDesc = effective ? DATA_METRIC_META[effective].label : 'Clarification needed';
    return {
      id: a.id,
      attemptNumber: a.attemptNumber,
      prompt: a.prompt,
      promptNote: a.plan.explicitUiOverride
        ? `Explicit UI button choice applied separately: ${a.plan.explicitUiOverride.label}`
        : null,
      modeLabel: a.mode === 'live-ai' ? `Live AI (${a.modelUsed})` : 'Demo Mode',
      understoodSummary: a.plan.explicitUiOverride
        ? `${a.plan.plainEnglishPlan} (Clarified via UI button: ${a.plan.explicitUiOverride.label}.)`
        : a.plan.plainEnglishPlan,
      outcomeSummary: a.execution
        ? `${metricDesc} by ${a.execution.grouping} → #1 ${a.execution.winner.label} (${a.execution.winner.formattedValue})`
        : 'Asked for clarification before calculating',
      outcomeSignature: JSON.stringify({
        metric: effective ?? 'ambiguous',
        grouping: a.plan.grouping,
        sort: a.plan.sortDirection,
        winner: a.execution?.winner.label ?? null,
        value: a.execution?.winner.metricValue ?? null,
      }),
      passed: a.answersOrganizerQuestion,
    };
  });

  const leftCompareObj =
    attempts.find((a) => a.id === compareLeftId) ??
    (attempts.length >= 2 ? attempts[attempts.length - 2] : undefined);
  const rightCompareObj =
    attempts.find((a) => a.id === compareRightId) ??
    (attempts.length >= 1 ? attempts[attempts.length - 1] : undefined);

  const concreteComparisonSummary =
    leftCompareObj && rightCompareObj
      ? describeDataAttemptComparison(leftCompareObj, rightCompareObj)
      : null;

  const compareEvidence =
    leftCompareObj && rightCompareObj
      ? buildComparisonEvidence(leftCompareObj, rightCompareObj)
      : null;

  const effectiveMetric = activeAttempt ? getEffectiveMetric(activeAttempt.plan) : null;

  const compareVisibilityClass =
    mobileStep === 'compare'
      ? rightTab === 'compare'
        ? 'block'
        : 'block lg:hidden'
      : rightTab === 'compare'
        ? 'hidden lg:block'
        : 'hidden';

  const analysisVisibilityClass =
    mobileStep === 'analyze'
      ? rightTab === 'analysis'
        ? 'block space-y-6'
        : 'block lg:hidden space-y-6'
      : rightTab === 'analysis'
        ? 'hidden lg:block space-y-6'
        : 'hidden';

  const datasetBlock = (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900">
          Supplied Tech Fest Stall Sales Table (prices in ₹)
        </p>
        <span className="text-[11px] text-slate-500">
          Units sold include refunded units · Full refund per unit
        </span>
      </div>

      {/* Desktop / Tablet compact table */}
      <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2 font-semibold">Stall</th>
              <th className="px-3 py-2 font-semibold">Item</th>
              <th className="px-3 py-2 text-right font-semibold">Sold</th>
              <th className="px-3 py-2 text-right font-semibold">Price</th>
              <th className="px-3 py-2 text-right font-semibold">Refunded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {TECH_FEST_STALL_DATA.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2 font-semibold text-slate-950">{row.stall}</td>
                <td className="px-3 py-2">{row.item}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{row.unitsSold}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">
                  {formatRupees(row.unitPrice)}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">
                  {row.unitsRefunded}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone-friendly stacked ledger cards */}
      <div className="grid grid-cols-1 gap-2 sm:hidden">
        {TECH_FEST_STALL_DATA.map((row) => (
          <div
            key={row.id}
            className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-slate-950">{row.stall}</span>
              <span className="text-slate-600">{row.item}</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2 font-mono tabular-nums text-[11px]">
              <div>
                <span className="block font-sans text-slate-500">Sold</span>
                <span className="font-semibold text-slate-900">{row.unitsSold}</span>
              </div>
              <div>
                <span className="block font-sans text-slate-500">Unit price</span>
                <span className="font-semibold text-slate-900">
                  {formatRupees(row.unitPrice)}
                </span>
              </div>
              <div>
                <span className="block font-sans text-slate-500">Refunded</span>
                <span className="font-semibold text-slate-900">{row.unitsRefunded}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F4F8F7] pb-14">
      <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
        {/* Mobile 4-Step Switcher */}
        <div className="mb-5 lg:hidden">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(
              [
                ['brief', 'Brief'],
                ['create', 'Create'],
                ['analyze', 'Analyze'],
                ['compare', 'Compare'],
              ] as const
            ).map(([stepId, label]) => (
              <button
                key={stepId}
                type="button"
                onClick={() => {
                  setMobileStep(stepId);
                  if (stepId === 'compare') setRightTab('compare');
                  if (stepId === 'analyze') setRightTab('analysis');
                }}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mobileStep === stepId
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop 2-Column Split */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Organizer Brief + Dataset + Prompt */}
          <div className="min-w-0 space-y-6 lg:col-span-5">
            <div
              className={
                mobileStep === 'brief' || mobileStep === 'create' ? 'block' : 'hidden lg:block'
              }
            >
              <MissionBriefPanel
                mission={mission}
                prompt={prompt}
                onPromptChange={onPromptChange}
                mode={mode}
                onModeChange={onModeChange}
                isSubmitting={isSubmitting}
                submitLabel="Run analysis"
                onSubmit={handleRunAnalysis}
                errorState={errorState}
                onClearError={() => setErrorState(null)}
                accentButtonClass="bg-teal-700 hover:bg-teal-800 text-white"
                hideBriefSection={false}
                hidePromptSection={mobileStep === 'brief'}
                extraMaterials={datasetBlock}
              />
            </div>

            <CoachBar tip={coach.tip} checkHow={coach.checkHow} />
          </div>

          {/* Right Column: Plan + Result + Method Check + Compare */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Desktop Tab Switcher + Attempt Picker */}
            <div className="hidden lg:flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('analysis')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'analysis'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Analysis & Method Check
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('compare')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'compare'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Compare Attempts ({attempts.length})
                </button>
              </div>

              {attempts.length > 0 && rightTab === 'analysis' && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <label htmlFor="data-attempt-select" className="font-medium">
                    Viewing:
                  </label>
                  <select
                    id="data-attempt-select"
                    value={activeAttempt?.id ?? ''}
                    onChange={(e) => setSelectedAttemptId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                  >
                    {attempts.map((a) => (
                      <option key={a.id} value={a.id}>
                        Attempt #{a.attemptNumber} ·{' '}
                        {a.execution
                          ? `${a.execution.winner.label} (${a.execution.winner.formattedValue})`
                          : 'Clarification needed'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Mobile attempt switcher when multiple attempts exist */}
            {attempts.length > 1 && mobileStep === 'analyze' && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs lg:hidden">
                <label
                  htmlFor="data-attempt-select-mobile"
                  className="font-semibold text-slate-700 shrink-0"
                >
                  Saved attempts
                </label>
                <select
                  id="data-attempt-select-mobile"
                  value={activeAttempt?.id ?? ''}
                  onChange={(e) => setSelectedAttemptId(e.target.value)}
                  className="min-w-0 max-w-[210px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                >
                  {attempts.map((a) => (
                    <option key={a.id} value={a.id}>
                      Attempt #{a.attemptNumber} ·{' '}
                      {a.execution
                        ? `${a.execution.winner.label} (${a.execution.winner.formattedValue})`
                        : 'Clarify'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Compare View (independent desktop & mobile visibility) */}
            <div className={compareVisibilityClass}>
              <AttemptComparePanel
                attempts={comparableAttempts}
                leftId={compareLeftId}
                rightId={compareRightId}
                onSelectLeft={setCompareLeftId}
                onSelectRight={setCompareRightId}
                comparisonSummary={concreteComparisonSummary}
                evidenceDetails={
                  compareEvidence ? (
                    <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3.5 text-xs text-teal-950">
                      <p className="leading-relaxed">
                        <strong className="font-semibold">Why the winner changed:</strong>{' '}
                        {compareEvidence.observation}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowCompareCalcDetails((v) => !v)}
                        className="mt-2 inline-flex items-center gap-1 font-semibold text-teal-900 underline underline-offset-4 cursor-pointer"
                      >
                        <span>
                          {showCompareCalcDetails
                            ? 'Hide calculation details'
                            : 'Show calculation details'}
                        </span>
                        {showCompareCalcDetails ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      {showCompareCalcDetails && (
                        <ul className="mt-2 space-y-1 border-t border-teal-200/70 pt-2 font-mono text-[11px] tabular-nums text-teal-950">
                          {compareEvidence.details.map((line) => (
                            <li key={line}>• {line}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null
                }
              />
            </div>

            {/* Main Analysis & Method Check View */}
            <div className={analysisVisibilityClass}>
              {!activeAttempt ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/90 p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Your stall analysis will appear here
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                    Write an instruction for the AI analyst on the left (or load the starter draft) and click <strong>Run analysis</strong> to inspect the interpreted plan and exact calculated totals.
                  </p>
                </div>
              ) : (
                <>
                  {/* 1. Interpreted Analysis Plan ("What the AI understood") */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-slate-950">
                        What the AI understood (Analysis Plan)
                      </h2>
                      <span className="text-xs text-slate-500">
                        Attempt #{activeAttempt.attemptNumber} ·{' '}
                        {activeAttempt.mode === 'live-ai'
                          ? `Live AI (${activeAttempt.modelUsed})`
                          : 'Demo Mode (Local)'}
                      </span>
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-slate-700">
                      {activeAttempt.plan.plainEnglishPlan}
                    </p>

                    {/* Separate record when player resolved ambiguity via explicit UI choice */}
                    {activeAttempt.plan.explicitUiOverride && (
                      <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-950 space-y-1">
                        <p>
                          <strong className="font-semibold">Original prompt wording:</strong>{' '}
                          “{activeAttempt.prompt}” (metric was ambiguous)
                        </p>
                        <p>
                          <strong className="font-semibold">Explicit UI choice applied:</strong>{' '}
                          {activeAttempt.plan.explicitUiOverride.label}
                        </p>
                      </div>
                    )}

                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Choices from your prompt
                        </p>
                        {activeAttempt.plan.fromPrompt.length > 0 ? (
                          <ul className="mt-1.5 space-y-1.5 text-xs text-slate-700">
                            {activeAttempt.plan.fromPrompt.map((item, idx) => (
                              <li key={`${item.field}-${idx}`}>
                                <span className="font-semibold text-slate-900">{item.field}:</span>{' '}
                                {item.choice}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1.5 text-xs text-slate-500">
                            No unambiguous analysis rules were stated in the prompt yet.
                          </p>
                        )}
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Assumed by analyst (defaults)
                        </p>
                        {activeAttempt.plan.assumed.length > 0 ? (
                          <ul className="mt-1.5 space-y-1.5 text-xs text-slate-600">
                            {activeAttempt.plan.assumed.map((item, idx) => (
                              <li key={`${item.field}-${idx}`}>
                                <span className="font-semibold text-slate-800">{item.field}:</span>{' '}
                                {item.choice}
                                {item.reason ? ` — ${item.reason}` : ''}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1.5 text-xs text-slate-500">
                            None — your prompt specified every part of the plan.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4">
                      <ThoughtProcessInspector
                        enabled={showThoughtProcess}
                        onToggle={onToggleThoughtProcess}
                        sourceLabel={
                          activeAttempt.mode === 'live-ai'
                            ? `Live AI · ${activeAttempt.modelUsed}`
                            : 'Demo Mode · Local rules'
                        }
                        schemaName="DataAnalysisPlan"
                        fields={[
                          {
                            key: 'metric',
                            label: 'Interpreted metric',
                            value: activeAttempt.plan.explicitUiOverride
                              ? `${activeAttempt.plan.metric} → UI override: ${activeAttempt.plan.explicitUiOverride.metric}`
                              : activeAttempt.plan.metric,
                          },
                          {
                            key: 'grouping',
                            label: 'Grouping level',
                            value: activeAttempt.plan.grouping,
                          },
                          {
                            key: 'sortDirection',
                            label: 'Sort direction',
                            value: activeAttempt.plan.sortDirection,
                          },
                          {
                            key: 'evidenceMode',
                            label: 'Requested evidence',
                            value: activeAttempt.plan.evidenceMode,
                          },
                          {
                            key: 'needsClarification',
                            label: 'Needs clarification',
                            value: String(activeAttempt.plan.needsClarification),
                          },
                        ]}
                        rawSchema={{
                          metric: activeAttempt.plan.metric,
                          explicitUiOverride: activeAttempt.plan.explicitUiOverride?.metric ?? null,
                          grouping: activeAttempt.plan.grouping,
                          sortDirection: activeAttempt.plan.sortDirection,
                          evidenceMode: activeAttempt.plan.evidenceMode,
                          needsClarification: activeAttempt.plan.needsClarification,
                        }}
                        specifiedByPlayer={activeAttempt.plan.fromPrompt.map(
                          (f) => `${f.field}: ${f.choice}`
                        )}
                        assumptions={activeAttempt.plan.assumed.map(
                          (a) => `${a.field}: ${a.choice}`
                        )}
                      />
                    </div>
                  </section>

                  {/* 2A. Clarification Prompt (when ambiguous and no explicit UI choice yet) */}
                  {activeAttempt.plan.needsClarification &&
                    !activeAttempt.plan.explicitUiOverride && (
                      <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 sm:p-6">
                        <div className="flex items-start gap-3">
                          <HelpCircle
                            className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
                            aria-hidden="true"
                          />
                          <div className="flex-1 min-w-0">
                            <h3 className="font-display text-base font-bold text-amber-950">
                              Clarification needed before calculating
                            </h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-amber-950">
                              {activeAttempt.plan.clarificationQuestion}
                            </p>
                            <p className="mt-2 text-xs text-amber-900">
                              Edit your prompt to specify the metric, or pick one explicitly below (your button choice is recorded separately from your original prompt):
                            </p>

                            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              {CLARIFICATION_CHOICES.map((opt) => (
                                <button
                                  key={opt.metric}
                                  type="button"
                                  onClick={() => handleExplicitMetricChoice(opt.metric)}
                                  className="rounded-lg border border-amber-300 bg-white p-3 text-left transition-colors hover:border-teal-600 hover:bg-teal-50/50 cursor-pointer"
                                >
                                  <span className="block text-xs font-bold text-slate-950">
                                    {opt.label}
                                  </span>
                                  <span className="mt-1 block font-mono text-[11px] text-slate-600">
                                    {opt.detail}
                                  </span>
                                </button>
                              ))}
                            </div>

                            <div className="mt-4 pt-3 border-t border-amber-200/80">
                              <button
                                type="button"
                                onClick={jumpToPromptEditor}
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100/60 cursor-pointer"
                              >
                                <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Revise prompt instead</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                  {/* 2B. Calculated Analysis Results */}
                  {activeAttempt.execution && (
                    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                          <p className="text-xs font-semibold text-slate-500">
                            Calculated result · {activeAttempt.execution.metricLabel}
                          </p>
                          <h3 className="mt-1 font-display text-2xl font-bold text-slate-950 tabular-nums">
                            #1 {activeAttempt.execution.winner.label} —{' '}
                            {activeAttempt.execution.winner.formattedValue}
                          </h3>
                        </div>
                        <div
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            activeAttempt.execution.answersOrganizerQuestion
                              ? 'text-emerald-700'
                              : 'text-amber-800'
                          }`}
                        >
                          {activeAttempt.execution.answersOrganizerQuestion ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {activeAttempt.execution.answersOrganizerQuestion
                              ? 'Matches organizer’s question'
                              : 'Answers a different question'}
                          </span>
                        </div>
                      </div>

                      {/* Concise dataset-derived observation + optional calculation details */}
                      <div
                        className={`rounded-lg border px-4 py-3 text-xs leading-relaxed space-y-2 ${
                          activeAttempt.execution.answersOrganizerQuestion
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                            : 'border-amber-200 bg-amber-50/70 text-amber-950'
                        }`}
                      >
                        <p>{activeAttempt.execution.alignmentNote}</p>
                        {winnerExplanation && (
                          <p className="font-medium">{winnerExplanation.observation}</p>
                        )}
                        {winnerExplanation && winnerExplanation.details.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setShowCalcDetails((v) => !v)}
                              className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 cursor-pointer"
                            >
                              <span>
                                {showCalcDetails
                                  ? 'Hide calculation details'
                                  : 'Show calculation details'}
                              </span>
                              {showCalcDetails ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                            {showCalcDetails && (
                              <ul className="mt-2 space-y-1 border-t border-current/15 pt-2 font-mono text-[11px] tabular-nums">
                                {winnerExplanation.details.map((line) => (
                                  <li key={line}>• {line}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Desktop / Tablet Ranking Table */}
                      <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <tr>
                              <th className="px-3 py-2.5 font-semibold">Rank</th>
                              <th className="px-3 py-2.5 font-semibold">
                                {activeAttempt.execution.grouping === 'stall' ? 'Stall' : 'Item'}
                              </th>
                              <th className="px-3 py-2.5 text-right font-semibold">Sold</th>
                              <th className="px-3 py-2.5 text-right font-semibold">Refunded</th>
                              <th className="px-3 py-2.5 text-right font-semibold">Gross</th>
                              <th className="px-3 py-2.5 text-right font-semibold">Net rev.</th>
                              <th className="px-3 py-2.5 text-right font-semibold text-teal-900">
                                Requested metric
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-800">
                            {activeAttempt.execution.rows.map((entry) => (
                              <tr
                                key={entry.key}
                                className={entry.rank === 1 ? 'bg-teal-50/50' : 'bg-white'}
                              >
                                <td className="px-3 py-2.5 font-mono font-bold tabular-nums text-slate-900">
                                  #{entry.rank}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span className="font-semibold text-slate-950">
                                    {entry.label}
                                  </span>
                                  {activeAttempt.execution!.grouping === 'stall' && (
                                    <span className="block text-[11px] text-slate-500">
                                      {entry.itemsIncluded.join(' + ')}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                  {entry.unitsSold}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                  {entry.unitsRefunded}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                  {formatRupees(entry.grossRevenue)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                  {formatRupees(entry.netRevenue)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-teal-900">
                                  {entry.formattedValue}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Phone-friendly Ranked Result Cards */}
                      <div className="space-y-2.5 sm:hidden">
                        {activeAttempt.execution.rows.map((entry) => (
                          <div
                            key={entry.key}
                            className={`rounded-lg border p-3.5 text-xs ${
                              entry.rank === 1
                                ? 'border-teal-300 bg-teal-50/50'
                                : 'border-slate-200 bg-slate-50/50'
                            }`}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <div>
                                <span className="font-mono font-bold text-slate-900">
                                  #{entry.rank}
                                </span>{' '}
                                <span className="font-semibold text-slate-950">
                                  {entry.label}
                                </span>
                                {activeAttempt.execution!.grouping === 'stall' && (
                                  <span className="block text-[11px] text-slate-500">
                                    {entry.itemsIncluded.join(' + ')}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-sm font-bold tabular-nums text-teal-900">
                                {entry.formattedValue}
                              </span>
                            </div>
                            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-2 font-mono text-[11px] tabular-nums text-slate-700">
                              <div>
                                <span className="block font-sans text-slate-500">Sold / Ref.</span>
                                <span>
                                  {entry.unitsSold} / {entry.unitsRefunded}
                                </span>
                              </div>
                              <div>
                                <span className="block font-sans text-slate-500">Gross</span>
                                <span>{formatRupees(entry.grossRevenue)}</span>
                              </div>
                              <div>
                                <span className="block font-sans text-slate-500">Net rev.</span>
                                <span>{formatRupees(entry.netRevenue)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <p className="text-[11px] text-slate-500">
                        Formula used:{' '}
                        <span className="font-mono text-slate-700">
                          {effectiveMetric ? DATA_METRIC_META[effectiveMetric].formula : '—'}
                        </span>
                        . Calculated by deterministic app code from the supplied table.
                      </p>

                      {/* Clear Next-Step Action Bar */}
                      <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                        <button
                          type="button"
                          onClick={jumpToPromptEditor}
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            activeAttempt.execution.answersOrganizerQuestion
                              ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                              : 'bg-teal-700 text-white hover:bg-teal-800'
                          }`}
                        >
                          <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Revise prompt</span>
                        </button>

                        {attempts.length >= 2 && (
                          <button
                            type="button"
                            onClick={openCompareView}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Compare attempts ({attempts.length})</span>
                          </button>
                        )}

                        {!activeAttempt.methodCheck && (
                          <button
                            type="button"
                            onClick={jumpToMethodCheck}
                            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              activeAttempt.execution.answersOrganizerQuestion
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Try changed-data check</span>
                          </button>
                        )}
                      </div>

                      {activeAttempt.execution.answersOrganizerQuestion && (
                        <div
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4"
                          data-testid="data-mission-complete-banner"
                        >
                          <div>
                            <p className="font-display text-sm font-bold text-emerald-950">
                              Data Detective complete — answered on Attempt #{activeAttempt.attemptNumber}
                            </p>
                            <p className="mt-0.5 text-xs text-emerald-900">
                              Your prompt calculated net revenue after full refunds by stall. You can return to the Mission Board now, or run the optional “Check my method” round below.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={onGoNext}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                          >
                            <span>Back to Mission Board</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </section>
                  )}

                  {/* 3. "Check my method" Round (Changed refunds: Gaming 20 → 5) */}
                  {activeAttempt.execution && (
                    <section
                      ref={methodCheckRef}
                      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <FlaskConical
                            className="mt-0.5 h-5 w-5 shrink-0 text-teal-700"
                            aria-hidden="true"
                          />
                          <div>
                            <h3 className="font-display text-base font-bold text-slate-950">
                              Check my method — What if refunds change?
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              Suppose the Gaming stall fixes a ticket glitch and{' '}
                              <strong className="text-slate-900">
                                Gaming’s refunded Game passes drop from 20 to 5
                              </strong>{' '}
                              (all other numbers stay identical). Predict whether the winning stall changes, then rerun your saved analysis plan without editing your prompt.
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        {PREDICTION_OPTIONS.map((opt) => {
                          const isSelected = selectedPrediction === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setSelectedPrediction(opt.value)}
                              className={`min-h-[48px] rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-50 text-teal-950'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                              }`}
                            >
                              <span className="block text-xs font-bold">{opt.label}</span>
                              <span className="mt-0.5 block text-[11px] text-slate-600">
                                {opt.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-slate-500">
                          Uses your saved plan ({activeAttempt.execution.metricLabel.toLowerCase()} · grouped by {activeAttempt.execution.grouping}).
                        </span>
                        <button
                          type="button"
                          disabled={!selectedPrediction}
                          onClick={handleRunMethodCheck}
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Rerun my saved method</span>
                        </button>
                      </div>

                      {activeAttempt.methodCheck && (() => {
                        const mc = activeAttempt.methodCheck;
                        const mcExplain = buildWinnerExplanation(
                          mc.result,
                          activeAttempt.execution
                        );
                        return (
                          <div
                            className={`rounded-lg border p-4 space-y-3 ${
                              mc.result.answersOrganizerQuestion && mc.actualWinner === 'Gaming'
                                ? 'border-emerald-200 bg-emerald-50/70'
                                : 'border-amber-200 bg-amber-50/70'
                            }`}
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-sm font-bold text-slate-950 tabular-nums">
                                Updated #1: {mc.result.winner.label} (
                                {mc.result.winner.formattedValue})
                              </p>
                              <span
                                className={`text-xs font-semibold ${
                                  mc.predictionCorrect ? 'text-emerald-800' : 'text-amber-900'
                                }`}
                              >
                                {mc.predictionCorrect
                                  ? `Prediction matched (${mc.predictedWinner})`
                                  : `You predicted ${mc.predictedWinner}; actual winner was ${mc.actualWinner}`}
                              </span>
                            </div>

                            <p className="text-xs leading-relaxed text-slate-700">
                              {mc.result.answersOrganizerQuestion
                                ? `${mcExplain.observation} Because your saved method defined the calculation rule rather than hardcoding a stall name, it updated automatically while keeping your original #1 ${activeAttempt.execution!.winner.label} (${activeAttempt.execution!.winner.formattedValue}) record intact.`
                                : `Your saved plan still used ${mc.result.metricLabel.toLowerCase()}, so reducing refunds did not update the winner to reflect net revenue.`}
                            </p>

                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs font-mono tabular-nums">
                              {mc.result.rows.map((r) => (
                                <div
                                  key={r.key}
                                  className="rounded-md border border-slate-200/80 bg-white px-3 py-2"
                                >
                                  <span className="font-sans font-semibold text-slate-900">
                                    #{r.rank} {r.label}
                                  </span>
                                  <span className="mt-0.5 block font-bold text-teal-900">
                                    {r.formattedValue}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
