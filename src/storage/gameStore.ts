import {
  PlayerState,
  SkillEvidence,
  SkillId,
  WorldId,
} from '../types/game';

const STORAGE_KEY = 'prompt_arena_state_v1';

export function getDefaultPlayerState(): PlayerState {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  return {
    completedMissions: [],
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
      textModel: 'gemini-4-hydrogen',
      imageModel: 'gemini-3.1-flash-lite-image',
      showThoughtProcess: false,
    },
  };
}

export function hydratePlayerState(raw: string | null): PlayerState {
  const fallback = getDefaultPlayerState();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerState>;
    return {
      ...fallback,
      ...parsed,
      drafts: {
        ...fallback.drafts,
        ...(parsed.drafts ?? {}),
      },
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
      },
      completedMissions: Array.isArray(parsed.completedMissions)
        ? parsed.completedMissions
        : [],
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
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
    };
  } catch {
    return fallback;
  }
}

export function loadPlayerState(): PlayerState {
  if (typeof window === 'undefined') return getDefaultPlayerState();
  try {
    return hydratePlayerState(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return getDefaultPlayerState();
  }
}

export function savePlayerState(state: PlayerState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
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
