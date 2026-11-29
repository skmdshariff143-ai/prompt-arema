import { useEffect, useState } from 'react';
import { fetchServerConfig } from './api/client';
import { HomeMissionBoard } from './components/HomeMissionBoard';
import { SkillsLogView } from './components/SkillsLogView';
import { ActiveView, TopBar } from './components/shared/TopBar';
import { BuilderLabWorld } from './components/worlds/BuilderLabWorld';
import { CreativeStudioWorld } from './components/worlds/CreativeStudioWorld';
import { FighterArenaWorld } from './components/worlds/FighterArenaWorld';
import { GraduationWorld } from './components/worlds/GraduationWorld';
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
  FighterAttempt,
  GraduationAttempt,
  PlayerState,
  PosterAttempt,
  QuizTestResult,
  SavedBattleReplay,
  ServerConfigResponse,
  SkillId,
  WorkflowSimulationStep,
  WorkflowTestResult,
  WorldId,
} from './types/game';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [playerState, setPlayerState] = useState<PlayerState>(() => loadPlayerState());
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

  const isFighterView = activeView === 'fighter';

  return (
    <div className={playerState.settings.reducedMotion ? 'reduced-motion' : ''}>
      <TopBar
        activeView={activeView}
        onNavigate={handleNavigate}
        settings={playerState.settings}
        serverConfig={serverConfig}
        onUpdateSettings={updateSettings}
        onResetProgress={handleResetProgress}
        darkSurface={isFighterView}
      />

      {activeView === 'home' && (
        <HomeMissionBoard
          completedMissions={playerState.completedMissions}
          skills={playerState.skills}
          onPlayMission={(id) => handleNavigate(id)}
          onOpenSkills={() => handleNavigate('skills')}
        />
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
