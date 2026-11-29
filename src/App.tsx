import { useEffect, useRef, useState } from 'react';
import {
  fetchCloudProgress,
  fetchServerConfig,
  saveCloudProgress,
} from './api/client';
import { HomeMissionBoard } from './components/HomeMissionBoard';
import { SkillsLogView } from './components/SkillsLogView';
import { ActiveView, TopBar } from './components/shared/TopBar';
import { BuilderLabWorld } from './components/worlds/BuilderLabWorld';
import { CreativeStudioWorld } from './components/worlds/CreativeStudioWorld';
import { CrystalBastion3DWorld } from './components/worlds/CrystalBastion3DWorld';
import { DataDetectiveWorld } from './components/worlds/DataDetectiveWorld';
import { FighterArenaWorld } from './components/worlds/FighterArenaWorld';
import { GraduationWorld } from './components/worlds/GraduationWorld';
import { ResearchDeskWorld } from './components/worlds/ResearchDeskWorld';
import { useAuth } from './context/AuthContext';
import {
  addSkillEvidence,
  getDefaultPlayerState,
  loadPlayerState,
  savePlayerState,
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

export default function App() {
  const { user, getIdToken } = useAuth();
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [playerState, setPlayerState] = useState<PlayerState>(() => loadPlayerState());
  const cloudHydratedUidRef = useRef<string | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerConfigResponse>({
    defaultTextModel: 'gemini-4-hydrogen',
    defaultImageModel: 'gemini-3.1-flash-lite-image',
    allowedTextModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
    allowedImageModels: ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1'],
    hasApiKey: false,
  });

  useEffect(() => {
    savePlayerState(playerState);
  }, [playerState]);

  // Hydrate saved progress from Cloud SQL when signed in with Google
  useEffect(() => {
    if (!user) {
      cloudHydratedUidRef.current = null;
      return;
    }
    if (cloudHydratedUidRef.current === user.uid) return;

    let cancelled = false;
    getIdToken()
      .then((token) => (token ? fetchCloudProgress(token) : null))
      .then((res) => {
        if (cancelled) return;
        cloudHydratedUidRef.current = user.uid;
        if (res?.progress?.stateJson) {
          try {
            const parsed = JSON.parse(res.progress.stateJson) as Partial<PlayerState>;
            setPlayerState((local) => {
              const cloudCompleted = Array.isArray(parsed.completedMissions)
                ? parsed.completedMissions
                : [];
              const mergedCompleted = Array.from(
                new Set([...local.completedMissions, ...cloudCompleted])
              );
              const cloudSkills = Array.isArray(parsed.skills) ? parsed.skills : [];
              const existingSkillIds = new Set(local.skills.map((s) => `${s.skillId}:${s.missionId}`));
              const mergedSkills = [
                ...local.skills,
                ...cloudSkills.filter((s) => !existingSkillIds.has(`${s.skillId}:${s.missionId}`)),
              ];
              return {
                ...local,
                completedMissions: mergedCompleted,
                skills: mergedSkills,
              };
            });
          } catch {
            // Keep local state if cloud JSON is malformed
          }
        }
      })
      .catch(() => {
        cloudHydratedUidRef.current = user.uid;
      });

    return () => {
      cancelled = true;
    };
  }, [user, getIdToken]);

  // Debounced background sync to Cloud SQL when signed in
  useEffect(() => {
    if (!user || cloudHydratedUidRef.current !== user.uid) return;
    const timer = window.setTimeout(() => {
      getIdToken()
        .then((token) => {
          if (!token) return;
          const payload = JSON.stringify({
            completedMissions: playerState.completedMissions,
            skills: playerState.skills,
            drafts: playerState.drafts,
          });
          return saveCloudProgress(token, payload, playerState.completedMissions.length);
        })
        .catch(() => {
          // Silent background sync failure; local progress remains intact
        });
    }, 1200);

    return () => clearTimeout(timer);
  }, [user, getIdToken, playerState.completedMissions, playerState.skills, playerState.drafts]);

  useEffect(() => {
    fetchServerConfig().then((cfg) => {
      setServerConfig(cfg);
      setPlayerState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          textModel: cfg.allowedTextModels.includes(prev.settings.textModel)
            ? prev.settings.textModel
            : cfg.defaultTextModel,
          imageModel: cfg.allowedImageModels.includes(prev.settings.imageModel)
            ? prev.settings.imageModel
            : cfg.defaultImageModel,
        },
      }));
    });
  }, []);

  const updateDraft = (worldId: WorldId, text: string) => {
    setPlayerState((prev) => ({
      ...prev,
      drafts: { ...prev.drafts, [worldId]: text },
    }));
  };

  const updateSettings = (partial: Partial<AppSettings>) => {
    setPlayerState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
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
      if (prev.completedMissions.includes(missionId)) return prev;
      return {
        ...prev,
        completedMissions: [...prev.completedMissions, missionId],
      };
    });
  };

  const handleResetProgress = () => {
    const fresh = getDefaultPlayerState();
    fresh.settings.textModel = serverConfig.defaultTextModel;
    fresh.settings.imageModel = serverConfig.defaultImageModel;
    setPlayerState(fresh);
    clearAllPosterImages();
    setActiveView('home');
  };

  const handleNavigate = (view: ActiveView) => {
    if (view === 'graduation' && !playerState.completedMissions.includes('builder')) {
      setActiveView('builder');
      return;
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

  const isFighterView = activeView === 'fighter';
  const isArena3dView = activeView === 'arena3d';

  return (
    <div className={playerState.settings.reducedMotion ? 'reduced-motion' : ''}>
      {!isArena3dView && (
        <TopBar
          activeView={activeView}
          onNavigate={handleNavigate}
          settings={playerState.settings}
          serverConfig={serverConfig}
          onUpdateSettings={updateSettings}
          onResetProgress={handleResetProgress}
          darkSurface={isFighterView}
        />
      )}

      {activeView === 'home' && (
        <HomeMissionBoard
          completedMissions={playerState.completedMissions}
          skills={playerState.skills}
          onPlayMission={(id) => handleNavigate(id)}
          onPlayArena3d={() => handleNavigate('arena3d')}
          onOpenSkills={() => handleNavigate('skills')}
        />
      )}

      {activeView === 'arena3d' && (
        <CrystalBastion3DWorld onBack={() => handleNavigate('home')} />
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
