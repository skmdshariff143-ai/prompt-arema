import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Maximize2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApiRequestError,
  requestCreativePoster,
  requestCreativeReview,
} from '../../api/client';
import {
  evaluateDemoPoster,
  evaluatePosterPrompt,
  parseDemoPosterSpec,
  renderDemoPosterToDataUrl,
} from '../../engines/posterEngine';
import { getMissionById } from '../../missions/registry';
import { loadPosterImage, savePosterImage } from '../../storage/posterDb';
import {
  CheckVerdict,
  CriterionFeedback,
  GenerationMode,
  PosterAttempt,
  SkillId,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';

interface CreativeStudioWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: PosterAttempt[];
  onSaveAttempt: (attempt: PosterAttempt) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  onGoNext: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  imageModel: string;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type MobileStep = 'brief' | 'create' | 'test' | 'compare';

export const CreativeStudioWorld: React.FC<CreativeStudioWorldProps> = ({
  prompt,
  onPromptChange,
  attempts,
  onSaveAttempt,
  onRecordSkill,
  onMissionComplete,
  onGoNext,
  mode,
  onModeChange,
  textModel,
  imageModel,
  showThoughtProcess,
  onToggleThoughtProcess,
}) => {
  const mission = getMissionById('creative')!;
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [rightTab, setRightTab] = useState<'studio' | 'compare'>('studio');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);
  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const activeAttempt =
    attempts.find((a) => a.id === selectedAttemptId) ?? attempts[attempts.length - 1] ?? null;

  // Hydrate persisted poster images from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const updates: Record<string, string> = {};
      for (const att of attempts) {
        if (!imageMap[att.imageKey]) {
          const loaded = await loadPosterImage(att.imageKey);
          if (loaded) {
            updates[att.imageKey] = loaded;
          } else if (att.demoSpec) {
            // Re-render deterministically from saved demoSpec if IndexedDB was cleared
            updates[att.imageKey] = renderDemoPosterToDataUrl(att.demoSpec);
          }
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setImageMap((prev) => ({ ...prev, ...updates }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempts]);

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

  const handleGeneratePoster = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    setErrorState(null);

    try {
      const promptFeedback = evaluatePosterPrompt(trimmed);
      const allPromptCriteriaMet = promptFeedback.every((c) => c.verdict === 'Met');

      let imageDataUrl = '';
      let imageFeedback: CriterionFeedback[] = [];
      let understoodSummary = '';
      let overallNote = '';
      let usedMode: GenerationMode = activeMode;
      let reviewMode: GenerationMode = activeMode;
      let usedImageModel = 'local-demo-composer';
      let usedReviewModel = 'local-demo-properties';
      let demoSpec = undefined;

      if (activeMode === 'live-ai') {
        // Step 1: Generate live poster image
        const genRes = await requestCreativePoster(trimmed, imageModel);
        imageDataUrl = genRes.imageDataUrl;
        usedImageModel = genRes.modelUsed;
        usedMode = 'live-ai';

        // Step 2: Review actual rendered image with vision model
        try {
          const revRes = await requestCreativeReview(trimmed, imageDataUrl, textModel);
          imageFeedback = revRes.imageFeedback;
          understoodSummary = revRes.understoodSummary;
          overallNote = revRes.overallNote;
          reviewMode = 'live-ai';
          usedReviewModel = revRes.modelUsed;
        } catch {
          // If vision review failed after live generation succeeded, label accurately
          reviewMode = 'demo';
          usedReviewModel = 'review-unavailable';
          understoodSummary = 'Generated a live AI poster, but automated vision review was unavailable.';
          overallNote =
            'Live vision check could not complete. Inspect the enlarged poster visually against the 4 checklist items.';
          imageFeedback = [
            {
              id: 'headline',
              label: 'Exact headline "TECH FEST"',
              verdict: 'Unclear',
              observation: 'Vision review unavailable—enlarge poster to verify spelling.',
            },
            {
              id: 'robot',
              label: 'One robot as the main subject',
              verdict: 'Unclear',
              observation: 'Vision review unavailable—enlarge poster to check subject count.',
            },
            {
              id: 'palette',
              label: 'Purple-and-gold palette',
              verdict: 'Unclear',
              observation: 'Vision review unavailable—enlarge poster to inspect palette.',
            },
            {
              id: 'qr_space',
              label: 'Clear lower-right QR space',
              verdict: 'Unclear',
              observation: 'Vision review unavailable—enlarge poster to inspect lower-right corner.',
            },
          ];
        }
      } else {
        // Clearly labeled Demo Poster mode using local canvas composition + known properties
        const seed = Math.floor(Date.now() % 1_000_000) + attempts.length * 137;
        demoSpec = parseDemoPosterSpec(trimmed, seed);
        imageDataUrl = renderDemoPosterToDataUrl(demoSpec);
        imageFeedback = evaluateDemoPoster(demoSpec);
        usedMode = 'demo';
        reviewMode = 'demo';
        understoodSummary = `Composed a local Demo Poster with headline "${demoSpec.headlineText}", ${demoSpec.robotCount} robot${demoSpec.robotCount === 1 ? '' : 's'}, ${demoSpec.primaryPalette} palette, and ${demoSpec.clearLowerRightQr ? 'a reserved clear lower-right QR zone' : 'unreserved graphics in the lower-right corner'}.`;
        overallNote =
          'Demo Poster checks verify the exact local composition properties used to draw this poster. Regenerating the same prompt shifts background accents to demonstrate that image generations can vary.';
      }

      const imageKey = `poster-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      await savePosterImage(imageKey, imageDataUrl);
      setImageMap((prev) => ({ ...prev, [imageKey]: imageDataUrl }));

      const allImageCriteriaMet = imageFeedback.every((c) => c.verdict === 'Met');

      const newAttempt: PosterAttempt = {
        id: `creative-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        reviewMode,
        imageModelUsed: usedImageModel,
        reviewModelUsed: usedReviewModel,
        understoodSummary,
        promptFeedback,
        imageFeedback,
        overallNote,
        allImageCriteriaMet,
        allPromptCriteriaMet,
        imageKey,
        demoSpec,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setRightTab('studio');
      setMobileStep('test');

      onRecordSkill('setting_goal', 'Created a Tech Fest poster in Creative Studio.');
      onRecordSkill('testing_output', 'Inspected prompt vs rendered poster feedback.');
      if (allPromptCriteriaMet) {
        onRecordSkill(
          'describing_constraints',
          'Included exact headline, single subject, palette, and corner spacing constraints.'
        );
      }
      if (attempts.length >= 1 && attempts[attempts.length - 1].prompt.trim() !== trimmed) {
        onRecordSkill(
          'revising_instruction',
          'Revised the Creative Studio poster prompt after reviewing checklist evidence.'
        );
      }
      if (allImageCriteriaMet) {
        onMissionComplete();
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message:
            'Live poster generation failed. Your prompt is preserved—retry Live AI or switch to Demo Poster mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderVerdictBadge = (verdict: CheckVerdict) => {
    if (verdict === 'Met') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Met</span>
        </span>
      );
    }
    if (verdict === 'Missed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Missed</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Unclear</span>
      </span>
    );
  };

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!activeAttempt) {
      return {
        tip: 'Specify all four print requirements clearly: exact quoted headline "TECH FEST", one robot, purple-and-gold colors, and an empty lower-right corner for the QR code.',
        checkHow: 'Generate your poster to see separate Prompt Feedback and Image Feedback.',
      };
    }
    const missedPrompt = activeAttempt.promptFeedback.find((c) => c.verdict !== 'Met');
    const missedImage = activeAttempt.imageFeedback.find((c) => c.verdict !== 'Met');

    if (missedPrompt) {
      return {
        tip: `Your prompt is missing or vague on "${missedPrompt.label}". Add an explicit instruction for it in plain English.`,
        checkHow: 'Regenerate and verify that both Prompt Feedback and Image Feedback mark it as Met.',
      };
    }
    if (missedImage) {
      return {
        tip: `Your prompt already gave a clear instruction for "${missedImage.label}" (full prompt credit!), but this rendered image missed it. Try regenerating or making that placement even more prominent.`,
        checkHow: 'Remember: regenerating the exact same prompt can produce a different image—compare both versions side by side.',
      };
    }
    return {
      tip: 'All four poster criteria are Met! Enlarge the poster to inspect the final composition, compare earlier versions, or head into Fighter Arena.',
      checkHow: 'Try clicking "Regenerate same prompt" once if you want to see how layout variations occur.',
    };
  };

  const coach = getCoachGuidance();

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => {
    const imgMet = a.imageFeedback.filter((f) => f.verdict === 'Met').length;
    const promptMet = a.promptFeedback.filter((f) => f.verdict === 'Met').length;
    const url = imageMap[a.imageKey];
    return {
      id: a.id,
      attemptNumber: a.attemptNumber,
      prompt: a.prompt,
      modeLabel: a.mode === 'live-ai' ? `Live AI (${a.imageModelUsed})` : 'Demo Poster',
      understoodSummary: a.understoodSummary,
      outcomeSummary: `Prompt: ${promptMet}/4 Met · Image: ${imgMet}/4 Met (${a.reviewMode === 'live-ai' ? 'Live AI vision' : 'Demo properties'})`,
      outcomeSignature: a.imageFeedback.map((f) => `${f.id}:${f.verdict}`).join('|'),
      passed: a.allImageCriteriaMet,
      visualPreview: url ? (
        <img
          src={url}
          alt={`Poster attempt ${a.attemptNumber}`}
          referrerPolicy="no-referrer"
          className="mx-auto aspect-3/4 max-h-56 rounded-lg border border-slate-200 object-cover"
        />
      ) : null,
    };
  });

  const activeImageUrl = activeAttempt ? imageMap[activeAttempt.imageKey] : null;

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#F6F5F8] studio-dot-grid pb-14">
      <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
        {/* Mobile 4-Step Switcher */}
        <div className="mb-5 lg:hidden">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(
              [
                ['brief', 'Brief'],
                ['create', 'Create'],
                ['test', 'Review'],
                ['compare', 'Compare'],
              ] as const
            ).map(([stepId, label]) => (
              <button
                key={stepId}
                type="button"
                onClick={() => setMobileStep(stepId)}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mobileStep === stepId
                    ? 'bg-violet-800 text-white'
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
                submitLabel={
                  mode === 'demo'
                    ? 'Compose Demo Poster'
                    : attempts.length === 0
                      ? 'Generate poster'
                      : 'Generate new poster'
                }
                onSubmit={handleGeneratePoster}
                errorState={errorState}
                onClearError={() => setErrorState(null)}
                accentButtonClass="bg-violet-800 hover:bg-violet-900 text-white"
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
                  onClick={() => setRightTab('studio')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'studio'
                      ? 'bg-violet-800 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Poster & Inspection
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('compare')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rightTab === 'compare'
                      ? 'bg-violet-800 text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Compare Posters ({attempts.length})
                </button>
              </div>

              {activeAttempt && rightTab === 'studio' && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleGeneratePoster(activeAttempt.mode)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Regenerate unchanged prompt</span>
                </button>
              )}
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
                  ? rightTab === 'studio'
                    ? 'block space-y-6'
                    : 'block lg:hidden space-y-6'
                  : rightTab === 'studio'
                    ? 'hidden lg:block space-y-6'
                    : 'hidden'
              }
            >
              {!activeAttempt ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/85 p-10 text-center">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Your poster easel is ready
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                    Write your poster prompt on the left. You can generate with Live AI or switch to <strong>Demo Poster</strong> mode to compose and inspect a local poster immediately.
                  </p>
                </div>
              ) : (
                <>
                  {/* Poster Easel + What AI Understood */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-950">
                          Poster Attempt #{activeAttempt.attemptNumber}
                        </h2>
                        <p className="text-xs text-slate-600">
                          Generation:{' '}
                          <strong>
                            {activeAttempt.mode === 'live-ai'
                              ? `Live AI (${activeAttempt.imageModelUsed})`
                              : 'Demo Poster (Local canvas elements)'}
                          </strong>{' '}
                          · Review:{' '}
                          <strong>
                            {activeAttempt.reviewMode === 'live-ai'
                              ? `Live AI Vision (${activeAttempt.reviewModelUsed})`
                              : 'Demo checks (known local properties)'}
                          </strong>
                        </p>
                      </div>

                      {activeImageUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomedImageUrl(activeImageUrl)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Enlarge & inspect</span>
                        </button>
                      )}
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
                      {/* Large inspectable poster */}
                      <div className="md:col-span-6">
                        {activeImageUrl ? (
                          <button
                            type="button"
                            onClick={() => setZoomedImageUrl(activeImageUrl)}
                            aria-label="Enlarge poster for closer inspection"
                            className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 cursor-zoom-in"
                          >
                            <img
                              src={activeImageUrl}
                              alt={`Tech Fest poster attempt ${activeAttempt.attemptNumber}`}
                              referrerPolicy="no-referrer"
                              className="w-full aspect-3/4 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="flex aspect-3/4 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500">
                            Loading poster...
                          </div>
                        )}
                      </div>

                      {/* What AI Understood + Non-determinism note */}
                      <div className="space-y-4 md:col-span-6">
                        <div>
                          <h3 className="text-xs font-semibold text-slate-900">
                            What the AI understood
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-slate-700">
                            {activeAttempt.understoodSummary}
                          </p>
                        </div>

                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                          <p className="font-semibold text-slate-900">Review summary</p>
                          <p className="mt-1">{activeAttempt.overallNote}</p>
                        </div>

                        <p className="text-xs leading-relaxed text-slate-500">
                          Note on variation: Image generation is not identical every time. Regenerating an unchanged prompt can shift layout, lettering, or spacing—compare versions below to see what changed.
                        </p>

                        {activeAttempt.allImageCriteriaMet && (
                          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
                            <p className="font-display text-sm font-bold text-emerald-950">
                              All 4 poster criteria Met!
                            </p>
                            <button
                              type="button"
                              onClick={onGoNext}
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                            >
                              <span>Continue to Fighter Arena</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Preserved Earlier Images Strip */}
                    {attempts.length > 1 && (
                      <div className="mt-5 border-t border-slate-200 pt-4">
                        <p className="text-xs font-semibold text-slate-700">
                          Earlier attempts (saved locally)
                        </p>
                        <div className="mt-2.5 flex gap-3 overflow-x-auto pb-1">
                          {attempts.map((att) => {
                            const thumb = imageMap[att.imageKey];
                            const isSelected = att.id === activeAttempt.id;
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => setSelectedAttemptId(att.id)}
                                className={`shrink-0 rounded-lg border p-1.5 text-left transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-violet-700 bg-violet-50'
                                    : 'border-slate-200 bg-white hover:border-slate-400'
                                }`}
                              >
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={`Attempt ${att.attemptNumber}`}
                                    referrerPolicy="no-referrer"
                                    className="h-20 w-15 rounded object-cover"
                                  />
                                ) : (
                                  <div className="h-20 w-15 rounded bg-slate-100" />
                                )}
                                <p className="mt-1 text-center text-[11px] font-semibold text-slate-800 tabular-nums">
                                  #{att.attemptNumber}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Separate Prompt Feedback vs Image Feedback */}
                  <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-950">
                        Separate prompt check vs rendered image check
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        You get credit for writing a clear instruction even if the image generator misses or misspells it.
                      </p>
                    </div>

                    <ThoughtProcessInspector
                      enabled={showThoughtProcess}
                      onToggle={onToggleThoughtProcess}
                      sourceLabel={
                        activeAttempt.mode === 'live-ai'
                          ? `Live AI · ${activeAttempt.imageModelUsed} / ${activeAttempt.reviewModelUsed}`
                          : 'Demo Poster · Local composition parser'
                      }
                      schemaName={activeAttempt.demoSpec ? 'PosterSpec' : 'PosterReviewSchema'}
                      fields={
                        activeAttempt.demoSpec
                          ? [
                              {
                                key: 'headlineText',
                                label: 'Parsed headline text',
                                value: activeAttempt.demoSpec.includeHeadline
                                  ? `"${activeAttempt.demoSpec.headlineText}"`
                                  : '(none)',
                              },
                              {
                                key: 'robotCount',
                                label: 'Robot subject count',
                                value: `${activeAttempt.demoSpec.robotCount} (${activeAttempt.demoSpec.robotStyle})`,
                              },
                              {
                                key: 'primaryPalette',
                                label: 'Color palette',
                                value: activeAttempt.demoSpec.primaryPalette,
                              },
                              {
                                key: 'clearLowerRightQr',
                                label: 'Lower-right QR zone reserved',
                                value: String(activeAttempt.demoSpec.clearLowerRightQr),
                              },
                              {
                                key: 'layoutSeed',
                                label: 'Variation seed',
                                value: String(activeAttempt.demoSpec.layoutSeed),
                              },
                            ]
                          : activeAttempt.imageFeedback.map((item) => ({
                              key: item.id,
                              label: item.label,
                              value: item.verdict,
                              note: item.observation,
                            }))
                      }
                      rawSchema={
                        activeAttempt.demoSpec
                          ? {
                              mode: activeAttempt.mode,
                              compositionSpec: activeAttempt.demoSpec,
                              promptVerdicts: Object.fromEntries(
                                activeAttempt.promptFeedback.map((f) => [f.id, f.verdict])
                              ),
                              imageVerdicts: Object.fromEntries(
                                activeAttempt.imageFeedback.map((f) => [f.id, f.verdict])
                              ),
                            }
                          : {
                              mode: activeAttempt.mode,
                              reviewMode: activeAttempt.reviewMode,
                              promptVerdicts: Object.fromEntries(
                                activeAttempt.promptFeedback.map((f) => [f.id, f.verdict])
                              ),
                              imageVerdicts: Object.fromEntries(
                                activeAttempt.imageFeedback.map((f) => [
                                  f.id,
                                  { verdict: f.verdict, observation: f.observation },
                                ])
                              ),
                            }
                      }
                    />

                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Column 1: Prompt Feedback */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs font-bold text-slate-900">
                          1. Your prompt instructions
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Checks whether your words stated each requirement clearly.
                        </p>
                        <ul className="mt-3 space-y-3">
                          {activeAttempt.promptFeedback.map((item) => (
                            <li key={item.id} className="border-t border-slate-200/80 pt-2.5 first:border-t-0 first:pt-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">
                                  {item.label}
                                </span>
                                {renderVerdictBadge(item.verdict)}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                {item.observation}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Column 2: Rendered Image Feedback */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs font-bold text-slate-900">
                          2. Rendered poster inspection
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Source:{' '}
                          {activeAttempt.reviewMode === 'live-ai'
                            ? `Live AI vision review (${activeAttempt.reviewModelUsed})`
                            : 'Demo poster known composition properties'}
                        </p>
                        <ul className="mt-3 space-y-3">
                          {activeAttempt.imageFeedback.map((item) => (
                            <li key={item.id} className="border-t border-slate-200/80 pt-2.5 first:border-t-0 first:pt-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">
                                  {item.label}
                                </span>
                                {renderVerdictBadge(item.verdict)}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                {item.observation}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Enlarge & Inspect Lightbox */}
      {zoomedImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged poster inspection"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          onClick={() => setZoomedImageUrl(null)}
        >
          <div
            className="relative max-h-[92vh] max-w-2xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1 text-xs text-slate-200">
              <span>Inspect headline spelling, robot subject, palette, and lower-right QR space</span>
              <button
                type="button"
                aria-label="Close enlarged poster"
                onClick={() => setZoomedImageUrl(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomedImageUrl}
              alt="Enlarged Tech Fest poster"
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto mx-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
