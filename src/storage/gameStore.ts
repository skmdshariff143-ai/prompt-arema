import {
  PlayerState,
  SkillEvidence,
  SkillId,
  WorldId,
} from '../types/game';
import type {
  AttemptResult,
  ForgeOutcomeDelta,
  ForgeProgressionState,
  LevelProgressRecord,
  PublicLevelDefinition,
  TechniqueCard,
} from '../types/levels';
import { getTechniqueCard } from '../levels/techniques';

export const SAVE_FORMAT_VERSION = 2;
export const GUEST_STORAGE_KEY = 'prompt_arena_state_v1';
export const USER_STORAGE_KEY_PREFIX = 'prompt_arena_state_v1_user_';

export type StorageScope = { kind: 'guest' } | { kind: 'user'; uid: string };
export type CloudSyncStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

const WORLD_IDS: WorldId[] = [
  'builder',
  'creative',
  'fighter',
  'data',
  'research',
  'graduation',
];

const MAX_FORGE_ATTEMPTS_PER_LEVEL = 25;

export function getStorageKey(scope: StorageScope = { kind: 'guest' }): string {
  if (scope.kind === 'user') {
    const safeUid = scope.uid.trim();
    return `${USER_STORAGE_KEY_PREFIX}${safeUid}`;
  }
  return GUEST_STORAGE_KEY;
}

export function getXpRequiredForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 100 + (safeLevel - 1) * 50;
}

export function computeLevelFromXp(totalXp: number): {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
} {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (remaining >= getXpRequiredForLevel(level)) {
    remaining -= getXpRequiredForLevel(level);
    level += 1;
  }
  return {
    level,
    xpIntoLevel: remaining,
    xpForNextLevel: getXpRequiredForLevel(level),
  };
}

export function getDefaultProgressionState(): ForgeProgressionState {
  return {
    xp: 0,
    level: 1,
    levelProgress: {},
    unlockedWorlds: ['W1'],
    unlockedTechniqueCards: [],
    forgeAttemptsByLevel: {},
    forgeDrafts: {},
    hintsUsedByLevel: {},
  };
}

export function getDefaultPlayerState(): PlayerState {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  return {
    version: SAVE_FORMAT_VERSION,
    completedMissions: [],
    recentCompletions: [],
    skills: [],
    drafts: {
      builder: '',
      creative: '',
      fighter: '',
      data: '',
      research: '',
      graduation: '',
    },
    builderAttempts: [],
    creativeAttempts: [],
    fighterAttempts: [],
    dataAttempts: [],
    researchAttempts: [],
    graduationAttempts: [],
    savedReplays: [],
    settings: {
      reducedMotion: Boolean(prefersReduced),
      preferredMode: 'live-ai',
      modeChosenByUser: false,
      textModel: 'gemini-3.1-flash-lite',
      imageModel: 'gemini-3.1-flash-lite-image',
      showThoughtProcess: false,
    },
    progression: getDefaultProgressionState(),
  };
}

function sanitizeLevelProgressRecord(
  levelId: string,
  raw: unknown
): LevelProgressRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawStars = typeof r.bestStars === 'number' ? Math.round(r.bestStars) : 0;
  const bestStars = Math.max(0, Math.min(3, rawStars)) as 0 | 1 | 2 | 3;
  return {
    levelId: typeof r.levelId === 'string' ? r.levelId : levelId,
    bestScore:
      typeof r.bestScore === 'number'
        ? Math.max(0, Math.min(100, Math.round(r.bestScore)))
        : 0,
    bestStars,
    attemptsCount:
      typeof r.attemptsCount === 'number' && r.attemptsCount >= 0
        ? Math.floor(r.attemptsCount)
        : 0,
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
    bestAttemptId: typeof r.bestAttemptId === 'string' ? r.bestAttemptId : null,
  };
}

function hydrateProgression(
  rawProgression: unknown,
  legacyCompletedMissions: WorldId[],
  legacySkills: SkillEvidence[],
  sourceVersion: number
): ForgeProgressionState {
  const defaults = getDefaultProgressionState();

  // v1 -> v2 migration: grant credit for prior v1 missions & demonstrated skills
  if (!rawProgression || typeof rawProgression !== 'object' || sourceVersion < 2) {
    const uniqueSkills = new Set(legacySkills.map((s) => s.skillId)).size;
    const migratedXp = legacyCompletedMissions.length * 50 + uniqueSkills * 20;
    const { level } = computeLevelFromXp(migratedXp);
    return {
      ...defaults,
      xp: migratedXp,
      level,
    };
  }

  const p = rawProgression as Record<string, unknown>;
  const xp = typeof p.xp === 'number' && Number.isFinite(p.xp) ? Math.max(0, Math.floor(p.xp)) : 0;
  const { level } = computeLevelFromXp(xp);

  const levelProgress: Record<string, LevelProgressRecord> = {};
  if (p.levelProgress && typeof p.levelProgress === 'object') {
    for (const [id, value] of Object.entries(p.levelProgress as Record<string, unknown>)) {
      const clean = sanitizeLevelProgressRecord(id, value);
      if (clean) levelProgress[id] = clean;
    }
  }

  const unlockedWorlds = Array.isArray(p.unlockedWorlds)
    ? Array.from(
        new Set([
          'W1',
          ...p.unlockedWorlds.filter((w): w is string => typeof w === 'string' && w.trim().length > 0),
        ])
      )
    : ['W1'];

  const unlockedTechniqueCards = Array.isArray(p.unlockedTechniqueCards)
    ? Array.from(
        new Set(
          p.unlockedTechniqueCards.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
      )
    : [];

  const forgeAttemptsByLevel: Record<string, AttemptResult[]> = {};
  if (p.forgeAttemptsByLevel && typeof p.forgeAttemptsByLevel === 'object') {
    for (const [levelId, list] of Object.entries(
      p.forgeAttemptsByLevel as Record<string, unknown>
    )) {
      if (Array.isArray(list)) {
        forgeAttemptsByLevel[levelId] = (list as AttemptResult[])
          .filter(
            (item) =>
              item &&
              typeof item === 'object' &&
              typeof item.attemptId === 'string' &&
              typeof item.prompt === 'string'
          )
          .slice(-MAX_FORGE_ATTEMPTS_PER_LEVEL);
      }
    }
  }

  const forgeDrafts: Record<string, string> = {};
  if (p.forgeDrafts && typeof p.forgeDrafts === 'object') {
    for (const [levelId, draft] of Object.entries(p.forgeDrafts as Record<string, unknown>)) {
      if (typeof draft === 'string') {
        forgeDrafts[levelId] = draft;
      }
    }
  }

  const hintsUsedByLevel: Record<string, number> = {};
  if (p.hintsUsedByLevel && typeof p.hintsUsedByLevel === 'object') {
    for (const [levelId, count] of Object.entries(p.hintsUsedByLevel as Record<string, unknown>)) {
      if (typeof count === 'number' && Number.isFinite(count)) {
        hintsUsedByLevel[levelId] = Math.max(0, Math.min(3, Math.floor(count)));
      }
    }
  }

  return {
    xp,
    level,
    levelProgress,
    unlockedWorlds,
    unlockedTechniqueCards,
    forgeAttemptsByLevel,
    forgeDrafts,
    hintsUsedByLevel,
  };
}

export function hydratePlayerState(raw: string | null): PlayerState {
  const fallback = getDefaultPlayerState();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerState> & { version?: number };
    const sourceVersion = typeof parsed.version === 'number' ? parsed.version : 1;
    const hasExplicitMode =
      parsed.settings?.modeChosenByUser === true ||
      parsed.settings?.preferredMode === 'demo' ||
      parsed.settings?.preferredMode === 'live-ai';

    const completedMissions = Array.isArray(parsed.completedMissions)
      ? parsed.completedMissions
      : [];
    const skills = Array.isArray(parsed.skills) ? parsed.skills : [];

    return {
      ...fallback,
      ...parsed,
      version: SAVE_FORMAT_VERSION,
      drafts: {
        ...fallback.drafts,
        ...(parsed.drafts ?? {}),
      },
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
        modeChosenByUser: hasExplicitMode
          ? (parsed.settings?.modeChosenByUser ?? true)
          : false,
      },
      completedMissions,
      recentCompletions: Array.isArray(parsed.recentCompletions)
        ? parsed.recentCompletions
        : [],
      skills,
      builderAttempts: Array.isArray(parsed.builderAttempts)
        ? parsed.builderAttempts
        : [],
      creativeAttempts: Array.isArray(parsed.creativeAttempts)
        ? parsed.creativeAttempts
        : [],
      fighterAttempts: Array.isArray(parsed.fighterAttempts)
        ? parsed.fighterAttempts
        : [],
      dataAttempts: Array.isArray(parsed.dataAttempts)
        ? parsed.dataAttempts
        : [],
      researchAttempts: Array.isArray(parsed.researchAttempts)
        ? parsed.researchAttempts
        : [],
      graduationAttempts: Array.isArray(parsed.graduationAttempts)
        ? parsed.graduationAttempts
        : [],
      savedReplays: Array.isArray(parsed.savedReplays) ? parsed.savedReplays : [],
      progression: hydrateProgression(
        parsed.progression,
        completedMissions,
        skills,
        sourceVersion
      ),
    };
  } catch {
    return fallback;
  }
}

export function applyForgeAttemptToState(
  prev: PlayerState,
  level: PublicLevelDefinition,
  attempt: AttemptResult
): { nextState: PlayerState; delta: ForgeOutcomeDelta } {
  const prog = prev.progression ?? getDefaultProgressionState();
  const existingRecord = prog.levelProgress[level.id];
  const prevBestStars: 0 | 1 | 2 | 3 = existingRecord?.bestStars ?? 0;
  const prevBestScore = existingRecord?.bestScore ?? 0;

  const newBestStars = Math.max(prevBestStars, attempt.stars) as 0 | 1 | 2 | 3;
  const newBestScore = Math.max(prevBestScore, attempt.totalScore);
  const scoreImprovement = Math.max(0, attempt.totalScore - prevBestScore);
  const starImprovement = Math.max(0, newBestStars - prevBestStars);
  const firstClearBonus = !existingRecord?.completedAt && attempt.stars >= 1 ? 40 : 0;
  const participationXp = attempt.manipulationAttempt ? 0 : 10;

  const xpGained =
    participationXp + Math.round(scoreImprovement * 0.6) + starImprovement * 25 + firstClearBonus;

  const previousLevel = computeLevelFromXp(prog.xp).level;
  const nextXp = prog.xp + xpGained;
  const newLevel = computeLevelFromXp(nextXp).level;

  // Unlock technique cards detected in a passing attempt OR level's core cards upon earning >= 1 star
  const candidateCardIds = new Set<string>(attempt.techniquesDetected);
  if (attempt.stars >= 1) {
    for (const tid of level.techniqueIds) {
      candidateCardIds.add(tid);
    }
  }
  const existingCards = new Set(prog.unlockedTechniqueCards);
  const newlyUnlockedCards: TechniqueCard[] = [];
  for (const cardId of candidateCardIds) {
    if (!existingCards.has(cardId)) {
      const card = getTechniqueCard(cardId);
      if (card) {
        existingCards.add(cardId);
        newlyUnlockedCards.push(card);
      }
    }
  }

  const existingAttempts = prog.forgeAttemptsByLevel[level.id] ?? [];
  const nextAttempts = [...existingAttempts, attempt].slice(-MAX_FORGE_ATTEMPTS_PER_LEVEL);

  const nextRecord: LevelProgressRecord = {
    levelId: level.id,
    bestScore: newBestScore,
    bestStars: newBestStars,
    attemptsCount: (existingRecord?.attemptsCount ?? 0) + 1,
    completedAt:
      existingRecord?.completedAt ?? (attempt.stars >= 1 ? attempt.createdAt : null),
    bestAttemptId:
      attempt.totalScore >= prevBestScore ? attempt.attemptId : (existingRecord?.bestAttemptId ?? attempt.attemptId),
  };

  const nextProgression: ForgeProgressionState = {
    ...prog,
    xp: nextXp,
    level: newLevel,
    levelProgress: {
      ...prog.levelProgress,
      [level.id]: nextRecord,
    },
    unlockedTechniqueCards: Array.from(existingCards),
    forgeAttemptsByLevel: {
      ...prog.forgeAttemptsByLevel,
      [level.id]: nextAttempts,
    },
  };

  return {
    nextState: {
      ...prev,
      version: SAVE_FORMAT_VERSION,
      progression: nextProgression,
    },
    delta: {
      xpGained,
      previousLevel,
      newLevel,
      leveledUp: newLevel > previousLevel,
      previousBestStars: prevBestStars,
      newBestStars,
      newlyUnlockedCards,
    },
  };
}

function getBrowserStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasSavedPlayerState(
  scope: StorageScope = { kind: 'guest' },
  storage?: StorageLike
): boolean {
  const store = getBrowserStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(getStorageKey(scope)) !== null;
  } catch {
    return false;
  }
}

export function loadPlayerState(
  scope: StorageScope = { kind: 'guest' },
  storage?: StorageLike
): PlayerState {
  const store = getBrowserStorage(storage);
  if (!store) return getDefaultPlayerState();
  try {
    return hydratePlayerState(store.getItem(getStorageKey(scope)));
  } catch {
    return getDefaultPlayerState();
  }
}

export function savePlayerState(
  state: PlayerState,
  scope: StorageScope = { kind: 'guest' },
  storage?: StorageLike
): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    store.setItem(getStorageKey(scope), JSON.stringify({ ...state, version: SAVE_FORMAT_VERSION }));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function isBlankPlayerState(state: PlayerState): boolean {
  const hasDraft = WORLD_IDS.some((id) => (state.drafts[id] ?? '').trim().length > 0);
  const prog = state.progression ?? getDefaultProgressionState();
  const hasForgeActivity =
    prog.xp > 0 ||
    Object.keys(prog.levelProgress).length > 0 ||
    Object.values(prog.forgeDrafts).some((d) => d.trim().length > 0);

  return (
    state.completedMissions.length === 0 &&
    state.skills.length === 0 &&
    !hasDraft &&
    !hasForgeActivity &&
    state.builderAttempts.length === 0 &&
    state.creativeAttempts.length === 0 &&
    state.fighterAttempts.length === 0 &&
    state.dataAttempts.length === 0 &&
    state.researchAttempts.length === 0 &&
    state.graduationAttempts.length === 0 &&
    state.savedReplays.length === 0
  );
}

/**
 * Serializes the account-synced subset of PlayerState sent to PUT /api/cloud/progress.
 * Compact v2 progression summary (XP, level, stars per level, unlocked worlds/cards, drafts)
 * syncs safely within the 250 KB cloud limit while verbose raw attempt logs stay local.
 */
export function serializeCloudProgress(state: PlayerState): string {
  const prog = state.progression ?? getDefaultProgressionState();
  return JSON.stringify({
    version: SAVE_FORMAT_VERSION,
    completedMissions: state.completedMissions,
    recentCompletions: (state.recentCompletions ?? []).slice(-25),
    skills: state.skills,
    drafts: state.drafts,
    progression: {
      xp: prog.xp,
      level: prog.level,
      levelProgress: prog.levelProgress,
      unlockedWorlds: prog.unlockedWorlds,
      unlockedTechniqueCards: prog.unlockedTechniqueCards,
      forgeDrafts: prog.forgeDrafts,
      hintsUsedByLevel: prog.hintsUsedByLevel,
    },
  });
}

/**
 * Merges a verified cloud progress record into the active account's scoped local state.
 */
export function mergeCloudProgressIntoLocal(
  local: PlayerState,
  cloudStateJson: string | null | undefined
): PlayerState {
  if (!cloudStateJson) return local;
  try {
    const parsed = JSON.parse(cloudStateJson) as Partial<PlayerState> & { version?: number };
    const cloudCompleted = Array.isArray(parsed.completedMissions)
      ? parsed.completedMissions.filter((m): m is WorldId => WORLD_IDS.includes(m as WorldId))
      : [];
    const mergedCompleted = Array.from(
      new Set([...local.completedMissions, ...cloudCompleted])
    );

    const cloudSkills = Array.isArray(parsed.skills) ? parsed.skills : [];
    const existingSkillKeys = new Set(
      local.skills.map((s) => `${s.skillId}:${s.missionId}:${s.summary}`)
    );
    const mergedSkills = [
      ...local.skills,
      ...cloudSkills.filter(
        (s) =>
          s &&
          typeof s.skillId === 'string' &&
          typeof s.missionId === 'string' &&
          !existingSkillKeys.has(`${s.skillId}:${s.missionId}:${s.summary}`)
      ),
    ];

    const cloudDrafts =
      parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {};
    const mergedDrafts: Record<WorldId, string> = { ...local.drafts };
    for (const worldId of WORLD_IDS) {
      const localText = local.drafts[worldId] ?? '';
      const cloudText =
        typeof (cloudDrafts as Record<string, unknown>)[worldId] === 'string'
          ? String((cloudDrafts as Record<string, unknown>)[worldId])
          : '';
      if (!localText.trim() && cloudText.trim()) {
        mergedDrafts[worldId] = cloudText;
      }
    }

    const localRecent = Array.isArray(local.recentCompletions) ? local.recentCompletions : [];
    const cloudRecent = Array.isArray(parsed.recentCompletions)
      ? parsed.recentCompletions.filter(
          (r) =>
            r &&
            typeof r.id === 'string' &&
            typeof r.completedAt === 'string' &&
            WORLD_IDS.includes(r.missionId as WorldId)
        )
      : [];
    const seenRecentIds = new Set(localRecent.map((r) => r.id));
    const mergedRecent = [
      ...localRecent,
      ...cloudRecent.filter((r) => !seenRecentIds.has(r.id)),
    ].slice(-25);

    const localProg = local.progression ?? getDefaultProgressionState();
    const cloudProg = hydrateProgression(
      parsed.progression,
      cloudCompleted,
      cloudSkills,
      typeof parsed.version === 'number' ? parsed.version : 1
    );

    const mergedXp = Math.max(localProg.xp, cloudProg.xp);
    const mergedLevelProgress: Record<string, LevelProgressRecord> = {
      ...localProg.levelProgress,
    };
    for (const [levelId, cloudRec] of Object.entries(cloudProg.levelProgress)) {
      const localRec = mergedLevelProgress[levelId];
      if (!localRec) {
        mergedLevelProgress[levelId] = cloudRec;
      } else {
        mergedLevelProgress[levelId] = {
          levelId,
          bestScore: Math.max(localRec.bestScore, cloudRec.bestScore),
          bestStars: Math.max(localRec.bestStars, cloudRec.bestStars) as 0 | 1 | 2 | 3,
          attemptsCount: Math.max(localRec.attemptsCount, cloudRec.attemptsCount),
          completedAt: localRec.completedAt ?? cloudRec.completedAt,
          bestAttemptId:
            localRec.bestScore >= cloudRec.bestScore
              ? localRec.bestAttemptId
              : cloudRec.bestAttemptId,
        };
      }
    }

    const mergedForgeDrafts: Record<string, string> = { ...localProg.forgeDrafts };
    for (const [levelId, cloudDraft] of Object.entries(cloudProg.forgeDrafts)) {
      if (!(mergedForgeDrafts[levelId] ?? '').trim() && cloudDraft.trim()) {
        mergedForgeDrafts[levelId] = cloudDraft;
      }
    }

    const mergedHints: Record<string, number> = { ...localProg.hintsUsedByLevel };
    for (const [levelId, cloudHints] of Object.entries(cloudProg.hintsUsedByLevel)) {
      mergedHints[levelId] = Math.max(mergedHints[levelId] ?? 0, cloudHints);
    }

    const mergedProgression: ForgeProgressionState = {
      xp: mergedXp,
      level: computeLevelFromXp(mergedXp).level,
      levelProgress: mergedLevelProgress,
      unlockedWorlds: Array.from(
        new Set([...localProg.unlockedWorlds, ...cloudProg.unlockedWorlds])
      ),
      unlockedTechniqueCards: Array.from(
        new Set([...localProg.unlockedTechniqueCards, ...cloudProg.unlockedTechniqueCards])
      ),
      forgeAttemptsByLevel: localProg.forgeAttemptsByLevel,
      forgeDrafts: mergedForgeDrafts,
      hintsUsedByLevel: mergedHints,
    };

    return {
      ...local,
      version: SAVE_FORMAT_VERSION,
      completedMissions: mergedCompleted,
      recentCompletions: mergedRecent,
      skills: mergedSkills,
      drafts: mergedDrafts,
      progression: mergedProgression,
    };
  } catch {
    return local;
  }
}

export function adoptGuestProgressIntoAccount(
  accountLocal: PlayerState,
  guestState: PlayerState,
  hasCloudProgress: boolean
): PlayerState {
  if (hasCloudProgress || !isBlankPlayerState(accountLocal) || isBlankPlayerState(guestState)) {
    return accountLocal;
  }
  return {
    ...accountLocal,
    version: SAVE_FORMAT_VERSION,
    completedMissions: [...guestState.completedMissions],
    recentCompletions: [...(guestState.recentCompletions ?? [])],
    skills: [...guestState.skills],
    drafts: { ...guestState.drafts },
    builderAttempts: [...guestState.builderAttempts],
    creativeAttempts: [...guestState.creativeAttempts],
    fighterAttempts: [...guestState.fighterAttempts],
    dataAttempts: [...guestState.dataAttempts],
    researchAttempts: [...guestState.researchAttempts],
    graduationAttempts: [...guestState.graduationAttempts],
    savedReplays: [...guestState.savedReplays],
    progression: {
      ...guestState.progression,
      levelProgress: { ...guestState.progression.levelProgress },
      unlockedWorlds: [...guestState.progression.unlockedWorlds],
      unlockedTechniqueCards: [...guestState.progression.unlockedTechniqueCards],
      forgeAttemptsByLevel: { ...guestState.progression.forgeAttemptsByLevel },
      forgeDrafts: { ...guestState.progression.forgeDrafts },
      hintsUsedByLevel: { ...guestState.progression.hintsUsedByLevel },
    },
  };
}

export function canWriteCloudProgress(params: {
  activeUid: string | null;
  hydratedUid: string | null;
  cloudSyncStatus: CloudSyncStatus;
}): boolean {
  return Boolean(
    params.activeUid &&
      params.hydratedUid === params.activeUid &&
      params.cloudSyncStatus === 'ready'
  );
}

export function addSkillEvidence(
  existing: SkillEvidence[],
  skillId: SkillId,
  missionId: WorldId,
  summary: string
): SkillEvidence[] {
  const alreadyRecorded = existing.some(
    (entry) =>
      entry.skillId === skillId &&
      entry.missionId === missionId &&
      entry.summary === summary
  );
  if (alreadyRecorded) return existing;
  return [
    ...existing,
    {
      skillId,
      missionId,
      summary,
      timestamp: new Date().toISOString(),
    },
  ];
}

export interface WordDiffToken {
  text: string;
  kind: 'same' | 'added' | 'removed';
}

export function diffPrompts(beforeText: string, afterText: string): {
  changed: boolean;
  tokens: WordDiffToken[];
} {
  const a = beforeText.trim();
  const b = afterText.trim();
  if (a === b) {
    return {
      changed: false,
      tokens: a ? [{ text: a, kind: 'same' }] : [],
    };
  }

  const wordsA = a ? a.split(/\s+/) : [];
  const wordsB = b ? b.split(/\s+/) : [];
  const m = wordsA.length;
  const n = wordsB.length;

  // Standard LCS table for clean word-level prompt comparison
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (wordsA[i] === wordsB[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (wordsA[i] === wordsB[j]) {
      tokens.push({ text: wordsA[i], kind: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ text: wordsA[i], kind: 'removed' });
      i++;
    } else {
      tokens.push({ text: wordsB[j], kind: 'added' });
      j++;
    }
  }
  while (i < m) {
    tokens.push({ text: wordsA[i], kind: 'removed' });
    i++;
  }
  while (j < n) {
    tokens.push({ text: wordsB[j], kind: 'added' });
    j++;
  }

  return { changed: true, tokens };
}
