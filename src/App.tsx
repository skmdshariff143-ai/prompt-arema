import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchCloudProgress,
  fetchForgeLevels,
  fetchServerConfig,
  saveCloudProgress,
} from './api/client';
import { ForgeLoop } from './components/forge/ForgeLoop';
import { HomeMissionBoard } from './components/HomeMissionBoard';
import { SkillsLogView } from './components/SkillsLogView';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { ActiveView, TopBar } from './components/shared/TopBar';
import { BuilderLabWorld } from './components/worlds/BuilderLabWorld';
import { CreativeStudioWorld } from './components/worlds/CreativeStudioWorld';
import { DataDetectiveWorld } from './components/worlds/DataDetectiveWorld';
import { FighterArenaWorld } from './components/worlds/FighterArenaWorld';
import { GraduationWorld } from './components/worlds/GraduationWorld';
import { ResearchDeskWorld } from './components/worlds/ResearchDeskWorld';
import { useAuth } from './context/AuthContext';
import { listPublicForgeLevels } from './levels/registry';
import {
  addSkillEvidence,
  adoptGuestProgressIntoAccount,
  applyForgeAttemptToState,
  canWriteCloudProgress,
  CloudSyncStatus,
  getDefaultPlayerState,
  getDefaultProgressionState,
  getStorageKey,
  hasSavedPlayerState,
  loadPlayerState,
  mergeCloudProgressIntoLocal,
  savePlayerState,
  serializeCloudProgress,
  StorageScope,
} from './storage/gameStore';
import { clearAllPosterImages } from './storage/posterDb';
import {
  AppSettings,
  BuilderAttempt,
  DataAttempt,
  FighterAttempt,
  GraduationAttempt,
  PlayerState,
  PosterAttempt,
  QuizTestResult,
  ResearchAttempt,
  SavedBattleReplay,
  ServerConfigResponse,
  SkillId,
  WorkflowSimulationStep,
  WorkflowTestResult,
  WorldId,
} from './types/game';
import type {
  AttemptResult,
  ForgeOutcomeDelta,
  PublicLevelDefinition,
} from './types/levels';
import { getAllWorldProgress, getCompletionStreak } from './utils/missionProgress';

// Lazy-load 3D Bastion and Three.js only when the player opens it
const CrystalBastion3DWorld = lazy(() =>
  import('./components/worlds/CrystalBastion3DWorld').then((m) => ({
    default: m.CrystalBastion3DWorld,
  }))
);

const EMPTY_FORGE_ATTEMPTS: AttemptResult[] = [];

export default function App() {
  const { user, getIdToken } = useAuth();
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [forgeLevels, setForgeLevels] = useState<PublicLevelDefinition[]>(() =>
    listPublicForgeLevels()
  );
  const [activeForgeLevelId, setActiveForgeLevelId] = useState<string>('W1-L1');
  const [arena3dFallbackVisible, setArena3dFallbackVisible] = useState(false);

  const activeScope: StorageScope = useMemo(
    () => (user ? { kind: 'user', uid: user.uid } : { kind: 'guest' }),
    [user]
  );
  const activeScopeKey = getStorageKey(activeScope);

  // Track whether the initial guest had an existing saved preference on boot
  const hadSavedGuestOnBootRef = useRef<boolean>(hasSavedPlayerState({ kind: 'guest' }));

  const [scopedState, setScopedState] = useState<{ scopeKey: string; state: PlayerState }>(() => ({
    scopeKey: getStorageKey({ kind: 'guest' }),
    state: loadPlayerState({ kind: 'guest' }),
  }));
  const playerState = scopedState.state;

  const setPlayerState = useCallback(
    (updater: PlayerState | ((prev: PlayerState) => PlayerState)) => {
      setScopedState((current) => ({
        scopeKey: current.scopeKey,
        state: typeof updater === 'function' ? updater(current.state) : updater,
      }));
    },
    []
  );

  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const syncGenerationRef = useRef<number>(0);

  const [serverConfig, setServerConfig] = useState<ServerConfigResponse>({
    defaultTextModel: 'gemini-3.1-flash-lite',
    defaultImageModel: 'gemini-3.1-flash-lite-image',
    allowedTextModels: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
    allowedImageModels: ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1'],
    hasApiKey: false,
  });

  // Persist ONLY into the matching scope key so switching accounts never leaks state across keys
  useEffect(() => {
    if (scopedState.scopeKey !== activeScopeKey) return;
    savePlayerState(scopedState.state, activeScope);
  }, [scopedState, activeScope, activeScopeKey]);

  // Switch localStorage scope and hydrate from Cloud SQL safely when auth user changes
  useEffect(() => {
    const gen = ++syncGenerationRef.current;

    if (!user) {
      setHydratedUid(null);
      setCloudSyncStatus('idle');
      const guestState = loadPlayerState({ kind: 'guest' });
      setScopedState({
        scopeKey: getStorageKey({ kind: 'guest' }),
        state: guestState,
      });
      return;
    }

    const uid = user.uid;
    const userScope: StorageScope = { kind: 'user', uid };
    const userScopeKey = getStorageKey(userScope);
    const localAccountState = loadPlayerState(userScope);

    // Immediately switch in-memory state to this user's isolated local state
    setHydratedUid(null);
    setCloudSyncStatus('loading');
    setScopedState({
      scopeKey: userScopeKey,
      state: localAccountState,
    });

    getIdToken()
      .then((token) => {
        if (!token) throw new Error('Missing ID token');
        return fetchCloudProgress(token);
      })
      .then((res) => {
        // Ignore stale async completion if user signed out or switched accounts
        if (syncGenerationRef.current !== gen) return;

        const cloudStateJson = res?.progress?.stateJson ?? null;
        const guestSnapshot = loadPlayerState({ kind: 'guest' });

        setScopedState((current) => {
          if (current.scopeKey !== userScopeKey) return current;
          const withAdoption = adoptGuestProgressIntoAccount(
            current.state,
            guestSnapshot,
            Boolean(cloudStateJson)
          );
          const merged = mergeCloudProgressIntoLocal(withAdoption, cloudStateJson);
          return {
            scopeKey: userScopeKey,
            state: merged,
          };
        });

        setHydratedUid(uid);
        setCloudSyncStatus('ready');
      })
      .catch(() => {
        if (syncGenerationRef.current !== gen) return;
        // CRITICAL: On failed cloud read, mark status='failed' and DO NOT mark hydrated.
        // This guarantees a failed read can never trigger PUT /api/cloud/progress overwrite,
        // while keeping all local work in this user's scoped localStorage intact.
        setHydratedUid(null);
        setCloudSyncStatus('failed');
      });
  }, [user, getIdToken]);

  // Debounced background sync to Cloud SQL ONLY when cloud read succeeded for active user
  useEffect(() => {
    const activeUid = user?.uid ?? null;
    if (
      !canWriteCloudProgress({
        activeUid,
        hydratedUid,
        cloudSyncStatus,
      }) ||
      scopedState.scopeKey !== activeScopeKey
    ) {
      return;
    }

    const genAtSchedule = syncGenerationRef.current;
    const payload = serializeCloudProgress(playerState);
    const completedCount = playerState.completedMissions.length;

    const timer = window.setTimeout(() => {
      if (syncGenerationRef.current !== genAtSchedule) return;
      getIdToken()
        .then((token) => {
          if (!token || syncGenerationRef.current !== genAtSchedule) return;
          return saveCloudProgress(token, payload, completedCount);
        })
        .catch(() => {
          // Local work remains safely persisted in this user's scoped localStorage
        });
    }, 1200);

    return () => clearTimeout(timer);
  }, [
    user,
    getIdToken,
    hydratedUid,
    cloudSyncStatus,
    scopedState.scopeKey,
    activeScopeKey,
    playerState.completedMissions,
    playerState.recentCompletions,
    playerState.skills,
    playerState.drafts,
    playerState.progression,
  ]);

  useEffect(() => {
    fetchForgeLevels()
      .then((levels) => {
        if (levels.length > 0) setForgeLevels(levels);
      })
      .catch(() => {
        // Fallback to bundled client-safe public levels
      });
  }, []);

  useEffect(() => {
    fetchServerConfig().then((cfg) => {
      setServerConfig(cfg);
      setPlayerState((prev) => {
        const shouldDefaultToDemo =
          !cfg.hasApiKey &&
          !hadSavedGuestOnBootRef.current &&
          !prev.settings.modeChosenByUser;

        return {
          ...prev,
          settings: {
            ...prev.settings,
            preferredMode: shouldDefaultToDemo ? 'demo' : prev.settings.preferredMode,
            textModel: cfg.allowedTextModels.includes(prev.settings.textModel)
              ? prev.settings.textModel
              : cfg.defaultTextModel,
            imageModel: cfg.allowedImageModels.includes(prev.settings.imageModel)
              ? prev.settings.imageModel
              : cfg.defaultImageModel,
          },
        };
      });
    });
  }, [setPlayerState]);

  const updateDraft = (worldId: WorldId, text: string) => {
    setPlayerState((prev) => ({
      ...prev,
      drafts: { ...prev.drafts, [worldId]: text },
    }));
  };

  const updateSettings = (partial: Partial<AppSettings>) => {
    setPlayerState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...partial,
        modeChosenByUser:
          partial.preferredMode !== undefined ? true : prev.settings.modeChosenByUser,
      },
    }));
  };

  const recordSkill = (missionId: WorldId, skillId: SkillId, summary: string) => {
    setPlayerState((prev) => ({
      ...prev,
      skills: addSkillEvidence(prev.skills, skillId, missionId, summary),
    }));
  };

  const markMissionCompleted = (missionId: WorldId) => {
    setPlayerState((prev) => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const existingRecent = prev.recentCompletions ?? [];
      const lastEntry = existingRecent[existingRecent.length - 1];
      const isImmediateDuplicate =
        lastEntry &&
        lastEntry.missionId === missionId &&
        Math.abs(nowMs - Date.parse(lastEntry.completedAt)) < 10_000;

      const nextCompleted = prev.completedMissions.includes(missionId)
        ? prev.completedMissions
        : [...prev.completedMissions, missionId];
      const nextRecent = isImmediateDuplicate
        ? existingRecent
        : [
            ...existingRecent,
            {
              id: `${missionId}-${nowMs}`,
              missionId,
              completedAt: nowIso,
            },
          ].slice(-25);

      if (nextCompleted === prev.completedMissions && nextRecent === existingRecent) {
        return prev;
      }

      return {
        ...prev,
        completedMissions: nextCompleted,
        recentCompletions: nextRecent,
      };
    });
  };

  const handleResetProgress = () => {
    const fresh = getDefaultPlayerState();
    fresh.settings.textModel = serverConfig.defaultTextModel;
    fresh.settings.imageModel = serverConfig.defaultImageModel;
    fresh.settings.preferredMode = serverConfig.hasApiKey ? 'live-ai' : 'demo';
    setPlayerState(fresh);
    clearAllPosterImages();
    setActiveView('home');
  };

  const handleNavigate = (view: ActiveView) => {
    if (view === 'graduation' && !playerState.completedMissions.includes('builder')) {
      setActiveView('builder');
      return;
    }
    if (view !== 'arena3d') {
      setArena3dFallbackVisible(false);
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: playerState.settings.reducedMotion ? 'auto' : 'smooth' });
  };

  // Builder Lab mutations
  const handleSaveBuilderAttempt = (attempt: BuilderAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      builderAttempts: [...prev.builderAttempts, attempt],
    }));
  };

  const handleUpdateBuilderTests = (
    attemptId: string,
    results: QuizTestResult[],
    allPassed: boolean
  ) => {
    setPlayerState((prev) => ({
      ...prev,
      builderAttempts: prev.builderAttempts.map((a) =>
        a.id === attemptId ? { ...a, testResults: results, allPassed } : a
      ),
    }));
  };

  // Creative Studio mutations
  const handleSaveCreativeAttempt = (attempt: PosterAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      creativeAttempts: [...prev.creativeAttempts, attempt],
    }));
  };

  // Fighter Arena mutations
  const handleSaveFighterAttempt = (attempt: FighterAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      fighterAttempts: [...prev.fighterAttempts, attempt],
    }));
  };

  const handleUpdateFighterBattle = (
    attemptId: string,
    result: NonNullable<FighterAttempt['lastSoloResult']>
  ) => {
    setPlayerState((prev) => ({
      ...prev,
      fighterAttempts: prev.fighterAttempts.map((a) =>
        a.id === attemptId ? { ...a, lastSoloResult: result } : a
      ),
    }));
  };

  const handleSaveReplay = (replay: SavedBattleReplay) => {
    setPlayerState((prev) => ({
      ...prev,
      savedReplays: [replay, ...prev.savedReplays],
    }));
  };

  // Graduation Challenge mutations
  const handleSaveGraduationAttempt = (attempt: GraduationAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      graduationAttempts: [...prev.graduationAttempts, attempt],
    }));
  };

  const handleUpdateGraduationRun = (
    attemptId: string,
    steps: WorkflowSimulationStep[],
    tests: WorkflowTestResult[],
    allPassed: boolean
  ) => {
    setPlayerState((prev) => ({
      ...prev,
      graduationAttempts: prev.graduationAttempts.map((a) =>
        a.id === attemptId
          ? { ...a, simulationSteps: steps, testResults: tests, allPassed }
          : a
      ),
    }));
  };

  // Data Detective mutations
  const handleSaveDataAttempt = (attempt: DataAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      dataAttempts: [...prev.dataAttempts, attempt],
    }));
  };

  const handleUpdateDataAttempt = (
    attemptId: string,
    updater: (prev: DataAttempt) => DataAttempt
  ) => {
    setPlayerState((prev) => ({
      ...prev,
      dataAttempts: prev.dataAttempts.map((a) => (a.id === attemptId ? updater(a) : a)),
    }));
  };

  // Research Desk mutations
  const handleSaveResearchAttempt = (attempt: ResearchAttempt) => {
    setPlayerState((prev) => ({
      ...prev,
      researchAttempts: [...prev.researchAttempts, attempt],
    }));
  };

  const handleUpdateResearchAttempt = (
    attemptId: string,
    updater: (prev: ResearchAttempt) => ResearchAttempt
  ) => {
    setPlayerState((prev) => ({
      ...prev,
      researchAttempts: prev.researchAttempts.map((a) =>
        a.id === attemptId ? updater(a) : a
      ),
    }));
  };

  const worldProgress = useMemo(() => getAllWorldProgress(playerState), [playerState]);
  const completionStreak = useMemo(() => getCompletionStreak(playerState, 5), [playerState]);
  const progression = playerState.progression ?? getDefaultProgressionState();
  const activeForgeLevel = useMemo(
    () => forgeLevels.find((l) => l.id === activeForgeLevelId) ?? forgeLevels[0],
    [forgeLevels, activeForgeLevelId]
  );

  const handleOpenForgeLevel = (levelId: string) => {
    setActiveForgeLevelId(levelId);
    handleNavigate('forge');
  };

  const handleForgeDraftChange = (levelId: string, text: string) => {
    setPlayerState((prev) => {
      const prog = prev.progression ?? getDefaultProgressionState();
      return {
        ...prev,
        progression: {
          ...prog,
          forgeDrafts: {
            ...prog.forgeDrafts,
            [levelId]: text,
          },
        },
      };
    });
  };

  const handleRevealForgeHint = (levelId: string, newHintCount: number) => {
    setPlayerState((prev) => {
      const prog = prev.progression ?? getDefaultProgressionState();
      const prevCount = prog.hintsUsedByLevel[levelId] ?? 0;
      const nextCount = Math.max(prevCount, Math.min(3, newHintCount));
      return {
        ...prev,
        progression: {
          ...prog,
          hintsUsedByLevel: {
            ...prog.hintsUsedByLevel,
            [levelId]: nextCount,
          },
        },
      };
    });
  };

  const handleRecordForgeAttempt = (
    level: PublicLevelDefinition,
    attempt: AttemptResult
  ): ForgeOutcomeDelta => {
    const computed = applyForgeAttemptToState(playerState, level, attempt);
    setPlayerState((prev) => applyForgeAttemptToState(prev, level, attempt).nextState);
    return computed.delta;
  };

  const isFighterView = activeView === 'fighter';
  const isArena3dView = activeView === 'arena3d';
  const showTopBar = !isArena3dView || arena3dFallbackVisible;

  return (
    <div className={playerState.settings.reducedMotion ? 'reduced-motion' : ''}>
      {showTopBar && (
        <TopBar
          activeView={activeView}
          onNavigate={handleNavigate}
          settings={playerState.settings}
          serverConfig={serverConfig}
          onUpdateSettings={updateSettings}
          onResetProgress={handleResetProgress}
          darkSurface={isFighterView || arena3dFallbackVisible}
        />
      )}

      {activeView === 'home' && activeForgeLevel && (
        <HomeMissionBoard
          completedMissions={playerState.completedMissions}
          skills={playerState.skills}
          worldProgress={worldProgress}
          completionStreak={completionStreak}
          progression={progression}
          featuredForgeLevel={forgeLevels[0]}
          onPlayForgeLevel={handleOpenForgeLevel}
          onPlayMission={(id) => handleNavigate(id)}
          onPlayArena3d={() => handleNavigate('arena3d')}
          onOpenSkills={() => handleNavigate('skills')}
        />
      )}

      {activeView === 'forge' && activeForgeLevel && (
        <ForgeLoop
          level={activeForgeLevel}
          draft={progression.forgeDrafts[activeForgeLevel.id] ?? ''}
          onDraftChange={(text) => handleForgeDraftChange(activeForgeLevel.id, text)}
          attempts={progression.forgeAttemptsByLevel[activeForgeLevel.id] ?? EMPTY_FORGE_ATTEMPTS}
          hintsUsed={progression.hintsUsedByLevel[activeForgeLevel.id] ?? 0}
          onRevealHint={(count) => handleRevealForgeHint(activeForgeLevel.id, count)}
          onRecordAttempt={(attempt) => handleRecordForgeAttempt(activeForgeLevel, attempt)}
          unlockedTechniqueCards={progression.unlockedTechniqueCards}
          totalXp={progression.xp}
          academyLevel={progression.level}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          reducedMotion={playerState.settings.reducedMotion}
          hasNextLevel={
            forgeLevels.findIndex((l) => l.id === activeForgeLevel.id) < forgeLevels.length - 1
          }
          onNextLevel={() => {
            const idx = forgeLevels.findIndex((l) => l.id === activeForgeLevel.id);
            if (idx >= 0 && idx + 1 < forgeLevels.length) {
              setActiveForgeLevelId(forgeLevels[idx + 1].id);
            } else {
              handleNavigate('home');
            }
          }}
          onBack={() => handleNavigate('home')}
        />
      )}

      {activeView === 'arena3d' && (
        <ErrorBoundary
          onError={() => setArena3dFallbackVisible(true)}
          fallback={(_err, reset) => (
            <main
              className="min-h-[calc(100vh-3.5rem)] bg-[#0B1221] text-slate-100 px-4 py-12 sm:px-6"
              data-testid="crystal-bastion-fallback"
            >
              <div className="mx-auto max-w-xl rounded-2xl border border-slate-700/80 bg-[#0F172A] p-6 sm:p-8 shadow-xl">
                <h1 className="font-display text-2xl font-bold text-white">
                  Crystal Bastion 3D could not start
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  3D graphics ran into an unexpected error in this browser. Your progress is safe, and you can switch to the 2D Fighter Arena or return to the mission board.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-testid="bastion-fallback-2d-btn"
                    onClick={() => {
                      reset();
                      handleNavigate('fighter');
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                  >
                    Play 2D Fighter Arena
                  </button>
                  <button
                    type="button"
                    data-testid="bastion-fallback-missions-btn"
                    onClick={() => {
                      reset();
                      handleNavigate('home');
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                  >
                    Back to missions
                  </button>
                </div>
              </div>
            </main>
          )}
        >
          <Suspense
            fallback={
              <main className="min-h-screen bg-[#0B1221] text-slate-200 flex items-center justify-center p-6">
                <div className="text-center space-y-2">
                  <p className="font-display text-lg font-bold text-white">
                    Loading Crystal Bastion 3D...
                  </p>
                  <p className="text-xs text-slate-400">
                    Preparing the 3D arena renderer and courtyard assets.
                  </p>
                </div>
              </main>
            }
          >
            <CrystalBastion3DWorld
              onBack={() => handleNavigate('home')}
              onPlayFighter2d={() => handleNavigate('fighter')}
              onFallbackChange={setArena3dFallbackVisible}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeView === 'skills' && (
        <SkillsLogView
          completedMissions={playerState.completedMissions}
          skills={playerState.skills}
          onBackHome={() => handleNavigate('home')}
          onPlayMission={(id) => handleNavigate(id)}
        />
      )}

      {activeView === 'builder' && (
        <BuilderLabWorld
          prompt={playerState.drafts.builder}
          onPromptChange={(val) => updateDraft('builder', val)}
          attempts={playerState.builderAttempts}
          onSaveAttempt={handleSaveBuilderAttempt}
          onUpdateAttemptTests={handleUpdateBuilderTests}
          onRecordSkill={(skillId, summary) => recordSkill('builder', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('builder')}
          onGoNext={() => handleNavigate('creative')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          reducedMotion={playerState.settings.reducedMotion}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}

      {activeView === 'creative' && (
        <CreativeStudioWorld
          prompt={playerState.drafts.creative}
          onPromptChange={(val) => updateDraft('creative', val)}
          attempts={playerState.creativeAttempts}
          onSaveAttempt={handleSaveCreativeAttempt}
          onRecordSkill={(skillId, summary) => recordSkill('creative', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('creative')}
          onGoNext={() => handleNavigate('fighter')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          imageModel={playerState.settings.imageModel}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}

      {activeView === 'fighter' && (
        <FighterArenaWorld
          prompt={playerState.drafts.fighter}
          onPromptChange={(val) => updateDraft('fighter', val)}
          attempts={playerState.fighterAttempts}
          onSaveAttempt={handleSaveFighterAttempt}
          onUpdateAttemptBattle={handleUpdateFighterBattle}
          savedReplays={playerState.savedReplays}
          onSaveReplay={handleSaveReplay}
          onRecordSkill={(skillId, summary) => recordSkill('fighter', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('fighter')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          reducedMotion={playerState.settings.reducedMotion}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}

      {activeView === 'data' && (
        <DataDetectiveWorld
          prompt={playerState.drafts.data}
          onPromptChange={(val) => updateDraft('data', val)}
          attempts={playerState.dataAttempts}
          onSaveAttempt={handleSaveDataAttempt}
          onUpdateAttempt={handleUpdateDataAttempt}
          onRecordSkill={(skillId, summary) => recordSkill('data', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('data')}
          onGoNext={() => handleNavigate('home')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}

      {activeView === 'research' && (
        <ResearchDeskWorld
          prompt={playerState.drafts.research}
          onPromptChange={(val) => updateDraft('research', val)}
          attempts={playerState.researchAttempts}
          onSaveAttempt={handleSaveResearchAttempt}
          onUpdateAttempt={handleUpdateResearchAttempt}
          onRecordSkill={(skillId, summary) => recordSkill('research', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('research')}
          onGoNext={() => handleNavigate('home')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}

      {activeView === 'graduation' && (
        <GraduationWorld
          prompt={playerState.drafts.graduation}
          onPromptChange={(val) => updateDraft('graduation', val)}
          attempts={playerState.graduationAttempts}
          onSaveAttempt={handleSaveGraduationAttempt}
          onUpdateAttemptRun={handleUpdateGraduationRun}
          onRecordSkill={(skillId, summary) => recordSkill('graduation', skillId, summary)}
          onMissionComplete={() => markMissionCompleted('graduation')}
          onGoSkills={() => handleNavigate('skills')}
          mode={playerState.settings.preferredMode}
          onModeChange={(m) => updateSettings({ preferredMode: m })}
          textModel={playerState.settings.textModel}
          showThoughtProcess={playerState.settings.showThoughtProcess}
          onToggleThoughtProcess={(next) => updateSettings({ showThoughtProcess: next })}
        />
      )}
    </div>
  );
}
