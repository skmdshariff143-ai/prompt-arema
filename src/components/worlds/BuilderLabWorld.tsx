import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  TestTube2,
  XCircle,
} from 'lucide-react';
import { ApiRequestError, requestBuilderQuiz } from '../../api/client';
import {
  applyQuizAction,
  attributeQuizTestToPrompt,
  buildDemoQuizConfig,
  createInitialQuizState,
  QUIZ_DOCUMENTED_DEFAULTS,
  QuizRuntimeState,
  runQuizTests,
} from '../../engines/quizEngine';
import { getMissionById, TECH_FEST_QUIZ_QUESTIONS } from '../../missions/registry';
import {
  BuilderAttempt,
  GenerationMode,
  QuizConfig,
  QuizReplayStep,
  QuizTestResult,
  SkillId,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';

interface BuilderLabWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: BuilderAttempt[];
  onSaveAttempt: (attempt: BuilderAttempt) => void;
  onUpdateAttemptTests: (attemptId: string, results: QuizTestResult[], allPassed: boolean) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  onGoNext: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  reducedMotion: boolean;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type MobileStep = 'brief' | 'create' | 'test' | 'compare';

export const BuilderLabWorld: React.FC<BuilderLabWorldProps> = ({
  prompt,
  onPromptChange,
  attempts,
  onSaveAttempt,
  onUpdateAttemptTests,
  onRecordSkill,
  onMissionComplete,
  onGoNext,
  mode,
  onModeChange,
  textModel,
  reducedMotion,
  showThoughtProcess,
  onToggleThoughtProcess,
}) => {
  const mission = getMissionById('builder')!;
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [rightTab, setRightTab] = useState<'preview' | 'compare'>('preview');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);
  const [showMaterials, setShowMaterials] = useState(false);
  const [showDefaultsDoc, setShowDefaultsDoc] = useState(false);

  const [quizState, setQuizState] = useState<QuizRuntimeState>(createInitialQuizState);
  const [replayBanner, setReplayBanner] = useState<string | null>(null);
  const replayTimersRef = useRef<number[]>([]);

  const activeAttempt =
    attempts.find((a) => a.id === selectedAttemptId) ?? attempts[attempts.length - 1] ?? null;

  useEffect(() => {
    setQuizState(createInitialQuizState());
    clearReplayTimers();
  }, [activeAttempt?.id]);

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

  const clearReplayTimers = () => {
    replayTimersRef.current.forEach((id) => window.clearTimeout(id));
    replayTimersRef.current = [];
    setReplayBanner(null);
  };

  useEffect(() => () => clearReplayTimers(), []);

  const handleGenerate = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    setErrorState(null);

    try {
      let config: QuizConfig;
      let usedMode: GenerationMode = activeMode;
      let modelUsed = 'local-demo-rules';

      if (activeMode === 'live-ai') {
        const res = await requestBuilderQuiz(trimmed, textModel);
        config = res.config;
        usedMode = 'live-ai';
        modelUsed = res.modelUsed;
      } else {
        config = buildDemoQuizConfig(trimmed);
        usedMode = 'demo';
      }

      const newAttempt: BuilderAttempt = {
        id: `builder-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        modelUsed,
        config,
        testResults: null,
        allPassed: false,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setRightTab('preview');
      setMobileStep('test');

      onRecordSkill('setting_goal', 'Described a Tech Fest quiz app in Builder Lab.');
      if (config.specifiedByPlayer.length >= 2) {
        onRecordSkill(
          'describing_constraints',
          'Specified explicit scoring, locking, or reset rules in Builder Lab.'
        );
      }
      if (attempts.length >= 1) {
        const prev = attempts[attempts.length - 1];
        if (prev.prompt.trim() !== trimmed) {
          onRecordSkill(
            'revising_instruction',
            'Revised the Builder Lab quiz prompt based on observed behavior.'
          );
        }
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message: 'Could not generate the quiz right now. Your prompt is saved—retry or use Demo Mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunTests = () => {
    if (!activeAttempt) return;
    const results = runQuizTests(
      activeAttempt.config,
      TECH_FEST_QUIZ_QUESTIONS,
      activeAttempt.prompt
    );
    const allPassed = results.every((r) => r.passed);
    onUpdateAttemptTests(activeAttempt.id, results, allPassed);
    onRecordSkill('testing_output', 'Ran automated interaction tests on the Tech Fest quiz.');
    const promptBackedRules = results.filter(
      (r) => r.passed && r.attribution?.source === 'prompt'
    );
    if (promptBackedRules.length >= 2) {
      onRecordSkill(
        'describing_constraints',
        'Explicitly instructed quiz rules that matched automated Builder Lab tests.'
      );
    }
    if (allPassed) {
      const explicitEdgeCase = results.some(
        (r) =>
          (r.id === 'no-double-score' || r.id === 'restart-clears-progress') &&
          r.attribution?.source === 'prompt'
      );
      if (explicitEdgeCase) {
        onRecordSkill(
          'conditional_behavior',
          'Explicitly specified repeat-click locking or restart reset rules in Builder Lab.'
        );
      }
      onMissionComplete();
    }
  };

  const handleReplaySteps = (testName: string, steps: QuizReplayStep[]) => {
    if (!activeAttempt || steps.length === 0) return;
    clearReplayTimers();
    let workingState = createInitialQuizState();
    setQuizState(workingState);
    setReplayBanner(`Replaying "${testName}"...`);

    const stepDelay = reducedMotion ? 180 : 750;
    steps.forEach((step, idx) => {
      const timerId = window.setTimeout(() => {
        if (step.type === 'select') {
          workingState = applyQuizAction(
            workingState,
            { type: 'select', questionIndex: step.questionIndex, optionIndex: step.optionIndex },
            activeAttempt.config
          );
        } else if (step.type === 'next') {
          workingState = applyQuizAction(workingState, { type: 'next' }, activeAttempt.config);
        } else if (step.type === 'restart') {
          workingState = applyQuizAction(workingState, { type: 'restart' }, activeAttempt.config);
        }
        setQuizState({ ...workingState });
        setReplayBanner(`Step ${idx + 1}/${steps.length}: ${step.label} → Score is now ${workingState.score}`);
      }, (idx + 1) * stepDelay);
      replayTimersRef.current.push(timerId);
    });

    const endTimer = window.setTimeout(() => {
      setReplayBanner(`Replay finished — Final Score: ${workingState.score}, Question ${workingState.currentIndex + 1}.`);
    }, (steps.length + 1) * stepDelay);
    replayTimersRef.current.push(endTimer);
  };

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!activeAttempt) {
      return {
        tip: 'Write a short plain-English prompt describing how the quiz should display questions, score answers, handle repeat clicks, and restart—or load the starter draft to see a broken build first.',
        checkHow: 'Click "Build quiz" to inspect what the AI understood and try answering the quiz yourself.',
      };
    }
    if (!activeAttempt.testResults) {
      return {
        tip: 'Try clicking a correct answer twice in the preview, or click "Test my app" to check all five requirements against the live quiz logic.',
        checkHow: 'Check the Expected vs Actual table to verify score, locking, and restart behavior.',
      };
    }
    const firstFailed = activeAttempt.testResults.find((t) => !t.passed);
    if (!firstFailed) {
      const resolvedAttributions = activeAttempt.testResults.map(
        (t) =>
          t.attribution ??
          attributeQuizTestToPrompt(t.id, activeAttempt.prompt, activeAttempt.config, t.passed)
      );
      const defaultedCount = resolvedAttributions.filter(
        (a) =>
          a.source === 'default' ||
          Boolean(a.subRules?.some((sub) => sub.source === 'default'))
      ).length;
      if (defaultedCount > 0) {
        return {
          tip: `All 5 interaction checks passed! Note that ${defaultedCount} of 5 checks relied partly or fully on builder defaults rather than your prompt wording. You can advance immediately, or practice stating those rules explicitly.`,
          checkHow: 'You have unlocked the Graduation Challenge ("One registration, one confirmation").',
        };
      }
      return {
        tip: 'Every interaction check passed and matched rules stated directly in your prompt! Compare two attempts to see what changed, or advance to the next world.',
        checkHow: 'You have unlocked the Graduation Challenge ("One registration, one confirmation").',
      };
    }
    if (firstFailed.id === 'layout-single') {
      return {
        tip: 'Ask the builder to display "one question at a time" instead of listing all questions on one page.',
        checkHow: 'Rebuild and click "Test my app" — the layout check should switch to Passed.',
      };
    }
    if (firstFailed.id === 'correct-one-point' || firstFailed.id === 'wrong-zero-points') {
      return {
        tip: 'Specify exact scoring: "Award 1 point for each correct answer and 0 points for wrong answers."',
        checkHow: 'Rerun "Test my app" and check that the single-answer score matches 1 and 0.',
      };
    }
    if (firstFailed.id === 'no-double-score') {
      return {
        tip: 'Add a clear lock rule: "Lock each question after the first answer so clicking the same answer twice cannot earn a second point."',
        checkHow: 'Click "Replay failing interaction" now to see the double-score bug, then revise and retest.',
      };
    }
    return {
      tip: 'Tell the builder to include a Restart button that returns to Question 1 AND resets the score to 0.',
      checkHow: 'Rerun "Test my app" and confirm Restart leaves you on Question 1 with Score 0.',
    };
  };

  const coach = getCoachGuidance();

  const accentStyles = {
    cobalt: { btn: 'bg-blue-700 hover:bg-blue-800 text-white', ring: 'border-blue-600 bg-blue-50 text-blue-950' },
    teal: { btn: 'bg-teal-700 hover:bg-teal-800 text-white', ring: 'border-teal-600 bg-teal-50 text-teal-950' },
    amber: { btn: 'bg-amber-600 hover:bg-amber-700 text-white', ring: 'border-amber-600 bg-amber-50 text-amber-950' },
    indigo: { btn: 'bg-indigo-700 hover:bg-indigo-800 text-white', ring: 'border-indigo-600 bg-indigo-50 text-indigo-950' },
  };
  const quizAccent = accentStyles[activeAttempt?.config.accentColor ?? 'cobalt'];

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => {
    const passedCount = a.testResults ? a.testResults.filter((t) => t.passed).length : 0;
    const totalCount = a.testResults ? a.testResults.length : 5;
    return {
      id: a.id,
      attemptNumber: a.attemptNumber,
      prompt: a.prompt,
      modeLabel: a.mode === 'live-ai' ? `Live AI (${a.modelUsed})` : 'Demo Mode',
      understoodSummary: a.config.understoodSummary,
      outcomeSummary: a.testResults
        ? `${passedCount}/${totalCount} tests passed (${a.testResults
            .filter((t) => !t.passed)
            .map((t) => t.name)
            .join('; ') || 'All requirements met'})`
        : 'Not tested yet',
      outcomeSignature: JSON.stringify({
        layout: a.config.layoutMode,
        pts: a.config.pointsPerCorrect,
        wrong: a.config.pointsPerWrong,
        lock: a.config.lockBehavior,
        restart: a.config.hasRestartButton,
        clear: a.config.restartClearsScore,
        ret: a.config.restartReturnsToFirst,
      }),
      passed: a.allPassed,
    };
  });

  const renderQuestionCard = (qIndex: number, config: QuizConfig) => {
    const q = TECH_FEST_QUIZ_QUESTIONS[qIndex];
    const selectedOpt = quizState.selectedAnswers[qIndex];
    const isLocked = Boolean(quizState.lockedQuestions[qIndex]);

    return (
      <div key={q.id} className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums font-medium">
            Question {qIndex + 1} of {TECH_FEST_QUIZ_QUESTIONS.length}
          </span>
          {isLocked && <span className="font-medium text-slate-600">Locked after answer</span>}
        </div>
        <h4 className="font-display text-base font-bold text-slate-950">{q.prompt}</h4>
        <div className="space-y-2">
          {q.options.map((opt, optIdx) => {
            const isPicked = selectedOpt === optIdx;
            const isCorrectOpt = optIdx === q.correctIndex;
            let optClass =
              'border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50';
            if (isPicked) {
              optClass = isCorrectOpt
                ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold'
                : 'border-rose-600 bg-rose-50 text-rose-950 font-semibold';
            }
            return (
              <button
                key={opt}
                type="button"
                onClick={() =>
                  setQuizState((prev) =>
                    applyQuizAction(
                      prev,
                      { type: 'select', questionIndex: qIndex, optionIndex: optIdx },
                      config
                    )
                  )
                }
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-left text-sm transition-colors cursor-pointer ${optClass}`}
              >
                <span>{opt}</span>
                {isPicked && config.showAnswerFeedback && (
                  <span className="text-xs font-semibold whitespace-nowrap">
                    {isCorrectOpt ? 'Correct' : 'Incorrect'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {selectedOpt !== undefined && config.showAnswerFeedback && (
          <p className="text-xs text-slate-600">
            {q.explanation}
            {(quizState.clickCounts[qIndex] ?? 0) > 1 && (
              <span className="ml-1 font-mono text-slate-500">
                (Clicked {quizState.clickCounts[qIndex]}×)
              </span>
            )}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F5F8FC] workbench-grid pb-14">
      <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
        {/* Mobile 4-Step Switcher */}
        <div className="mb-5 lg:hidden">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(
              [
                ['brief', 'Brief'],
                ['create', 'Create'],
                ['test', 'Test'],
                ['compare', 'Compare'],
              ] as const
            ).map(([stepId, label]) => (
              <button
                key={stepId}
                type="button"
                onClick={() => {
                  setMobileStep(stepId);
                  if (stepId === 'compare') setRightTab('compare');
                  if (stepId === 'test') setRightTab('preview');
                }}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mobileStep === stepId
                    ? 'bg-blue-700 text-white'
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
          {/* Left Column: Brief + Prompt */}
          <div className="min-w-0 space-y-6 lg:col-span-5">
            <div className={mobileStep === 'brief' || mobileStep === 'create' ? 'block' : 'hidden lg:block'}>
              <MissionBriefPanel
                mission={mission}
                prompt={prompt}
                onPromptChange={onPromptChange}
                mode={mode}
                onModeChange={onModeChange}
                isSubmitting={isSubmitting}
                submitLabel={attempts.length === 0 ? 'Build quiz' : 'Rebuild quiz'}
                onSubmit={handleGenerate}
                errorState={errorState}
                onClearError={() => setErrorState(null)}
                accentButtonClass="bg-blue-700 hover:bg-blue-800 text-white"
                hideBriefSection={mobileStep === 'create' ? false : false}
                hidePromptSection={mobileStep === 'brief'}
                extraMaterials={
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setShowMaterials((v) => !v)}
                      className="flex w-full items-center justify-between text-left text-xs font-semibold text-blue-800 cursor-pointer"
                    >
                      <span>Fixed mission materials: 3 Tech Fest questions & answer key</span>
                      {showMaterials ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showMaterials && (
                      <ol className="space-y-2 pt-1 text-xs text-slate-600">
                        {TECH_FEST_QUIZ_QUESTIONS.map((q, i) => (
                          <li key={q.id} className="rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                            <p className="font-semibold text-slate-900">
                              Q{i + 1}. {q.prompt}
                            </p>
                            <p className="mt-1 text-emerald-800 font-medium">
                              Answer: {q.options[q.correctIndex]}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDefaultsDoc((v) => !v)}
                      className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <span>Documented builder defaults (when omitted from a prompt)</span>
                      {showDefaultsDoc ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showDefaultsDoc && (
                      <ul className="space-y-1 text-xs text-slate-600 pl-2">
                        <li>• Layout: {QUIZ_DOCUMENTED_DEFAULTS.layoutMode}</li>
                        <li>• Scoring: {QUIZ_DOCUMENTED_DEFAULTS.pointsPerCorrect} pt correct, {QUIZ_DOCUMENTED_DEFAULTS.pointsPerWrong} pt wrong</li>
                        <li>• Locking: lock each question after the first answer</li>
                        <li>• Restart: included, resets to Question 1 and Score 0</li>
                      </ul>
                    )}
                  </div>
                }
              />
            </div>

            <CoachBar tip={coach.tip} checkHow={coach.checkHow} />
          </div>

          {/* Right Column: Creation Stage + Evidence + Compare */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Desktop Tab Switcher + Attempt Picker */}
            <div className="hidden lg:flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('preview')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'preview'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Workbench & Tests
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('compare')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'compare'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Compare Attempts ({attempts.length})
                </button>
              </div>

              {attempts.length > 0 && rightTab === 'preview' && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <label htmlFor="builder-attempt-select" className="font-medium">
                    Viewing:
                  </label>
                  <select
                    id="builder-attempt-select"
                    value={activeAttempt?.id ?? ''}
                    onChange={(e) => setSelectedAttemptId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                  >
                    {attempts.map((a) => (
                      <option key={a.id} value={a.id}>
                        Attempt #{a.attemptNumber} · {a.mode === 'live-ai' ? 'Live AI' : 'Demo'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Compare View */}
            <div
              className={
                mobileStep === 'compare'
                  ? rightTab === 'compare'
                    ? 'block'
                    : 'block lg:hidden'
                  : rightTab === 'compare'
                    ? 'hidden lg:block'
                    : 'hidden'
              }
            >
              <AttemptComparePanel
                attempts={comparableAttempts}
                leftId={compareLeftId}
                rightId={compareRightId}
                onSelectLeft={setCompareLeftId}
                onSelectRight={setCompareRightId}
              />
            </div>

            {/* Main Preview & Test View */}
            <div
              className={
                mobileStep === 'test'
                  ? rightTab === 'preview'
                    ? 'block space-y-6'
                    : 'block lg:hidden space-y-6'
                  : rightTab === 'preview'
                    ? 'hidden lg:block space-y-6'
                    : 'hidden'
              }
            >
              {!activeAttempt ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Your quiz app will appear here
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                    Write your instructions on the left (or load the starter draft) and click <strong>Build quiz</strong> to generate a playable quiz and run interaction tests.
                  </p>
                </div>
              ) : (
                <>
                  {/* 1. What the AI Understood */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-slate-950">
                        What the AI understood
                      </h2>
                      <span className="text-xs text-slate-500">
                        Attempt #{activeAttempt.attemptNumber} ·{' '}
                        {activeAttempt.mode === 'live-ai'
                          ? `Live AI (${activeAttempt.modelUsed})`
                          : 'Demo Mode (Local)'}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700">
                      {activeAttempt.config.understoodSummary}
                    </p>

                    {activeAttempt.config.assumptions.length > 0 && (
                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="text-xs font-semibold text-slate-800">
                          Assumptions the builder made (using documented defaults)
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                          {activeAttempt.config.assumptions.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>

                  {/* 2. Live Playable Quiz Preview */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-950">
                          {activeAttempt.config.title}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {activeAttempt.config.subtitle} · Interactive preview
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <span className="block text-xs text-slate-500">Score</span>
                          <span className="font-mono text-lg font-bold tabular-nums text-slate-950">
                            {quizState.score}
                          </span>
                        </div>
                        {activeAttempt.config.hasRestartButton && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuizState((prev) =>
                                applyQuizAction(prev, { type: 'restart' }, activeAttempt.config)
                              )
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Restart</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {replayBanner && (
                      <div
                        role="status"
                        className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950"
                      >
                        {replayBanner}
                      </div>
                    )}

                    <div className="mt-5">
                      {activeAttempt.config.layoutMode === 'one-at-a-time' ? (
                        quizState.completed ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
                            <p className="font-display text-xl font-bold text-slate-950">
                              Quiz complete — Final Score: {quizState.score} / {TECH_FEST_QUIZ_QUESTIONS.length * activeAttempt.config.pointsPerCorrect}
                            </p>
                            <p className="mt-1 text-xs text-slate-600">
                              {activeAttempt.config.hasRestartButton
                                ? 'Click Restart above to try again.'
                                : 'No Restart button was configured in this build.'}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {renderQuestionCard(quizState.currentIndex, activeAttempt.config)}
                            <div className="flex justify-end pt-2">
                              <button
                                type="button"
                                disabled={quizState.selectedAnswers[quizState.currentIndex] === undefined}
                                onClick={() =>
                                  setQuizState((prev) =>
                                    applyQuizAction(prev, { type: 'next' }, activeAttempt.config)
                                  )
                                }
                                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${quizAccent.btn}`}
                              >
                                <span>
                                  {quizState.currentIndex === TECH_FEST_QUIZ_QUESTIONS.length - 1
                                    ? 'Finish Quiz'
                                    : 'Next Question'}
                                </span>
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )
                      ) : (
                        <div className="space-y-6 divide-y divide-slate-200">
                          {TECH_FEST_QUIZ_QUESTIONS.map((q, idx) => (
                            <div key={q.id} className={idx > 0 ? 'pt-5' : ''}>
                              {renderQuestionCard(idx, activeAttempt.config)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 3. Automated Test Runner & Evidence */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-950">
                          Interaction test evidence
                        </h3>
                        <p className="text-xs text-slate-600">
                          Runs directly against the same quiz logic powering the preview above.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRunTests}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        <TestTube2 className="h-4 w-4" aria-hidden="true" />
                        <span>Test my app</span>
                      </button>
                    </div>

                    <ThoughtProcessInspector
                      enabled={showThoughtProcess}
                      onToggle={onToggleThoughtProcess}
                      sourceLabel={
                        activeAttempt.mode === 'live-ai'
                          ? `Live AI · ${activeAttempt.modelUsed}`
                          : 'Demo Mode · Local rules'
                      }
                      schemaName="QuizConfig"
                      fields={[
                        {
                          key: 'layoutMode',
                          label: 'Question layout',
                          value: activeAttempt.config.layoutMode,
                        },
                        {
                          key: 'pointsPerCorrect',
                          label: 'Points per correct answer',
                          value: String(activeAttempt.config.pointsPerCorrect),
                        },
                        {
                          key: 'pointsPerWrong',
                          label: 'Points per wrong answer',
                          value: String(activeAttempt.config.pointsPerWrong),
                        },
                        {
                          key: 'lockBehavior',
                          label: 'Answer locking rule',
                          value: activeAttempt.config.lockBehavior,
                        },
                        {
                          key: 'hasRestartButton',
                          label: 'Restart button included',
                          value: String(activeAttempt.config.hasRestartButton),
                        },
                        {
                          key: 'restartClearsScore',
                          label: 'Restart clears score to 0',
                          value: String(activeAttempt.config.restartClearsScore),
                        },
                        {
                          key: 'restartReturnsToFirst',
                          label: 'Restart returns to Q1',
                          value: String(activeAttempt.config.restartReturnsToFirst),
                        },
                      ]}
                      rawSchema={{
                        title: activeAttempt.config.title,
                        layoutMode: activeAttempt.config.layoutMode,
                        pointsPerCorrect: activeAttempt.config.pointsPerCorrect,
                        pointsPerWrong: activeAttempt.config.pointsPerWrong,
                        lockBehavior: activeAttempt.config.lockBehavior,
                        hasRestartButton: activeAttempt.config.hasRestartButton,
                        restartClearsScore: activeAttempt.config.restartClearsScore,
                        restartReturnsToFirst: activeAttempt.config.restartReturnsToFirst,
                        accentColor: activeAttempt.config.accentColor,
                      }}
                      specifiedByPlayer={activeAttempt.config.specifiedByPlayer}
                      assumptions={activeAttempt.config.assumptions}
                    />

                    {activeAttempt.testResults ? (
                      <div className="mt-4 space-y-3">
                        {activeAttempt.testResults.map((res) => {
                          const attribution =
                            res.attribution ??
                            attributeQuizTestToPrompt(
                              res.id,
                              activeAttempt.prompt,
                              activeAttempt.config,
                              res.passed
                            );
                          const attributionTone =
                            attribution.source === 'prompt'
                              ? 'text-emerald-800'
                              : attribution.source === 'default'
                                ? 'text-slate-600'
                                : 'text-amber-800';

                          return (
                            <div
                              key={res.id}
                              className={`rounded-lg border p-3.5 ${
                                res.passed
                                  ? 'border-emerald-200 bg-emerald-50/50'
                                  : 'border-rose-200 bg-rose-50/60'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5">
                                  {res.passed ? (
                                    <CheckCircle2
                                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <XCircle
                                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <div className="space-y-1">
                                    <p className="text-sm font-semibold text-slate-950">
                                      {res.passed ? 'Passed: ' : 'Failed: '}
                                      {res.name}
                                    </p>
                                    <p className="font-mono text-xs text-slate-700 tabular-nums">
                                      {res.expected} · {res.actual}
                                    </p>
                                    {res.passed && (
                                      <div className="space-y-1.5">
                                        <p className={`text-xs leading-relaxed ${attributionTone}`}>
                                          <span className="font-semibold">{attribution.label}:</span>{' '}
                                          {attribution.explanation}
                                        </p>
                                        {attribution.subRules && attribution.subRules.length > 0 && (
                                          <ul className="space-y-1 border-t border-slate-200/70 pt-1.5 text-[11px] text-slate-700">
                                            {attribution.subRules.map((sub) => (
                                              <li key={sub.rule}>
                                                <span className="font-semibold text-slate-900">
                                                  {sub.rule}
                                                </span>{' '}
                                                ·{' '}
                                                <span
                                                  className={
                                                    sub.source === 'prompt'
                                                      ? 'font-semibold text-emerald-800'
                                                      : 'font-semibold text-slate-600'
                                                  }
                                                >
                                                  {sub.label}
                                                </span>
                                                : {sub.detail}
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {!res.passed && res.replaySteps.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleReplaySteps(res.name, res.replaySteps)}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50 whitespace-nowrap cursor-pointer"
                                  >
                                    <Play className="h-3 w-3" aria-hidden="true" />
                                    <span>Replay failing interaction</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {activeAttempt.allPassed && (
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
                            <div>
                              <p className="font-display text-base font-bold text-emerald-950">
                                Builder Lab complete — Graduation Challenge unlocked!
                              </p>
                              <p className="text-xs text-emerald-900">
                                Every interaction test passed on Attempt #{activeAttempt.attemptNumber}.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={onGoNext}
                              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                            >
                              <span>Continue to Creative Studio</span>
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-slate-500">
                        Click <strong>Test my app</strong> to run all five checks and record factual expected-vs-actual evidence.
                      </p>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
