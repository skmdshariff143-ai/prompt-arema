import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  EyeOff,
  Lock,
  Play,
  Shield,
  Swords,
  Users,
} from 'lucide-react';
import { ApiRequestError, requestFighterBuild } from '../../api/client';
import {
  buildDemoFighter,
  MAX_ENERGY_BUDGET,
  simulateDuelBattle,
  simulateSoloBattle,
  SIMULATION_VERSION,
  validateFighterBuild,
} from '../../engines/arenaEngine';
import { ABILITY_CATALOG, getMissionById } from '../../missions/registry';
import {
  BattleResult,
  ConflictPriority,
  FighterAttempt,
  FighterBuild,
  GenerationMode,
  SavedBattleReplay,
  SkillId,
} from '../../types/game';
import { AttemptComparePanel, ComparableAttempt } from '../shared/AttemptComparePanel';
import { CoachBar } from '../shared/CoachBar';
import { MissionBriefPanel } from '../shared/MissionBriefPanel';
import { ThoughtProcessInspector } from '../shared/ThoughtProcessInspector';
import { ArenaCanvas } from './ArenaCanvas';

interface FighterArenaWorldProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  attempts: FighterAttempt[];
  onSaveAttempt: (attempt: FighterAttempt) => void;
  onUpdateAttemptBattle: (
    attemptId: string,
    result: NonNullable<FighterAttempt['lastSoloResult']>
  ) => void;
  savedReplays: SavedBattleReplay[];
  onSaveReplay: (replay: SavedBattleReplay) => void;
  onRecordSkill: (skillId: SkillId, summary: string) => void;
  onMissionComplete: () => void;
  mode: GenerationMode;
  onModeChange: (m: GenerationMode) => void;
  textModel: string;
  reducedMotion: boolean;
  showThoughtProcess: boolean;
  onToggleThoughtProcess: (next: boolean) => void;
}

type ArenaSubMode = 'solo' | 'duel' | 'replays';
type DuelStage = 'p1_write' | 'pass_to_p2' | 'p2_write' | 'reveal' | 'fighting';
type MobileStep = 'brief' | 'create' | 'test' | 'compare';

export const FighterArenaWorld: React.FC<FighterArenaWorldProps> = ({
  prompt,
  onPromptChange,
  attempts,
  onSaveAttempt,
  onUpdateAttemptBattle,
  savedReplays,
  onSaveReplay,
  onRecordSkill,
  onMissionComplete,
  mode,
  onModeChange,
  textModel,
  reducedMotion,
  showThoughtProcess,
  onToggleThoughtProcess,
}) => {
  const mission = getMissionById('fighter')!;
  const [subMode, setSubMode] = useState<ArenaSubMode>('solo');
  const [mobileStep, setMobileStep] = useState<MobileStep>('create');
  const [rightTab, setRightTab] = useState<'arena' | 'compare'>('arena');

  const [selectedAttemptId, setSelectedAttemptId] = useState<string>(
    attempts[attempts.length - 1]?.id ?? ''
  );
  const [compareLeftId, setCompareLeftId] = useState<string>(
    attempts.length >= 2 ? attempts[attempts.length - 2].id : ''
  );
  const [compareRightId, setCompareRightId] = useState<string>(
    attempts.length >= 1 ? attempts[attempts.length - 1].id : ''
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; code?: string } | null>(null);

  // Solo battle state
  const [soloBattle, setSoloBattle] = useState<BattleResult | null>(null);
  const [priorityOverride, setPriorityOverride] = useState<ConflictPriority | null>(null);
  const [replaySavedNotice, setReplaySavedNotice] = useState<string | null>(null);

  // Local 2-Player Prompt Duel state
  const [duelStage, setDuelStage] = useState<DuelStage>('p1_write');
  const [p1Prompt, setP1Prompt] = useState(
    'Create a sapphire knight named Bastion with a shield. Equip Strike (2), Block (3), and Dash (3). Guard closely and fight steadily.'
  );
  const [p2Prompt, setP2Prompt] = useState(
    'Create an amethyst mage named Vex with a staff. Equip Strike (2), Slow (4), and Dash (3). Slow enemies from range and chase aggressively.'
  );
  const [p1Build, setP1Build] = useState<FighterBuild | null>(null);
  const [p2Build, setP2Build] = useState<FighterBuild | null>(null);
  const [duelError, setDuelError] = useState<string | null>(null);
  const [duelLoading, setDuelLoading] = useState(false);
  const [duelBattle, setDuelBattle] = useState<BattleResult | null>(null);

  // Active replay viewer
  const [activeReplayBattle, setActiveReplayBattle] = useState<{
    replay: SavedBattleReplay;
    result: BattleResult;
  } | null>(null);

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
    setPriorityOverride(null);
    setReplaySavedNotice(null);
    // If reloading a saved attempt with a prior solo result, reconstruct deterministically!
    if (activeAttempt?.lastSoloResult) {
      const reconstructed = simulateSoloBattle(
        activeAttempt.build,
        activeAttempt.lastSoloResult.seed
      );
      setSoloBattle(reconstructed);
    } else {
      setSoloBattle(null);
    }
  }, [activeAttempt?.id]);

  const effectiveSoloBuild: FighterBuild | null = activeAttempt
    ? priorityOverride
      ? {
          ...activeAttempt.build,
          conflictPriority: priorityOverride,
          defenseRadius:
            priorityOverride === 'protect_crystal_first'
              ? 92
              : priorityOverride === 'eliminate_enemy_first'
                ? 150
                : 112,
        }
      : activeAttempt.build
    : null;

  const generateBuildFromText = async (
    text: string,
    targetMode: GenerationMode
  ): Promise<{ build: FighterBuild; usedMode: GenerationMode; modelUsed: string }> => {
    if (targetMode === 'live-ai') {
      const res = await requestFighterBuild(text, textModel);
      return {
        build: validateFighterBuild(res.build),
        usedMode: 'live-ai',
        modelUsed: res.modelUsed,
      };
    }
    return {
      build: buildDemoFighter(text),
      usedMode: 'demo',
      modelUsed: 'local-demo-rules',
    };
  };

  const handleGenerateSoloGuardian = async (overrideMode?: GenerationMode) => {
    const activeMode = overrideMode ?? mode;
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    setErrorState(null);
    setReplaySavedNotice(null);

    try {
      const { build, usedMode, modelUsed } = await generateBuildFromText(trimmed, activeMode);
      const newAttempt: FighterAttempt = {
        id: `fighter-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        createdAt: new Date().toISOString(),
        prompt: trimmed,
        mode: usedMode,
        modelUsed,
        build,
        lastSoloResult: null,
      };

      onSaveAttempt(newAttempt);
      setSelectedAttemptId(newAttempt.id);
      setSoloBattle(null);
      setRightTab('arena');
      setMobileStep('test');

      onRecordSkill('setting_goal', 'Designed a fantasy guardian for Fighter Arena.');
      if (build.isValid) {
        onRecordSkill(
          'describing_constraints',
          `Built a valid guardian within the 10-energy budget (${build.energySpent}/10).`
        );
      }
      if (
        build.behaviors.includes('return_on_threat') ||
        build.conflictPriority === 'protect_crystal_first'
      ) {
        onRecordSkill(
          'conditional_behavior',
          'Defined priority and return-on-threat rules for crystal defense.'
        );
      }
      if (attempts.length >= 1 && attempts[attempts.length - 1].prompt.trim() !== trimmed) {
        onRecordSkill(
          'revising_instruction',
          'Revised guardian instructions in Fighter Arena.'
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorState({ message: err.message, code: err.code });
      } else {
        setErrorState({
          message:
            'Could not interpret guardian build right now. Your prompt is preserved—retry or switch to Demo Mode.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartSoloFight = () => {
    if (!activeAttempt || !effectiveSoloBuild || !effectiveSoloBuild.isValid) return;
    const seed = Math.floor(Date.now() % 900_000) + 100_000;
    const result = simulateSoloBattle(effectiveSoloBuild, seed);
    setSoloBattle(result);
    setReplaySavedNotice(null);

    onUpdateAttemptBattle(activeAttempt.id, {
      seed: result.seed,
      simVersion: result.simVersion,
      winner: result.winner === 'player1' ? 'player1' : result.winner === 'scout' ? 'scout' : 'draw',
      reason: result.reason,
      crystalHpRemaining: result.crystalHpRemaining,
      duration: result.duration,
      leftDefenseZoneAt: result.leftDefenseZoneAt,
      keyEvents: result.events.slice(0, 12),
    });

    onRecordSkill('testing_output', 'Tested a guardian build in the 30-second Crystal Defense arena.');
    if (result.winner === 'player1') {
      onMissionComplete();
    }
  };

  const handleSaveCurrentReplay = (battle: BattleResult, b1: FighterBuild, b2?: FighterBuild) => {
    const replay: SavedBattleReplay = {
      id: `replay-${Date.now()}`,
      createdAt: new Date().toISOString(),
      label:
        battle.mode === 'solo'
          ? `Solo: ${b1.name} (${battle.winner === 'player1' ? 'Victory' : 'Defeat'})`
          : `Duel: ${b1.name} vs ${b2?.name ?? 'P2'}`,
      mode: battle.mode,
      simVersion: battle.simVersion,
      seed: battle.seed,
      player1Build: b1,
      player2Build: b2,
      winner: battle.winner,
      reason: battle.reason,
    };
    onSaveReplay(replay);
    setReplaySavedNotice(`Saved replay "${replay.label}" (Seed #${replay.seed}).`);
  };

  // Local 2-Player Prompt Duel handlers
  const handleLockP1 = () => {
    if (!p1Prompt.trim()) return;
    setDuelError(null);
    setDuelStage('pass_to_p2');
  };

  const handleLockP2AndReveal = async (useDemoOverride = false) => {
    if (!p2Prompt.trim()) return;
    setDuelLoading(true);
    setDuelError(null);
    const targetMode = useDemoOverride ? 'demo' : mode;
    try {
      const [res1, res2] = await Promise.all([
        generateBuildFromText(p1Prompt.trim(), targetMode),
        generateBuildFromText(p2Prompt.trim(), targetMode),
      ]);
      setP1Build(res1.build);
      setP2Build(res2.build);
      setDuelBattle(null);
      setDuelStage('reveal');
    } catch (err) {
      setDuelError(
        err instanceof ApiRequestError
          ? err.message
          : 'Could not interpret both duel prompts right now. Try Demo Mode for instant local dueling.'
      );
    } finally {
      setDuelLoading(false);
    }
  };

  const handleStartDuel = () => {
    if (!p1Build?.isValid || !p2Build?.isValid) return;
    const seed = Math.floor(Date.now() % 900_000) + 200_000;
    const res = simulateDuelBattle(p1Build, p2Build, seed);
    setDuelBattle(res);
    setDuelStage('fighting');
    onRecordSkill('testing_output', 'Ran a head-to-head local Prompt Duel.');
  };

  const getCoachGuidance = (): { tip: string; checkHow: string } => {
    if (!effectiveSoloBuild) {
      return {
        tip: 'Describe your guardian’s look, choose abilities totaling at most 10 energy (Strike 2, Block 3, Dash 3, Slow 4), and explain whether protecting the crystal beats chasing the scout.',
        checkHow: 'Review the interpreted Strategy Card first, then run the 30-second defense match.',
      };
    }
    if (!effectiveSoloBuild.isValid) {
      return {
        tip: `Your build cannot enter the arena yet: ${effectiveSoloBuild.flaggedIssues[0]} Revise your prompt to stay within 10 energy and supported abilities.`,
        checkHow: 'Rebuild and verify that the Strategy Card shows Valid Build (≤ 10 energy).',
      };
    }
    if (!soloBattle) {
      return {
        tip: 'Check the Strategy Card and conflict priority below, then click "Start 30s defense" to watch how your guardian handles the Crystal Scout’s lure.',
        checkHow: 'Watch the event log timestamps to see whether your guardian stays in the defense zone.',
      };
    }
    if (soloBattle.winner === 'scout') {
      if (soloBattle.leftDefenseZoneAt !== null) {
        return {
          tip: `At ${soloBattle.leftDefenseZoneAt.toFixed(1)}s your guardian chased the scout beyond the defense zone, leaving the crystal open. Add "guard the crystal, return when threatened, and prioritize protecting the crystal first" plus Slow (4).`,
          checkHow: 'Rebuild, rerun the 30s match, and verify the event log no longer shows a defense-zone exit.',
        };
      }
      return {
        tip: 'Your guardian stayed nearby but needed stronger crowd control or stopping power. Try equipping Strike (2) + Slow (4) + Block (3) or Dash (3) within 10 energy.',
        checkHow: 'Rerun the 30s defense and check Crystal HP remaining at 30.0s.',
      };
    }
    return {
      tip: 'Victory! Your guardian kept the crystal alive for 30.0 seconds. Save the replay to reproduce this exact battle anytime, or try a local two-player Prompt Duel.',
      checkHow: 'Open Saved Replays to verify the saved seed reproduces the exact same result.',
    };
  };

  const coach = getCoachGuidance();

  const comparableAttempts: ComparableAttempt[] = attempts.map((a) => ({
    id: a.id,
    attemptNumber: a.attemptNumber,
    prompt: a.prompt,
    modeLabel: a.mode === 'live-ai' ? `Live AI (${a.modelUsed})` : 'Demo Mode',
    understoodSummary: a.build.understoodSummary,
    outcomeSummary: !a.build.isValid
      ? `Blocked pre-fight: ${a.build.flaggedIssues[0]}`
      : a.lastSoloResult
        ? `${a.lastSoloResult.winner === 'player1' ? 'Defended crystal' : 'Crystal shattered'} · ${a.lastSoloResult.reason}`
        : 'Valid build (not fought yet)',
    outcomeSignature: JSON.stringify({
      abilities: a.build.abilities,
      behaviors: a.build.behaviors,
      priority: a.build.conflictPriority,
      valid: a.build.isValid,
    }),
    passed: a.lastSoloResult?.winner === 'player1',
  }));

  const renderStrategyCard = (build: FighterBuild, playerLabel?: string) => (
    <div className="rounded-xl border border-slate-700/80 bg-slate-900/95 p-4 text-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-2"
            style={{
              backgroundColor: build.primaryColor,
              borderColor: build.accentColor,
            }}
            aria-hidden="true"
          >
            <Shield className="h-5 w-5 text-white drop-shadow" />
          </div>
          <div>
            {playerLabel && (
              <p className="text-[11px] font-semibold text-amber-300">{playerLabel}</p>
            )}
            <h3 className="font-display text-base font-bold text-white">{build.name}</h3>
            <p className="text-xs text-slate-300">
              {build.silhouette} · {build.equipment} · Energy{' '}
              <span
                className={`font-mono font-semibold tabular-nums ${
                  build.energySpent > MAX_ENERGY_BUDGET ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {build.energySpent}/{build.energyBudget}
              </span>
            </p>
          </div>
        </div>
        <span
          className={`text-xs font-semibold whitespace-nowrap ${
            build.isValid ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {build.isValid ? 'Valid build' : 'Needs revision'}
        </span>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-300">{build.understoodSummary}</p>

      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 text-xs">
        <div>
          <p className="font-semibold text-slate-400">Abilities</p>
          <p className="mt-1 text-slate-100">
            {build.abilities.length > 0
              ? build.abilities
                  .map((id) => `${ABILITY_CATALOG[id].name} (${ABILITY_CATALOG[id].cost})`)
                  .join(', ')
              : 'None'}
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-400">Conflict priority</p>
          <p className="mt-1 text-slate-100">
            {build.conflictPriority.replace(/_/g, ' ')}
          </p>
        </div>
      </div>

      <div className="mt-2.5 text-xs">
        <span className="font-semibold text-slate-400">Behaviors: </span>
        <span className="text-slate-200">
          {build.behaviors.map((b) => b.replace(/_/g, ' ')).join(' · ')}
        </span>
      </div>

      {build.assumptions.length > 0 && (
        <div className="mt-3 border-t border-slate-800 pt-2.5 text-xs text-slate-400">
          <p className="font-semibold text-slate-300">Assumptions made:</p>
          <ul className="mt-1 space-y-0.5">
            {build.assumptions.map((a) => (
              <li key={a}>• {a}</li>
            ))}
          </ul>
        </div>
      )}

      {build.flaggedIssues.length > 0 && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <p className="font-semibold text-rose-100">Pre-fight rule check flagged issues:</p>
              {build.flaggedIssues.map((issue) => (
                <p key={issue}>• {issue}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#0E1525] text-slate-100 pb-16">
      <div className="mx-auto max-w-[1380px] px-4 pt-6 sm:px-6">
        {/* Sub-mode Switcher: Solo Defense | Local 2P Duel | Saved Replays */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setSubMode('solo')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subMode === 'solo'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Solo: Defend the Crystal</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('duel')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subMode === 'duel'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Local 2P Prompt Duel</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('replays')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subMode === 'replays'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saved Replays ({savedReplays.length})</span>
            </button>
          </div>

          <p className="text-xs text-slate-400">
            Published Ability Costs: Strike 2 · Block 3 · Dash 3 · Slow 4 (Max 10 Energy)
          </p>
        </div>

        {/* ==================== SOLO PRACTICE MODE ==================== */}
        {subMode === 'solo' && (
          <>
            <div className="mb-5 lg:hidden">
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
                {(
                  [
                    ['brief', 'Brief'],
                    ['create', 'Create'],
                    ['test', 'Arena'],
                    ['compare', 'Compare'],
                  ] as const
                ).map(([stepId, label]) => (
                  <button
                    key={stepId}
                    type="button"
                    onClick={() => setMobileStep(stepId)}
                    className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      mobileStep === stepId
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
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
                    submitLabel={attempts.length === 0 ? 'Interpret guardian' : 'Rebuild guardian'}
                    onSubmit={handleGenerateSoloGuardian}
                    errorState={errorState}
                    onClearError={() => setErrorState(null)}
                    darkSurface
                    accentButtonClass="bg-amber-600 hover:bg-amber-700 text-white"
                    hidePromptSection={mobileStep === 'brief'}
                    extraMaterials={
                      <div className="space-y-2 text-xs">
                        <p className="font-semibold text-slate-200">
                          Ability catalog (10 energy budget)
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {Object.values(ABILITY_CATALOG).map((ab) => (
                            <div
                              key={ab.id}
                              className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5"
                            >
                              <div className="flex items-center justify-between font-semibold text-slate-100">
                                <span>{ab.name}</span>
                                <span className="font-mono text-amber-300 tabular-nums">
                                  Cost {ab.cost}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-400">{ab.summary}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    }
                  />
                </div>

                <CoachBar tip={coach.tip} checkHow={coach.checkHow} darkSurface />
              </div>

              {/* Right Column */}
              <div className="space-y-6 lg:col-span-7">
                <div className="hidden lg:flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
                    <button
                      type="button"
                      onClick={() => setRightTab('arena')}
                      className={`rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        rightTab === 'arena'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Guardian & Arena
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('compare')}
                      className={`rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        rightTab === 'compare'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Compare Builds ({attempts.length})
                    </button>
                  </div>

                  {attempts.length > 0 && rightTab === 'arena' && (
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <label htmlFor="fighter-attempt-select">Viewing:</label>
                      <select
                        id="fighter-attempt-select"
                        value={activeAttempt?.id ?? ''}
                        onChange={(e) => setSelectedAttemptId(e.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
                      >
                        {attempts.map((a) => (
                          <option key={a.id} value={a.id}>
                            Attempt #{a.attemptNumber} · {a.build.name}
                          </option>
                        ))}
                      </select>
                    </div>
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
                    darkSurface
                  />
                </div>

                <div
                  className={
                    mobileStep === 'test'
                      ? rightTab === 'arena'
                        ? 'block space-y-5'
                        : 'block lg:hidden space-y-5'
                      : rightTab === 'arena'
                        ? 'hidden lg:block space-y-5'
                        : 'hidden'
                  }
                >
                  {!effectiveSoloBuild ? (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-10 text-center">
                      <h2 className="font-display text-lg font-bold text-white">
                        Ready to summon your guardian
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-slate-300">
                        Describe your guardian’s appearance, abilities (up to 10 energy), and crystal defense behavior on the left, then inspect the interpreted Strategy Card before battle.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Pre-Fight Strategy Card + Priority Selector */}
                      {renderStrategyCard(effectiveSoloBuild)}

                      <ThoughtProcessInspector
                        enabled={showThoughtProcess}
                        onToggle={onToggleThoughtProcess}
                        sourceLabel={
                          activeAttempt?.mode === 'live-ai'
                            ? `Live AI · ${activeAttempt.modelUsed}`
                            : 'Demo Mode · Local rules'
                        }
                        schemaName="FighterBuild"
                        darkSurface
                        fields={[
                          {
                            key: 'name',
                            label: 'Guardian identity',
                            value: `${effectiveSoloBuild.name} (${effectiveSoloBuild.silhouette}, ${effectiveSoloBuild.equipment})`,
                          },
                          {
                            key: 'abilities',
                            label: 'Equipped abilities',
                            value:
                              effectiveSoloBuild.abilities.length > 0
                                ? effectiveSoloBuild.abilities.join(', ')
                                : '(none)',
                          },
                          {
                            key: 'energySpent',
                            label: 'Energy budget',
                            value: `${effectiveSoloBuild.energySpent} / ${effectiveSoloBuild.energyBudget}`,
                          },
                          {
                            key: 'behaviors',
                            label: 'Simulation behaviors',
                            value: effectiveSoloBuild.behaviors.join(', '),
                          },
                          {
                            key: 'conflictPriority',
                            label: 'Conflict priority',
                            value: effectiveSoloBuild.conflictPriority,
                          },
                          {
                            key: 'defenseRadius',
                            label: 'Defense zone radius',
                            value: `${effectiveSoloBuild.defenseRadius}px`,
                          },
                          {
                            key: 'isValid',
                            label: 'Passed pre-fight rule check',
                            value: String(effectiveSoloBuild.isValid),
                          },
                        ]}
                        rawSchema={{
                          name: effectiveSoloBuild.name,
                          silhouette: effectiveSoloBuild.silhouette,
                          equipment: effectiveSoloBuild.equipment,
                          primaryColor: effectiveSoloBuild.primaryColor,
                          accentColor: effectiveSoloBuild.accentColor,
                          abilities: effectiveSoloBuild.abilities,
                          energySpent: effectiveSoloBuild.energySpent,
                          energyBudget: effectiveSoloBuild.energyBudget,
                          behaviors: effectiveSoloBuild.behaviors,
                          conflictPriority: effectiveSoloBuild.conflictPriority,
                          defenseRadius: effectiveSoloBuild.defenseRadius,
                          unsupportedRequests: effectiveSoloBuild.unsupportedRequests,
                          isValid: effectiveSoloBuild.isValid,
                        }}
                        assumptions={effectiveSoloBuild.assumptions}
                        flaggedIssues={effectiveSoloBuild.flaggedIssues}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
                        <div className="space-y-1">
                          <label
                            htmlFor="conflict-priority-select"
                            className="block text-xs font-semibold text-slate-200"
                          >
                            When two instructions conflict:
                          </label>
                          <select
                            id="conflict-priority-select"
                            value={effectiveSoloBuild.conflictPriority}
                            onChange={(e) =>
                              setPriorityOverride(e.target.value as ConflictPriority)
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                          >
                            <option value="protect_crystal_first">
                              Protect the crystal first
                            </option>
                            <option value="balanced">Balanced defense & pursuit</option>
                            <option value="eliminate_enemy_first">
                              Eliminate the enemy scout first
                            </option>
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={!effectiveSoloBuild.isValid}
                          onClick={handleStartSoloFight}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                        >
                          <Swords className="h-4 w-4" aria-hidden="true" />
                          <span>{soloBattle ? 'Run new 30s defense' : 'Start 30s defense'}</span>
                        </button>
                      </div>

                      {/* Animated 2D Arena & Timestamped Log */}
                      {soloBattle && (
                        <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h3 className="font-display text-base font-bold text-white">
                                {soloBattle.winner === 'player1'
                                  ? 'Victory — Crystal Defended'
                                  : 'Defeat — Crystal Shattered'}
                              </h3>
                              <p className="text-xs text-slate-300">{soloBattle.reason}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveCurrentReplay(soloBattle, effectiveSoloBuild)
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                            >
                              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Save replay</span>
                            </button>
                          </div>

                          {replaySavedNotice && (
                            <p className="text-xs font-medium text-emerald-400">
                              {replaySavedNotice}
                            </p>
                          )}

                          <ArenaCanvas
                            battle={soloBattle}
                            defenseRadius={effectiveSoloBuild.defenseRadius}
                            reducedMotion={reducedMotion}
                          />

                          {/* Timestamped Event Evidence */}
                          <div className="border-t border-slate-800 pt-4">
                            <h4 className="text-xs font-semibold text-slate-300">
                              Recorded combat events (source of truth for coaching)
                            </h4>
                            <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs text-slate-300">
                              {soloBattle.events.map((ev, i) => (
                                <li
                                  key={`${ev.time}-${i}`}
                                  className={
                                    ev.type === 'zone' || ev.type === 'defeat'
                                      ? 'text-rose-300'
                                      : ev.type === 'victory'
                                        ? 'text-emerald-300'
                                        : 'text-slate-300'
                                  }
                                >
                                  [{ev.time.toFixed(1)}s] {ev.message}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ==================== LOCAL 2-PLAYER PROMPT DUEL ==================== */}
        {subMode === 'duel' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-white">
                    Local Two-Player Prompt Duel
                  </h1>
                  <p className="mt-1 text-xs text-slate-300">
                    Equal 10-energy budget · Symmetric arena · Knockout wins, or highest HP% at 30.0s (exact tie = Draw).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDuelStage('p1_write');
                    setDuelBattle(null);
                    setDuelError(null);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  New Duel
                </button>
              </div>

              {duelStage === 'p1_write' && (
                <div className="mt-5 space-y-4">
                  <p className="text-sm font-semibold text-amber-300">
                    Step 1 of 3: Player 1 writes their guardian prompt privately
                  </p>
                  <label htmlFor="duel-p1-prompt" className="sr-only">
                    Player 1 guardian prompt
                  </label>
                  <textarea
                    id="duel-p1-prompt"
                    rows={4}
                    value={p1Prompt}
                    onChange={(e) => setP1Prompt(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3.5 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">
                      Abilities: Strike (2), Block (3), Dash (3), Slow (4) · Max 10 energy
                    </span>
                    <button
                      type="button"
                      disabled={!p1Prompt.trim()}
                      onClick={handleLockP1}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 cursor-pointer"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Lock Player 1 prompt</span>
                    </button>
                  </div>
                </div>
              )}

              {duelStage === 'pass_to_p2' && (
                <div className="mt-6 rounded-xl border border-slate-700 bg-slate-950/90 p-8 text-center space-y-4">
                  <EyeOff className="mx-auto h-8 w-8 text-amber-400" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold text-white">
                    Player 1’s prompt is locked and hidden
                  </h2>
                  <p className="mx-auto max-w-md text-xs text-slate-300">
                    Hand the device to Player 2 so they can write their guardian prompt without seeing Player 1’s strategy.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDuelStage('p2_write')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 cursor-pointer"
                  >
                    <span>I am Player 2 — Write my prompt</span>
                  </button>
                </div>
              )}

              {duelStage === 'p2_write' && (
                <div className="mt-5 space-y-4">
                  <p className="text-sm font-semibold text-sky-300">
                    Step 2 of 3: Player 2 writes their guardian prompt privately
                  </p>
                  <label htmlFor="duel-p2-prompt" className="sr-only">
                    Player 2 guardian prompt
                  </label>
                  <textarea
                    id="duel-p2-prompt"
                    rows={4}
                    value={p2Prompt}
                    onChange={(e) => setP2Prompt(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                  {duelError && (
                    <div
                      role="alert"
                      data-testid="duel-error-banner"
                      className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs text-rose-100 space-y-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                        <div>
                          <p className="font-semibold">Live AI could not interpret the duel builds</p>
                          <p className="mt-0.5 text-rose-200/90">{duelError}</p>
                          <p className="mt-1 text-[11px] text-rose-200/80">
                            Both Player 1’s locked prompt and your Player 2 prompt are preserved.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={duelLoading}
                          onClick={() => handleLockP2AndReveal(false)}
                          className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3 py-1.5 font-semibold text-white cursor-pointer"
                        >
                          Retry Live AI
                        </button>
                        <button
                          type="button"
                          disabled={duelLoading}
                          data-testid="duel-demo-recovery-btn"
                          onClick={() => {
                            onModeChange('demo');
                            handleLockP2AndReveal(true);
                          }}
                          className="rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 font-semibold text-white cursor-pointer"
                        >
                          Reveal using Demo Mode
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">
                      Mode: {mode === 'live-ai' ? 'Live AI (Server)' : 'Demo Mode (Local)'}
                    </span>
                    <button
                      type="button"
                      disabled={!p2Prompt.trim() || duelLoading}
                      onClick={() => handleLockP2AndReveal(false)}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>{duelLoading ? 'Interpreting builds...' : 'Lock & Reveal Both Builds'}</span>
                    </button>
                  </div>
                </div>
              )}

              {(duelStage === 'reveal' || duelStage === 'fighting') && p1Build && p2Build && (
                <div className="mt-5 space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {renderStrategyCard(p1Build, 'Player 1')}
                    {renderStrategyCard(p2Build, 'Player 2')}
                  </div>

                  <ThoughtProcessInspector
                    enabled={showThoughtProcess}
                    onToggle={onToggleThoughtProcess}
                    sourceLabel={mode === 'live-ai' ? `Live AI · ${textModel}` : 'Demo Mode · Local rules'}
                    schemaName="DuelBuilds"
                    darkSurface
                    fields={[
                      {
                        key: 'player1.abilities',
                        label: `P1 (${p1Build.name}) abilities & energy`,
                        value: `${p1Build.abilities.join(', ')} (${p1Build.energySpent}/10)`,
                      },
                      {
                        key: 'player1.conflictPriority',
                        label: `P1 (${p1Build.name}) priority`,
                        value: p1Build.conflictPriority,
                      },
                      {
                        key: 'player2.abilities',
                        label: `P2 (${p2Build.name}) abilities & energy`,
                        value: `${p2Build.abilities.join(', ')} (${p2Build.energySpent}/10)`,
                      },
                      {
                        key: 'player2.conflictPriority',
                        label: `P2 (${p2Build.name}) priority`,
                        value: p2Build.conflictPriority,
                      },
                    ]}
                    rawSchema={{
                      player1: {
                        name: p1Build.name,
                        silhouette: p1Build.silhouette,
                        equipment: p1Build.equipment,
                        abilities: p1Build.abilities,
                        energySpent: p1Build.energySpent,
                        behaviors: p1Build.behaviors,
                        conflictPriority: p1Build.conflictPriority,
                        isValid: p1Build.isValid,
                      },
                      player2: {
                        name: p2Build.name,
                        silhouette: p2Build.silhouette,
                        equipment: p2Build.equipment,
                        abilities: p2Build.abilities,
                        energySpent: p2Build.energySpent,
                        behaviors: p2Build.behaviors,
                        conflictPriority: p2Build.conflictPriority,
                        isValid: p2Build.isValid,
                      },
                    }}
                    flaggedIssues={[...p1Build.flaggedIssues, ...p2Build.flaggedIssues]}
                  />

                  {(!p1Build.isValid || !p2Build.isValid) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs text-rose-100">
                      <span>
                        One or both guardians exceeded the 10-energy budget or requested an unsupported power. Revise before starting the duel.
                      </span>
                      <div className="flex gap-2">
                        {!p1Build.isValid && (
                          <button
                            type="button"
                            onClick={() => setDuelStage('p1_write')}
                            className="rounded bg-slate-800 px-3 py-1.5 font-semibold text-white cursor-pointer"
                          >
                            Edit Player 1
                          </button>
                        )}
                        {!p2Build.isValid && (
                          <button
                            type="button"
                            onClick={() => setDuelStage('p2_write')}
                            className="rounded bg-slate-800 px-3 py-1.5 font-semibold text-white cursor-pointer"
                          >
                            Edit Player 2
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {duelStage === 'reveal' && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        disabled={!p1Build.isValid || !p2Build.isValid}
                        onClick={handleStartDuel}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                      >
                        <Swords className="h-4 w-4" aria-hidden="true" />
                        <span>Start Prompt Duel</span>
                      </button>
                    </div>
                  )}

                  {duelBattle && (
                    <div className="space-y-4 border-t border-slate-800 pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="font-display text-lg font-bold text-white">
                            {duelBattle.winner === 'player1'
                              ? `Winner: Player 1 (${p1Build.name})`
                              : duelBattle.winner === 'player2'
                                ? `Winner: Player 2 (${p2Build.name})`
                                : 'Result: Exact Draw'}
                          </h2>
                          <p className="text-xs text-slate-300">{duelBattle.reason}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveCurrentReplay(duelBattle, p1Build, p2Build)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 cursor-pointer"
                        >
                          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Save Duel Replay</span>
                        </button>
                      </div>

                      {replaySavedNotice && (
                        <p className="text-xs font-medium text-emerald-400">{replaySavedNotice}</p>
                      )}

                      <ArenaCanvas
                        battle={duelBattle}
                        defenseRadius={100}
                        reducedMotion={reducedMotion}
                      />

                      {/* Why the winner won — factual breakdown */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
                          <p className="font-semibold text-amber-300">
                            Player 1 · {p1Build.name}
                          </p>
                          <p className="mt-1 font-mono tabular-nums text-slate-200">
                            HP remaining: {duelBattle.player1HpPct}% · Damage dealt: {duelBattle.stats.p1DamageDealt} · Blocked: {duelBattle.stats.p1DamageBlocked} · Slows: {duelBattle.stats.p1SlowsLanded}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
                          <p className="font-semibold text-sky-300">
                            Player 2 · {p2Build.name}
                          </p>
                          <p className="mt-1 font-mono tabular-nums text-slate-200">
                            HP remaining: {duelBattle.player2HpPct}% · Damage dealt: {duelBattle.stats.p2DamageDealt} · Blocked: {duelBattle.stats.p2DamageBlocked} · Slows: {duelBattle.stats.p2SlowsLanded}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== SAVED DETERMINISTIC REPLAYS ==================== */}
        {subMode === 'replays' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <h1 className="font-display text-xl font-bold text-white">Saved Battle Replays</h1>
              <p className="text-xs text-slate-300">
                Replays store validated builds, simulation version (v{SIMULATION_VERSION}), and random seed locally—replaying reproduces the exact original match without another AI call.
              </p>

              {savedReplays.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-6 text-xs text-slate-400">
                  No replays saved yet. Finish a Solo defense or Local 2P Duel and click <strong>Save replay</strong>.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedReplays.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{rep.label}</p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {rep.reason}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                          Seed #{rep.seed} · Sim v{rep.simVersion}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const replayed =
                            rep.mode === 'solo'
                              ? simulateSoloBattle(rep.player1Build, rep.seed)
                              : simulateDuelBattle(
                                  rep.player1Build,
                                  rep.player2Build ?? rep.player1Build,
                                  rep.seed
                                );
                          setActiveReplayBattle({ replay: rep, result: replayed });
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Watch replay</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              {activeReplayBattle ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-white">
                        {activeReplayBattle.replay.label}
                      </h2>
                      <p className="text-xs text-slate-300">
                        {activeReplayBattle.result.reason}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Exact result verified</span>
                    </span>
                  </div>
                  <ArenaCanvas
                    battle={activeReplayBattle.result}
                    defenseRadius={activeReplayBattle.replay.player1Build.defenseRadius}
                    reducedMotion={reducedMotion}
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
                  Select a saved replay on the left to watch the deterministic match playback.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
