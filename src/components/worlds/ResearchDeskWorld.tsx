import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSearch,
  FlaskConical,
  GitCompareArrows,
  HelpCircle,
  PencilLine,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import { ApiRequestError, requestResearchPlan } from '../../api/client';
import { WebGroundingPanel } from './WebGroundingPanel';
import {
  buildDemoResearchPlan,
  buildResearchComparison,
  executeResearchPlan,
  getEffectiveTopics,
  RESEARCH_BASE_DOCUMENTS,
  RESEARCH_EXPANDED_DOCUMENTS,
  RESEARCH_NEW_EVIDENCE_DOC,
  RESEARCH_TOPIC_LABELS,
  runResearchNewEvidenceCheck,
} from '../../engines/researchEngine';
import { getMissionById } from '../../missions/registry';
import {
  GenerationMode,
  ResearchAttempt,
  ResearchCitation,
  ResearchClaimStatus,
  ResearchDocument,
  ResearchNewEvidencePrediction,
  ResearchPlan,
  ResearchTopic,
  SkillId,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';

interface ResearchDeskWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: ResearchAttempt[];
  onSaveAttempt: (attempt: ResearchAttempt) => void;
  onUpdateAttempt: (
    attemptId: string,
    updater: (prev: ResearchAttempt) => ResearchAttempt
  ) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  onGoNext: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type MobileStep = 'brief' | 'create' | 'verify' | 'compare';

interface InspectedCitationState {
  citation: ResearchCitation;
  claimLabel: string;
  document: ResearchDocument;
}

const CLARIFICATION_CHOICES: Array<{
  id: string;
  label: string;
  detail: string;
  topics: ResearchTopic[];
}> = [
  {
    id: 'full_brief',
    label: 'Full organizer brief',
    detail: 'Venue, date, start time, and certificate check',
    topics: ['venue', 'date', 'start_time', 'certificates'],
  },
  {
    id: 'venue_only',
    label: 'Current venue only',
    detail: 'Where the robotics workshop takes place',
    topics: ['venue'],
  },
  {
    id: 'schedule_and_arrival',
    label: 'Schedule & arrival guidance',
    detail: 'Date, start time (10:00 AM), and arrival tip (15 min early)',
    topics: ['date', 'start_time', 'arrival_time'],
  },
];

const NEW_EVIDENCE_PREDICTIONS: Array<{
  value: ResearchNewEvidencePrediction;
  label: string;
  hint: string;
}> = [
  {
    value: 'certificates',
    label: 'Certificate policy updates (with full-attendance condition)',
    hint: 'D4 confirms digital certificates for students who attend the full workshop',
  },
  {
    value: 'venue',
    label: 'Workshop venue changes again',
    hint: 'D4 moves the workshop out of Innovation Lab B',
  },
  {
    value: 'schedule',
    label: 'Date or start time changes',
    hint: 'D4 shifts 12 August or 10:00 AM',
  },
  {
    value: 'none_restricted',
    label: 'Nothing changes — saved prompt excludes D4',
    hint: 'True if your prompt was restricted to D1 only or did not ask about certificates',
  },
];

function renderHighlightedPassage(body: string, quote: string): React.ReactNode {
  const idx = body.indexOf(quote);
  if (idx === -1 || !quote) {
    return <span>{body}</span>;
  }
  const before = body.slice(0, idx);
  const match = body.slice(idx, idx + quote.length);
  const after = body.slice(idx + quote.length);
  return (
    <>
      {before}
      <mark className="rounded bg-amber-200/90 px-1 py-0.5 font-semibold text-slate-950">
        {match}
      </mark>
      {after}
    </>
  );
}

function getClaimStatusMeta(status: ResearchClaimStatus): {
  label: string;
  textClass: string;
  cardClass: string;
} {
  switch (status) {
    case 'verified':
      return {
        label: 'Verified in source',
        textClass: 'text-emerald-800',
        cardClass: 'border-slate-200 bg-white',
      };
    case 'confirmed_with_condition':
      return {
        label: 'Confirmed with condition',
        textClass: 'text-indigo-800',
        cardClass: 'border-indigo-200 bg-indigo-50/40',
      };
    case 'outdated_source_restricted':
      return {
        label: 'Restricted to earlier source (D1)',
        textClass: 'text-amber-800',
        cardClass: 'border-amber-200 bg-amber-50/50',
      };
    case 'missing_in_sources':
      return {
        label: 'Not confirmed in supplied documents',
        textClass: 'text-amber-900',
        cardClass: 'border-amber-200 bg-amber-50/40',
      };
  }
}

export const ResearchDeskWorld: React.FC<ResearchDeskWorldProps> = ({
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
  const mission = getMissionById('research')!;
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [rightTab, setRightTab] = useState<'verify' | 'compare'>('verify');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts.length >= 1 ? attempts[attempts.length - 1].id : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);
  const [selectedPrediction, setSelectedPrediction] =
    useState<ResearchNewEvidencePrediction | null>(null);

  // Source reader drawer/modal (accessible from any step on phone & desktop without clearing prompt)
  const [sourcesDrawerOpen, setSourcesDrawerOpen] = useState(false);
  const lastSourcesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeSourcesBtnRef = useRef<HTMLButtonElement | null>(null);

  // Citation passage inspector modal (strict keyboard focus open/close contract)
  const [inspectedCitation, setInspectedCitation] = useState<InspectedCitationState | null>(null);
  const lastCitationTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeCitationBtnRef = useRef<HTMLButtonElement | null>(null);

  const newEvidenceRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    if (activeAttempt?.newEvidenceCheck) {
      setSelectedPrediction(activeAttempt.newEvidenceCheck.predictedChange);
    } else {
      setSelectedPrediction(null);
    }
  }, [activeAttempt?.id]);

  // Focus management for Citation Inspector modal
  useEffect(() => {
    if (!inspectedCitation) return;
    const raf = window.requestAnimationFrame(() => {
      closeCitationBtnRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCitationInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [inspectedCitation]);

  // Focus management for Sources Reader modal
  useEffect(() => {
    if (!sourcesDrawerOpen) return;
    const raf = window.requestAnimationFrame(() => {
      closeSourcesBtnRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSourcesReader();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sourcesDrawerOpen]);

  const openCitationInspector = (
    citation: ResearchCitation,
    claimLabel: string,
    triggerEl: HTMLButtonElement | null
  ) => {
    const doc =
      RESEARCH_EXPANDED_DOCUMENTS.find((d) => d.id === citation.docId) ??
      RESEARCH_BASE_DOCUMENTS[0];
    lastCitationTriggerRef.current = triggerEl;
    setInspectedCitation({ citation, claimLabel, document: doc });
    onRecordSkill(
      'testing_output',
      `Inspected exact supporting quote in ${citation.docId} (${citation.docTitle}) for ${claimLabel}.`
    );
  };

  const closeCitationInspector = () => {
    setInspectedCitation(null);
    window.requestAnimationFrame(() => {
      lastCitationTriggerRef.current?.focus();
    });
  };

  const openSourcesReader = (triggerEl: HTMLButtonElement | null) => {
    lastSourcesTriggerRef.current = triggerEl;
    setSourcesDrawerOpen(true);
  };

  const closeSourcesReader = () => {
    setSourcesDrawerOpen(false);
    window.requestAnimationFrame(() => {
      lastSourcesTriggerRef.current?.focus();
    });
  };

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

  const jumpToNewEvidence = () => {
    setRightTab('verify');
    setMobileStep('verify');
    window.requestAnimationFrame(() => {
      newEvidenceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleRunResearch = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setErrorState(null);

    try {
      let plan: ResearchPlan;
      let usedMode: GenerationMode = activeMode;
      let modelUsed = 'local-demo-rules';

      if (activeMode === 'live-ai') {
        const res = await requestResearchPlan(trimmed, textModel);
        plan = res.plan;
        usedMode = 'live-ai';
        modelUsed = res.modelUsed;
      } else {
        plan = buildDemoResearchPlan(trimmed);
        usedMode = 'demo';
      }

      const execution = executeResearchPlan(plan, RESEARCH_BASE_DOCUMENTS);
      const passed = Boolean(execution?.satisfiesOrganizerBrief);

      const newAttempt: ResearchAttempt = {
        id: `research-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        modelUsed,
        plan,
        execution,
        satisfiesOrganizerBrief: passed,
        newEvidenceCheck: null,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setRightTab('verify');
      setMobileStep('verify');

      onRecordSkill(
        'setting_goal',
        'Wrote a research assistant prompt for the robotics workshop announcement.'
      );

      // Honest credit: only credit requesting citations/source constraints when the prompt actually requested them!
      if (plan.requestedQuotesInPrompt) {
        onRecordSkill(
          'describing_constraints',
          'Explicitly requested supporting verbatim quotes in a Research Desk prompt.'
        );
      } else if (
        plan.sourceScope !== 'all_available' ||
        plan.requestedMissingCheckInPrompt ||
        plan.fromPrompt.some((n) => n.field === 'Source priority')
      ) {
        onRecordSkill(
          'describing_constraints',
          'Specified source selection or missing-evidence boundaries in Research Desk.'
        );
      }

      if (
        execution &&
        execution.claims.some(
          (c) => c.topic === 'certificates' && c.status === 'missing_in_sources'
        ) &&
        plan.requestedMissingCheckInPrompt
      ) {
        onRecordSkill(
          'conditional_behavior',
          'Instructed the assistant to report unconfirmed certificate details without guessing.'
        );
      }

      if (attempts.length >= 1) {
        const prev = attempts[attempts.length - 1];
        if (prev.prompt.trim() !== trimmed) {
          onRecordSkill(
            'revising_instruction',
            'Revised the Research Desk prompt after inspecting source evidence.'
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
            'Could not run the research assistant right now. Your prompt is preserved—retry or use Demo Mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClarificationSelect = (choice: (typeof CLARIFICATION_CHOICES)[number]) => {
    if (!activeAttempt) return;
    const updatedPlan: ResearchPlan = {
      ...activeAttempt.plan,
      explicitUiOverride: {
        topicsRequested: choice.topics,
        label: choice.label,
        selectedAt: new Date().toISOString(),
      },
    };
    const execution = executeResearchPlan(updatedPlan, RESEARCH_BASE_DOCUMENTS);
    const passed = Boolean(execution?.satisfiesOrganizerBrief);

    onUpdateAttempt(activeAttempt.id, (prev) => ({
      ...prev,
      plan: updatedPlan,
      execution,
      satisfiesOrganizerBrief: passed,
      newEvidenceCheck: null,
    }));

    if (passed) {
      onMissionComplete();
    }
  };

  const handleRunNewEvidence = () => {
    if (!activeAttempt || !activeAttempt.execution || !selectedPrediction) return;
    const check = runResearchNewEvidenceCheck(activeAttempt, selectedPrediction);
    if (!check) return;

    onUpdateAttempt(activeAttempt.id, (prev) => ({
      ...prev,
      newEvidenceCheck: check,
    }));

    onRecordSkill(
      'testing_output',
      'Reran a saved Research Desk prompt against new evidence (D4 · Organizer’s follow-up).'
    );
    if (
      check.updatedExecution.claims.some(
        (c) =>
          c.topic === 'certificates' &&
          c.status === 'confirmed_with_condition' &&
          Boolean(c.condition?.toLowerCase().includes('full'))
      )
    ) {
      onRecordSkill(
        'conditional_behavior',
        'Verified that the D4 follow-up confirms digital certificates only with full workshop attendance.'
      );
      onMissionComplete();
    }
  };

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!activeAttempt) {
      return {
        tip: 'Read D1, D2, and D3 carefully before prompting: D2 updates the venue from D1, D3 is only an arrival FAQ, and none of D1–D3 confirms certificates.',
        checkHow:
          'Load the starter draft to see what happens when you restrict to D1, or write a complete prompt on your first try.',
      };
    }

    if (!activeAttempt.execution) {
      return {
        tip: 'Your prompt did not name which workshop details to verify. Revise your prompt to ask for the venue, date, start time, and certificate status—or select topics in the clarification card.',
        checkHow: 'Any button choice is recorded separately from your typed prompt.',
      };
    }

    if (!activeAttempt.execution.satisfiesOrganizerBrief) {
      if (activeAttempt.plan.sourceScope === 'only_original_d1') {
        return {
          tip: 'The assistant faithfully obeyed your D1-only restriction and returned Seminar Hall A—so the organizer still needs the updated venue (D2), date & start time, and a certificate evidence check.',
          checkHow:
            'Revise your prompt to use the organizer’s update (D2), include date & start time, quote evidence, and check certificates.',
        };
      }
      return {
        tip: activeAttempt.execution.organizerFeedback,
        checkHow:
          'Revise your prompt to include every detail from the organizer’s brief, then compare attempts side by side.',
      };
    }

    if (!activeAttempt.newEvidenceCheck) {
      return {
        tip: 'Your announcement satisfies the organizer’s brief on D1–D3! Click any citation to verify the highlighted quote in its source document, then test your saved prompt against new evidence (D4).',
        checkHow:
          'Predict which part changes when D4 arrives and click "Rerun saved prompt with D1–D4".',
      };
    }

    return {
      tip: 'Research Desk complete! Your saved prompt adapted to D4 while keeping your original 3-document attempt intact and replayable.',
      checkHow:
        'Reopen Attempt #1 from the selector, compare attempts side by side, or return to the Mission Board.',
    };
  };

  const coach = getCoachGuidance();

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => {
    const venueVal = a.execution?.claims.find((c) => c.topic === 'venue')?.valueSummary;
    const sourcesStr = a.execution?.sourcesUsed.join(', ') || 'None';
    return {
      id: a.id,
      attemptNumber: a.attemptNumber,
      prompt: a.prompt,
      promptNote: a.plan.explicitUiOverride
        ? `Explicit UI topic selection applied separately: ${a.plan.explicitUiOverride.label}`
        : null,
      modeLabel: a.mode === 'live-ai' ? `Live AI (${a.modelUsed})` : 'Demo Mode',
      understoodSummary: a.plan.explicitUiOverride
        ? `${a.plan.plainEnglishPlan} (Clarified via UI button: ${a.plan.explicitUiOverride.label}.)`
        : a.plan.plainEnglishPlan,
      outcomeSummary: a.execution
        ? `Sources: ${sourcesStr}${venueVal ? ` · Venue: ${venueVal}` : ''}`
        : 'Asked for clarification before drafting announcement',
      outcomeSignature: JSON.stringify({
        scope: a.plan.sourceScope,
        sources: a.execution?.sourcesUsed ?? [],
        claims: a.execution?.claims.map((c) => `${c.topic}:${c.valueSummary}`) ?? [],
      }),
      passed: a.satisfiesOrganizerBrief,
    };
  });

  const leftCompareObj =
    attempts.find((a) => a.id === compareLeftId) ??
    (attempts.length >= 2 ? attempts[attempts.length - 2] : undefined);
  const rightCompareObj =
    attempts.find((a) => a.id === compareRightId) ??
    (attempts.length >= 1 ? attempts[attempts.length - 1] : undefined);

  const researchCompare =
    leftCompareObj && rightCompareObj
      ? buildResearchComparison(leftCompareObj, rightCompareObj)
      : null;

  const compareVisibilityClass =
    mobileStep === 'compare'
      ? rightTab === 'compare'
        ? 'block'
        : 'block lg:hidden'
      : rightTab === 'compare'
        ? 'hidden lg:block'
        : 'hidden';

  const verifyVisibilityClass =
    mobileStep === 'verify'
      ? rightTab === 'verify'
        ? 'block space-y-6'
        : 'block lg:hidden space-y-6'
      : rightTab === 'verify'
        ? 'hidden lg:block space-y-6'
        : 'hidden';

  const availablePackCount = activeAttempt?.newEvidenceCheck ? 4 : 3;

  const sourcePackBlock = (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900">
          Supplied Source Documents (D1–D3)
        </p>
        <button
          type="button"
          onClick={(e) => openSourcesReader(e.currentTarget)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-4 cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open full reader</span>
        </button>
      </div>

      <div className="space-y-2">
        {RESEARCH_BASE_DOCUMENTS.map((doc) => (
          <article
            key={doc.id}
            className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <p className="font-semibold text-slate-950">
                {doc.id} · {doc.title}
              </p>
              <span className="font-mono text-[11px] text-slate-500">{doc.dateLabel}</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-slate-700 break-words">
              “{doc.body}”
            </p>
          </article>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F8F6F1] pb-14">
      <div className="mx-auto max-w-[1380px] px-4 pt-5 sm:px-6">
        {/* Quick Source Access Bar (keeps documents 1 tap away on phones & desktops from any step) */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900">
              Research Desk · Robotics Workshop Source Pack
            </p>
            <p className="text-[11px] text-slate-600">
              Reopen D1–D{availablePackCount} anytime without losing your prompt draft.
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => openSourcesReader(e.currentTarget)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sources ({availablePackCount})</span>
          </button>
        </div>

        {/* Mobile 4-Step Switcher */}
        <div className="mb-5 lg:hidden">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-stone-200 bg-white p-1">
            {(
              [
                ['brief', 'Brief'],
                ['create', 'Create'],
                ['verify', 'Verify'],
                ['compare', 'Compare'],
              ] as const
            ).map(([stepId, label]) => (
              <button
                key={stepId}
                type="button"
                onClick={() => {
                  setMobileStep(stepId);
                  if (stepId === 'compare') setRightTab('compare');
                  if (stepId === 'verify') setRightTab('verify');
                }}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mobileStep === stepId
                    ? 'bg-indigo-700 text-white'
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
          {/* Left Column: Organizer Brief + Documents + Prompt */}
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
                submitLabel="Draft & verify announcement"
                onSubmit={handleRunResearch}
                errorState={errorState}
                onClearError={() => setErrorState(null)}
                accentButtonClass="bg-indigo-700 hover:bg-indigo-800 text-white"
                hideBriefSection={false}
                hidePromptSection={mobileStep === 'brief'}
                extraMaterials={sourcePackBlock}
              />
            </div>

            <CoachBar tip={coach.tip} checkHow={coach.checkHow} />
          </div>

          {/* Right Column: Interpreted Request + Announcement + Citations + New Evidence + Compare */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Desktop Tab Switcher + Attempt Picker */}
            <div className="hidden lg:flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-stone-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('verify')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'verify'
                      ? 'bg-indigo-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Announcement & Evidence
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('compare')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'compare'
                      ? 'bg-indigo-700 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Compare Attempts ({attempts.length})
                </button>
              </div>

              {attempts.length > 0 && rightTab === 'verify' && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <label htmlFor="research-attempt-select" className="font-medium">
                    Viewing:
                  </label>
                  <select
                    id="research-attempt-select"
                    value={activeAttempt?.id ?? ''}
                    onChange={(e) => setSelectedAttemptId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                  >
                    {attempts.map((a) => {
                      const venueVal = a.execution?.claims.find(
                        (c) => c.topic === 'venue'
                      )?.valueSummary;
                      return (
                        <option key={a.id} value={a.id}>
                          Attempt #{a.attemptNumber} ·{' '}
                          {venueVal
                            ? venueVal.split('(')[0].trim()
                            : a.execution
                              ? `${a.execution.claims.length} claims`
                              : 'Clarification needed'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            {/* Mobile Attempt Switcher */}
            {attempts.length > 1 && mobileStep === 'verify' && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs lg:hidden">
                <label
                  htmlFor="research-attempt-select-mobile"
                  className="font-semibold text-slate-700 shrink-0"
                >
                  Saved attempts
                </label>
                <select
                  id="research-attempt-select-mobile"
                  value={activeAttempt?.id ?? ''}
                  onChange={(e) => setSelectedAttemptId(e.target.value)}
                  className="min-w-0 max-w-[210px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                >
                  {attempts.map((a) => {
                    const venueVal = a.execution?.claims.find(
                      (c) => c.topic === 'venue'
                    )?.valueSummary;
                    return (
                      <option key={a.id} value={a.id}>
                        Attempt #{a.attemptNumber} ·{' '}
                        {venueVal
                          ? venueVal.split('(')[0].trim()
                          : a.execution
                            ? `${a.execution.claims.length} claims`
                            : 'Clarify'}
                      </option>
                    );
                  })}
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
                comparisonSummary={researchCompare?.summary ?? null}
                evidenceDetails={
                  researchCompare ? (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-950 space-y-2">
                      <p className="leading-relaxed break-words">
                        <strong className="font-semibold">Instruction changed:</strong>{' '}
                        {researchCompare.instructionChanged}
                      </p>
                      <p className="leading-relaxed break-words">
                        <strong className="font-semibold">Source that became relevant:</strong>{' '}
                        {researchCompare.sourceChange}
                      </p>
                      <p className="leading-relaxed break-words">
                        <strong className="font-semibold">Claim that changed:</strong>{' '}
                        {researchCompare.claimChange}
                      </p>
                    </div>
                  ) : null
                }
              />
            </div>

            {/* Main Verification & New Evidence View */}
            <div className={verifyVisibilityClass}>
              {!activeAttempt ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-white/90 p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Your verified student announcement will appear here
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                    Read D1, D2, and D3 on the left, write a prompt for the AI research assistant (or load the starter draft), and click{' '}
                    <strong>Draft &amp; verify announcement</strong> to inspect every claim and exact source quote.
                  </p>
                </div>
              ) : (
                <>
                  {/* 1. What the AI understood (Interpreted Request) */}
                  <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-slate-950">
                        What the AI understood (Interpreted Request)
                      </h2>
                      <span className="text-xs text-slate-500">
                        Attempt #{activeAttempt.attemptNumber} ·{' '}
                        {activeAttempt.mode === 'live-ai'
                          ? `Live AI (${activeAttempt.modelUsed})`
                          : 'Demo Mode (Local)'}
                      </span>
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-slate-700 break-words">
                      {activeAttempt.plan.plainEnglishPlan}
                    </p>

                    {/* Separate record if player resolved ambiguity via UI button */}
                    {activeAttempt.plan.explicitUiOverride && (
                      <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-1">
                        <p className="break-words">
                          <strong className="font-semibold">Original typed prompt:</strong> “
                          {activeAttempt.prompt}” (needed topic clarification)
                        </p>
                        <p>
                          <strong className="font-semibold">Explicit UI choice applied:</strong>{' '}
                          {activeAttempt.plan.explicitUiOverride.label}
                        </p>
                      </div>
                    )}

                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          From your prompt
                        </p>
                        {activeAttempt.plan.fromPrompt.length > 0 ? (
                          <ul className="mt-1.5 space-y-1.5 text-xs text-slate-700">
                            {activeAttempt.plan.fromPrompt.map((item, idx) => (
                              <li key={`${item.field}-${idx}`} className="break-words">
                                <span className="font-semibold text-slate-900">{item.field}:</span>{' '}
                                {item.choice}
                                {item.matchedPhrase && (
                                  <span className="text-slate-500">
                                    {' '}
                                    (“{item.matchedPhrase}”)
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1.5 text-xs text-slate-500">
                            No specific announcement topics or source rules were recognized in your prompt.
                          </p>
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          Supplied by app (defaults)
                        </p>
                        {activeAttempt.plan.appSupplied.length > 0 ? (
                          <ul className="mt-1.5 space-y-1.5 text-xs text-slate-600">
                            {activeAttempt.plan.appSupplied.map((item, idx) => (
                              <li key={`${item.field}-${idx}`} className="break-words">
                                <span className="font-semibold text-slate-800">{item.field}:</span>{' '}
                                {item.choice}
                                {item.reason ? ` — ${item.reason}` : ''}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1.5 text-xs text-slate-500">
                            None — your prompt explicitly specified source priority and supporting quotes.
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
                        schemaName="ResearchPlan"
                        fields={[
                          {
                            key: 'topicsRequested',
                            label: 'Topics requested',
                            value:
                              getEffectiveTopics(activeAttempt.plan)
                                .map((t) => RESEARCH_TOPIC_LABELS[t])
                                .join(', ') || 'None (clarification needed)',
                          },
                          {
                            key: 'sourceScope',
                            label: 'Source scope',
                            value: `${activeAttempt.plan.sourceScope} (${activeAttempt.plan.allowedDocIds.join(', ')})`,
                          },
                          {
                            key: 'requestedQuotesInPrompt',
                            label: 'Quotes requested by prompt',
                            value: activeAttempt.plan.requestedQuotesInPrompt
                              ? 'true (credited to player)'
                              : 'false (evidence panel supplied by app)',
                          },
                          {
                            key: 'requestedMissingCheckInPrompt',
                            label: 'Missing-info check in prompt',
                            value: String(activeAttempt.plan.requestedMissingCheckInPrompt),
                          },
                        ]}
                        rawSchema={{
                          topicsRequested: activeAttempt.plan.topicsRequested,
                          explicitUiOverride:
                            activeAttempt.plan.explicitUiOverride?.topicsRequested ?? null,
                          sourceScope: activeAttempt.plan.sourceScope,
                          allowedDocIds: activeAttempt.plan.allowedDocIds,
                          preferUpdatedVenue: activeAttempt.plan.preferUpdatedVenue,
                          requestedQuotesInPrompt: activeAttempt.plan.requestedQuotesInPrompt,
                          requestedMissingCheckInPrompt:
                            activeAttempt.plan.requestedMissingCheckInPrompt,
                          needsClarification: activeAttempt.plan.needsClarification,
                        }}
                        specifiedByPlayer={activeAttempt.plan.fromPrompt.map(
                          (f) => `${f.field}: ${f.choice}`
                        )}
                        assumptions={activeAttempt.plan.appSupplied.map(
                          (a) => `${a.field}: ${a.choice}`
                        )}
                      />
                    </div>
                  </section>

                  {/* 2A. Clarification Card (when prompt wording is unsupported or vague) */}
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
                              Clarification needed before drafting
                            </h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-amber-950">
                              {activeAttempt.plan.clarificationQuestion}
                            </p>
                            <p className="mt-2 text-xs text-amber-900">
                              Edit your prompt to name the workshop details you want, or pick a topic set below (your button choice is recorded separately from your prompt):
                            </p>

                            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              {CLARIFICATION_CHOICES.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => handleClarificationSelect(opt)}
                                  className="rounded-lg border border-amber-300 bg-white p-3 text-left transition-colors hover:border-indigo-600 hover:bg-indigo-50/50 cursor-pointer"
                                >
                                  <span className="block text-xs font-bold text-slate-950">
                                    {opt.label}
                                  </span>
                                  <span className="mt-1 block text-[11px] text-slate-600">
                                    {opt.detail}
                                  </span>
                                </button>
                              ))}
                            </div>

                            <div className="mt-4 border-t border-amber-200/80 pt-3">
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

                  {/* 2B. Separate Feedback + Announcement + Evidence Check */}
                  {activeAttempt.execution && (
                    <>
                      {/* Dual Feedback: Followed Your Prompt vs Organizer's Brief */}
                      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-800">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Followed your prompt</span>
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-slate-700 break-words">
                            {activeAttempt.execution.promptFeedback}
                          </p>
                        </div>

                        <div
                          className={`rounded-xl border p-4 ${
                            activeAttempt.execution.satisfiesOrganizerBrief
                              ? 'border-emerald-200 bg-emerald-50/60'
                              : 'border-amber-200 bg-amber-50/60'
                          }`}
                        >
                          <div
                            className={`flex items-center gap-2 text-xs font-semibold ${
                              activeAttempt.execution.satisfiesOrganizerBrief
                                ? 'text-emerald-800'
                                : 'text-amber-900'
                            }`}
                          >
                            {activeAttempt.execution.satisfiesOrganizerBrief ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>
                              {activeAttempt.execution.satisfiesOrganizerBrief
                                ? 'Satisfies organizer’s brief'
                                : 'Organizer’s brief still incomplete'}
                            </span>
                          </div>
                          <p
                            className={`mt-2 text-xs leading-relaxed break-words ${
                              activeAttempt.execution.satisfiesOrganizerBrief
                                ? 'text-emerald-950'
                                : 'text-amber-950'
                            }`}
                          >
                            {activeAttempt.execution.organizerFeedback}
                          </p>
                        </div>
                      </section>

                      {/* Announcement + Claim-by-Claim Evidence Check (D1–D3) */}
                      <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-500">
                              Drafted student announcement · Sources checked:{' '}
                              {activeAttempt.execution.docPackIds.join(', ')}
                            </p>
                            <h3 className="mt-0.5 font-display text-lg font-bold text-slate-950">
                              Assistant’s Answer &amp; Evidence Check
                            </h3>
                          </div>
                          <span className="text-xs font-medium text-slate-600">
                            {activeAttempt.plan.requestedQuotesInPrompt
                              ? 'Quotes requested in your prompt'
                              : 'Citations shown by app default'}
                          </span>
                        </div>

                        {/* Verifiable Student Announcement */}
                        <div className="rounded-lg border border-stone-200 bg-[#FAF9F5] p-4">
                          <p className="text-xs font-semibold text-slate-600">
                            Student Announcement (3-document pack)
                          </p>
                          <p className="mt-1.5 text-sm leading-relaxed text-slate-950 break-words">
                            {activeAttempt.execution.announcementText}
                          </p>
                        </div>

                        {/* Claim-by-claim verifiable evidence */}
                        <div className="space-y-3">
                          <p className="text-xs font-semibold text-slate-900">
                            Claim-by-claim evidence check
                          </p>
                          {activeAttempt.execution.claims.map((claim) => {
                            const statusMeta = getClaimStatusMeta(claim.status);
                            return (
                              <div
                                key={claim.topic}
                                className={`rounded-lg border p-4 space-y-2.5 ${statusMeta.cardClass}`}
                              >
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <h4 className="text-sm font-bold text-slate-950">
                                    {claim.label}:{' '}
                                    <span className="font-semibold text-indigo-900">
                                      {claim.valueSummary}
                                    </span>
                                  </h4>
                                  <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                                    {statusMeta.label}
                                  </span>
                                </div>

                                <p className="text-xs leading-relaxed text-slate-700 break-words">
                                  {claim.statement}
                                </p>

                                {claim.condition && (
                                  <p className="rounded-md border border-indigo-200 bg-white px-3 py-2 text-xs text-indigo-950">
                                    <strong className="font-semibold">Condition preserved:</strong>{' '}
                                    {claim.condition}
                                  </p>
                                )}

                                {claim.citations.length > 0 ? (
                                  <div className="space-y-2 pt-1">
                                    {claim.citations.map((cit, idx) => (
                                      <div
                                        key={`${claim.topic}-${cit.docId}-${idx}`}
                                        className="rounded-md border border-slate-200 bg-slate-50/90 p-3 text-xs space-y-2"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="font-semibold text-slate-900">
                                            {cit.docId} · {cit.docTitle} ({cit.dateLabel})
                                          </span>
                                          <span className="text-[11px] font-medium text-emerald-700">
                                            {cit.validation.valid
                                              ? 'Exact quote verified'
                                              : 'Citation check failed'}
                                          </span>
                                        </div>
                                        <blockquote className="text-slate-700 italic break-words whitespace-normal">
                                          “{cit.quote}”
                                        </blockquote>
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                          <span className="text-[11px] text-slate-500">
                                            {claim.citationCreditSource === 'prompt'
                                              ? 'Requested by your prompt'
                                              : 'Supplied by app for verification'}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) =>
                                              openCitationInspector(
                                                cit,
                                                claim.label,
                                                e.currentTarget
                                              )
                                            }
                                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50 cursor-pointer"
                                          >
                                            <Quote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            <span>Inspect quote in {cit.docId}</span>
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-amber-900">
                                    No supporting quote exists in the allowed documents — flagged honestly rather than guessing.
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Organizer Brief Checklist */}
                        <div className="border-t border-slate-100 pt-4">
                          <p className="text-xs font-semibold text-slate-900">
                            Organizer’s brief checklist (4 items)
                          </p>
                          <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {activeAttempt.execution.organizerChecks.map((chk) => (
                              <li
                                key={chk.id}
                                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                              >
                                <div className="flex items-center gap-1.5 font-semibold">
                                  {chk.passed ? (
                                    <CheckCircle2
                                      className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <AlertCircle
                                      className="h-3.5 w-3.5 shrink-0 text-amber-700"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span
                                    className={
                                      chk.passed ? 'text-emerald-900' : 'text-slate-900'
                                    }
                                  >
                                    {chk.label}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 break-words">
                                  {chk.detail}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Direct Next-Step Action Bar */}
                        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                          <button
                            type="button"
                            onClick={jumpToPromptEditor}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Revise prompt</span>
                          </button>

                          {attempts.length >= 2 && (
                            <button
                              type="button"
                              onClick={openCompareView}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 whitespace-nowrap cursor-pointer"
                            >
                              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Compare attempts ({attempts.length})</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={jumpToNewEvidence}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50/70 px-4 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
                          >
                            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {activeAttempt.newEvidenceCheck
                                ? 'View "New evidence" round'
                                : 'Try "New evidence" round'}
                            </span>
                          </button>
                        </div>
                      </section>

                      {/* 3. "New evidence" round (D4 arrives) */}
                      <section
                        ref={newEvidenceRef}
                        className="rounded-xl border border-indigo-200 bg-white p-5 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <Sparkles
                              className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700"
                              aria-hidden="true"
                            />
                            <div>
                              <h3 className="font-display text-base font-bold text-slate-950">
                                New evidence round · D4 arrives
                              </h3>
                              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                A fourth document just arrived from the organizer. Predict which part of your announcement will change, then rerun your saved prompt on D1–D4. Your original 3-document result above stays intact.
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* D4 Document Card */}
                        <article className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 text-xs">
                          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                            <p className="font-bold text-indigo-950">
                              {RESEARCH_NEW_EVIDENCE_DOC.id} · {RESEARCH_NEW_EVIDENCE_DOC.title}
                            </p>
                            <span className="font-mono text-[11px] text-indigo-800">
                              {RESEARCH_NEW_EVIDENCE_DOC.dateLabel} · New evidence
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-slate-900 break-words">
                            “{RESEARCH_NEW_EVIDENCE_DOC.body}”
                          </p>
                        </article>

                        {/* Step 1: Prediction */}
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            1. Before rerunning, predict which part of your answer changes:
                          </p>
                          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {NEW_EVIDENCE_PREDICTIONS.map((opt) => {
                              const active = selectedPrediction === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setSelectedPrediction(opt.value)}
                                  className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                                    active
                                      ? 'border-indigo-700 bg-indigo-50 text-indigo-950'
                                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                                  }`}
                                >
                                  <span className="block text-xs font-bold">{opt.label}</span>
                                  <span className="mt-1 block text-[11px] text-slate-600">
                                    {opt.hint}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <button
                            type="button"
                            disabled={!selectedPrediction}
                            onClick={handleRunNewEvidence}
                            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <FileSearch className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {activeAttempt.newEvidenceCheck
                                ? 'Update prediction & rerun on D1–D4'
                                : 'Rerun saved prompt with D1–D4'}
                            </span>
                          </button>
                        </div>

                        {/* Step 2: Updated D1–D4 Result */}
                        {activeAttempt.newEvidenceCheck && (
                          <div className="space-y-4 border-t border-slate-200 pt-4">
                            <div
                              className={`rounded-lg border p-4 text-xs leading-relaxed ${
                                activeAttempt.newEvidenceCheck.predictionCorrect
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                                  : 'border-amber-200 bg-amber-50/70 text-amber-950'
                              }`}
                            >
                              <p className="font-semibold">
                                {activeAttempt.newEvidenceCheck.predictionCorrect
                                  ? 'Prediction matched!'
                                  : 'Look closely at what actually changed:'}
                              </p>
                              <p className="mt-1 break-words">
                                {activeAttempt.newEvidenceCheck.explanation}
                              </p>
                            </div>

                            <div className="rounded-lg border border-indigo-200 bg-[#FAF9F5] p-4 space-y-2">
                              <p className="text-xs font-semibold text-indigo-900">
                                Updated Student Announcement (D1–D4)
                              </p>
                              <p className="text-sm leading-relaxed text-slate-950 break-words">
                                {activeAttempt.newEvidenceCheck.updatedExecution.announcementText}
                              </p>
                            </div>

                            {/* Inspect D4 citation directly */}
                            <div className="space-y-2.5">
                              {activeAttempt.newEvidenceCheck.updatedExecution.claims.map((c) => {
                                const d4Cit = c.citations.find((cit) => cit.docId === 'D4');
                                return (
                                  <div
                                    key={`d4-${c.topic}`}
                                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5"
                                  >
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                      <span className="font-semibold text-slate-900">
                                        {c.label}: {c.valueSummary}
                                      </span>
                                      <span className="text-[11px] font-medium text-indigo-800">
                                        {getClaimStatusMeta(c.status).label}
                                      </span>
                                    </div>
                                    {c.condition && (
                                      <p className="text-indigo-950">
                                        <strong className="font-semibold">Condition:</strong>{' '}
                                        {c.condition}
                                      </p>
                                    )}
                                    {d4Cit && (
                                      <div className="pt-1">
                                        <button
                                          type="button"
                                          onClick={(e) =>
                                            openCitationInspector(
                                              d4Cit,
                                              `${c.label} (New evidence)`,
                                              e.currentTarget
                                            )
                                          }
                                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50 cursor-pointer"
                                        >
                                          <Quote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                          <span>Inspect quote in D4</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {activeAttempt.satisfiesOrganizerBrief && (
                              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
                                <p className="text-xs font-medium text-emerald-950">
                                  Mission complete! You verified source updates, exact citations, missing evidence, and conditional new evidence.
                                </p>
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
                          </div>
                        )}
                      </section>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bonus Lab: Live Google Search Grounding */}
        <WebGroundingPanel />
      </div>

      {/* Modal 1: Source Passage Inspector (Highlights exact supporting quote + strict focus return) */}
      {inspectedCitation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="citation-inspector-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={closeCitationInspector}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-stone-200 bg-white p-5 sm:p-6 text-slate-900 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-700">
                  Source Passage Inspector · {inspectedCitation.claimLabel}
                </p>
                <h2
                  id="citation-inspector-title"
                  className="mt-0.5 font-display text-lg font-bold text-slate-950 break-words"
                >
                  {inspectedCitation.document.id} · {inspectedCitation.document.title} (
                  {inspectedCitation.document.dateLabel})
                </h2>
              </div>
              <button
                ref={closeCitationBtnRef}
                type="button"
                aria-label="Close source passage inspector"
                onClick={closeCitationInspector}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-stone-200 bg-[#FAF9F5] p-4">
              <p className="text-xs font-semibold text-slate-600">
                Full document text with highlighted supporting quote
              </p>
              <p className="mt-2 text-sm leading-relaxed text-slate-900 break-words whitespace-normal">
                {renderHighlightedPassage(
                  inspectedCitation.document.body,
                  inspectedCitation.citation.quote
                )}
              </p>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 break-words">
              <strong className="font-semibold">Verification check:</strong>{' '}
              {inspectedCitation.citation.validation.reason}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={closeCitationInspector}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Close inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Quick-Reopen Source Document Reader (Phone & Desktop) */}
      {sourcesDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sources-reader-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={closeSourcesReader}
        >
          <div
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-stone-200 bg-white p-5 sm:p-6 text-slate-900 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2
                  id="sources-reader-title"
                  className="font-display text-lg font-bold text-slate-950"
                >
                  Robotics Workshop Source Documents
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Your prompt draft stays saved while you inspect these documents.
                </p>
              </div>
              <button
                ref={closeSourcesBtnRef}
                type="button"
                aria-label="Close source documents reader"
                onClick={closeSourcesReader}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {(activeAttempt?.newEvidenceCheck
                ? RESEARCH_EXPANDED_DOCUMENTS
                : RESEARCH_BASE_DOCUMENTS
              ).map((doc) => (
                <article
                  key={doc.id}
                  className={`rounded-lg border p-4 text-xs ${
                    doc.isNewEvidence
                      ? 'border-indigo-200 bg-indigo-50/50'
                      : 'border-stone-200 bg-[#FAF9F5]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-bold text-slate-950">
                      {doc.id} · {doc.title}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-600">
                      {doc.dateLabel}
                      {doc.isNewEvidence ? ' · New evidence' : ''}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-800 break-words">
                    “{doc.body}”
                  </p>
                </article>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={closeSourcesReader}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 cursor-pointer"
              >
                Back to workspace
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
