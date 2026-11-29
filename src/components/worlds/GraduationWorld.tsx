import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MailCheck,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ApiRequestError, requestWorkflowConfig } from '../../api/client';
import {
  buildDemoWorkflowConfig,
  normalizeWorkflowConfigForPrompt,
  runWorkflowSimulation,
} from '../../engines/workflowEngine';
import { getMissionById } from '../../missions/registry';
import {
  GenerationMode,
  GraduationAttempt,
  SkillId,
  WorkflowConfig,
  WorkflowSimulationStep,
  WorkflowTestResult,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';

interface GraduationWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: GraduationAttempt[];
  onSaveAttempt: (attempt: GraduationAttempt) => void;
  onUpdateAttemptRun: (
    attemptId: string,
    steps: WorkflowSimulationStep[],
    tests: WorkflowTestResult[],
    allPassed: boolean
  ) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  onGoSkills: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type MobileStep = 'brief' | 'create' | 'test' | 'compare';

export const GraduationWorld: React.FC<GraduationWorldProps> = ({
  prompt,
  onPromptChange,
  attempts,
  onSaveAttempt,
  onUpdateAttemptRun,
  onRecordSkill,
  onMissionComplete,
  onGoSkills,
  mode,
  onModeChange,
  textModel,
  showThoughtProcess,
  onToggleThoughtProcess,
}) => {
  const mission = getMissionById('graduation')!;
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [rightTab, setRightTab] = useState<'simulator' | 'compare'>('simulator');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);

  const activeAttempt =
    attempts.find((a) => a.id === selectedAttemptId) ?? attempts[attempts.length - 1] ?? null;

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

  const handleBuildWorkflow = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    setErrorState(null);

    try {
      let config: WorkflowConfig;
      let usedMode: GenerationMode = activeMode;
      let modelUsed = 'local-demo-rules';

      if (activeMode === 'live-ai') {
        const res = await requestWorkflowConfig(trimmed, textModel);
        config = normalizeWorkflowConfigForPrompt(trimmed, res.config);
        usedMode = 'live-ai';
        modelUsed = res.modelUsed;
      } else {
        config = buildDemoWorkflowConfig(trimmed);
        usedMode = 'demo';
      }

      const newAttempt: GraduationAttempt = {
        id: `grad-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        modelUsed,
        config,
        simulationSteps: null,
        testResults: null,
        allPassed: false,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setRightTab('simulator');
      setMobileStep('test');

      onRecordSkill(
        'setting_goal',
        'Configured an event registration workflow in the Graduation Challenge.'
      );
      if (attempts.length >= 1 && attempts[attempts.length - 1].prompt.trim() !== trimmed) {
        onRecordSkill(
          'revising_instruction',
          'Revised workflow duplicate-handling rules in the Graduation Challenge.'
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message:
            'Could not configure the workflow right now. Your prompt is saved—retry or use Demo Mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunSimulation = () => {
    if (!activeAttempt) return;
    const { steps, tests, allPassed } = runWorkflowSimulation(activeAttempt.config);
    onUpdateAttemptRun(activeAttempt.id, steps, tests, allPassed);
    onRecordSkill(
      'testing_output',
      'Ran a duplicate-submission simulation in the Graduation Challenge.'
    );
    if (allPassed) {
      onRecordSkill(
        'conditional_behavior',
        'Transferred duplicate-prevention logic from quiz scoring to registration automation.'
      );
      onMissionComplete();
    }
  };

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!activeAttempt) {
      return {
        tip: 'Think back to Builder Lab: locking a quiz question stopped double points. Here, which student identifier stays unique when two students share an email or one student changes email?',
        checkHow: 'Configure the workflow and run the 6-event duplicate-submission test stream.',
      };
    }
    if (!activeAttempt.testResults) {
      return {
        tip: 'Click "Run duplicate submission test" to send 6 realistic events—including Maya’s rapid double-click, a shared family email, and Maya re-submitting with a changed email.',
        checkHow: 'Inspect the Expected vs Actual results for each student ID.',
      };
    }
    const failed = activeAttempt.testResults.find((t) => !t.passed);
    if (!failed) {
      return {
        tip: 'You transferred the duplicate-handling principle cleanly from apps to automation! Review your full Skills Log or explore another world.',
        checkHow: 'Total confirmations sent across all 6 events equals 3 (one each for STU-101, STU-102, and STU-104).',
      };
    }
    if (failed.id === 'blank-rejected') {
      return {
        tip: 'Add a validation step that requires a valid email address before creating a registration or sending a confirmation.',
        checkHow: 'Rerun the simulation and confirm Sara’s blank-email event is rejected with 0 confirmations.',
      };
    }
    return {
      tip: `${failed.name} failed (${failed.actual}). Try instructing the workflow to "register once per student ID, ignore duplicate submissions, and send one confirmation per student" so shared emails stay allowed while email changes by the same student stay blocked.`,
      checkHow: 'Update the workflow, re-run the test, and compare Expected vs Actual across all 6 events.',
    };
  };

  const coach = getCoachGuidance();

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => ({
    id: a.id,
    attemptNumber: a.attemptNumber,
    prompt: a.prompt,
    modeLabel: a.mode === 'live-ai' ? `Live AI (${a.modelUsed})` : 'Demo Mode',
    understoodSummary: a.config.understoodSummary,
    outcomeSummary: a.testResults
      ? `${a.testResults.filter((t) => t.passed).length}/${a.testResults.length} checks passed`
      : 'Not simulated yet',
    outcomeSignature: JSON.stringify({
      dedup: a.config.deduplicationStrategy,
      lock: a.config.lockSubmitButtonWhilePending,
      val: a.config.validateEmailRequired,
      newOnly: a.config.sendConfirmationOnNewOnly,
    }),
    passed: a.allPassed,
  }));

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F4F7F6] pb-14">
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
                onClick={() => setMobileStep(stepId)}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  mobileStep === stepId
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-5">
            <div className={mobileStep === 'brief' || mobileStep === 'create' ? 'block' : 'hidden lg:block'}>
              <MissionBriefPanel
                mission={mission}
                prompt={prompt}
                onPromptChange={onPromptChange}
                mode={mode}
                onModeChange={onModeChange}
                isSubmitting={isSubmitting}
                submitLabel={attempts.length === 0 ? 'Configure workflow' : 'Update workflow'}
                onSubmit={handleBuildWorkflow}
                errorState={errorState}
                onClearError={() => setErrorState(null)}
                accentButtonClass="bg-emerald-700 hover:bg-emerald-800 text-white"
                hidePromptSection={mobileStep === 'brief'}
              />
            </div>

            <CoachBar tip={coach.tip} checkHow={coach.checkHow} />
          </div>

          {/* Right Column */}
          <div className="space-y-6 lg:col-span-7">
            <div className="hidden lg:flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('simulator')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    rightTab === 'simulator'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Workflow Simulator
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('compare')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    rightTab === 'compare'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Compare Attempts ({attempts.length})
                </button>
              </div>
            </div>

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

            <div
              className={
                mobileStep === 'test'
                  ? rightTab === 'simulator'
                    ? 'block space-y-6'
                    : 'block lg:hidden space-y-6'
                  : rightTab === 'simulator'
                    ? 'hidden lg:block space-y-6'
                    : 'hidden'
              }
            >
              {!activeAttempt ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Registration pipeline standing by
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                    Instruct the workflow on the left (or load the starter draft) and run a duplicate submission to inspect how many confirmations get sent.
                  </p>
                </div>
              ) : (
                <>
                  {/* What AI Understood + Pipeline Diagram */}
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

                    {/* Active Pipeline Stages */}
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="font-semibold text-slate-900">1. Submit Lock</p>
                        <p className="mt-1 text-slate-600">
                          {activeAttempt.config.lockSubmitButtonWhilePending
                            ? 'Active while pending'
                            : 'Not enabled'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="font-semibold text-slate-900">2. Email Check</p>
                        <p className="mt-1 text-slate-600">
                          {activeAttempt.config.validateEmailRequired
                            ? 'Required'
                            : 'Skipped'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="font-semibold text-slate-900">3. Duplicate Gate</p>
                        <p className="mt-1 text-slate-600">
                          {activeAttempt.config.deduplicationStrategy === 'none'
                            ? 'None (allows repeats)'
                            : activeAttempt.config.deduplicationStrategy.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="font-semibold text-slate-900">4. Confirmation</p>
                        <p className="mt-1 text-slate-600">
                          {activeAttempt.config.sendConfirmationOnNewOnly
                            ? 'New signups only'
                            : 'Every Submit press'}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* Run Duplicate Submission Simulator */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-950">
                          Duplicate-submission test run
                        </h3>
                        <p className="text-xs text-slate-600">
                          Replays 6 incoming form submissions—including Maya’s rapid double-click, a blank email, two students sharing an email, and Maya re-submitting with a changed email.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRunSimulation}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Run duplicate submission test</span>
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
                      schemaName="WorkflowConfig"
                      fields={[
                        {
                          key: 'deduplicationStrategy',
                          label: 'Duplicate detection strategy',
                          value: activeAttempt.config.deduplicationStrategy,
                        },
                        {
                          key: 'lockSubmitButtonWhilePending',
                          label: 'Lock Submit while pending',
                          value: String(activeAttempt.config.lockSubmitButtonWhilePending),
                        },
                        {
                          key: 'validateEmailRequired',
                          label: 'Require valid email',
                          value: String(activeAttempt.config.validateEmailRequired),
                        },
                        {
                          key: 'sendConfirmationOnNewOnly',
                          label: 'Send confirmation for new signups only',
                          value: String(activeAttempt.config.sendConfirmationOnNewOnly),
                        },
                        {
                          key: 'duplicateResponseMessage',
                          label: 'Duplicate notice message',
                          value: `"${activeAttempt.config.duplicateResponseMessage}"`,
                        },
                      ]}
                      rawSchema={{
                        workflowName: activeAttempt.config.workflowName,
                        deduplicationStrategy: activeAttempt.config.deduplicationStrategy,
                        lockSubmitButtonWhilePending:
                          activeAttempt.config.lockSubmitButtonWhilePending,
                        validateEmailRequired: activeAttempt.config.validateEmailRequired,
                        sendConfirmationOnNewOnly:
                          activeAttempt.config.sendConfirmationOnNewOnly,
                        duplicateResponseMessage:
                          activeAttempt.config.duplicateResponseMessage,
                      }}
                      specifiedByPlayer={activeAttempt.config.specifiedByPlayer}
                      assumptions={activeAttempt.config.assumptions}
                    />

                    {activeAttempt.simulationSteps && activeAttempt.testResults ? (
                      <div className="mt-5 space-y-5">
                        {/* Trace list */}
                        <div className="space-y-2.5">
                          {activeAttempt.simulationSteps.map((step) => (
                            <div
                              key={step.id}
                              className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 text-xs ${
                                step.status === 'duplicate_sent_bug'
                                  ? 'border-rose-200 bg-rose-50/70'
                                  : step.status === 'duplicate_blocked' ||
                                      step.status === 'validation_rejected'
                                    ? 'border-amber-200 bg-amber-50/50'
                                    : 'border-emerald-200 bg-emerald-50/50'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                {step.status === 'duplicate_sent_bug' ? (
                                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                                ) : (
                                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                                )}
                                <div>
                                  <p className="font-semibold text-slate-950">
                                    <span className="font-mono text-slate-500 mr-2 tabular-nums">
                                      {step.timeLabel}
                                    </span>
                                    <span className="font-mono text-emerald-800 mr-1.5">
                                      [{step.studentId || 'STU'}]
                                    </span>
                                    {step.studentName} ({step.email}) — {step.actionLabel}
                                  </p>
                                  <p className="mt-1 text-slate-700">{step.detail}</p>
                                </div>
                              </div>
                              <span className="font-mono font-semibold tabular-nums text-slate-800 whitespace-nowrap">
                                Confirmations sent: {step.confirmationsTotalAfter}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Assertions with distinct Expected and Actual labels */}
                        <div className="space-y-3 border-t border-slate-200 pt-4" data-testid="graduation-test-results">
                          {activeAttempt.testResults.map((t) => (
                            <div
                              key={t.id}
                              className="flex items-start gap-2.5 text-xs"
                            >
                              {t.passed ? (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                              ) : (
                                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                              )}
                              <div className="space-y-0.5">
                                <p className="font-semibold text-slate-950">
                                  {t.passed ? 'Passed: ' : 'Failed: '}
                                  {t.name}
                                </p>
                                <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                                  <span>
                                    <strong className="font-sans font-semibold text-slate-800">
                                      Expected:
                                    </strong>{' '}
                                    {t.expected}
                                  </span>
                                  <span>
                                    <strong className="font-sans font-semibold text-slate-800">
                                      Actual:
                                    </strong>{' '}
                                    {t.actual}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {activeAttempt.allPassed && (
                          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
                            <div>
                              <p className="font-display text-base font-bold text-emerald-950">
                                Graduation Challenge complete!
                              </p>
                              <p className="text-xs text-emerald-900">
                                You applied student-ID duplicate-prevention rules cleanly across rapid double-clicks, shared emails, and email changes.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={onGoSkills}
                              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                            >
                              <span>View Demonstrated Skills</span>
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-slate-500">
                        Click <strong>Run duplicate submission test</strong> to trace all six registration events.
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
