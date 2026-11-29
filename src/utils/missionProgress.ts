import { MISSIONS } from '../missions/registry';
import { MissionCompletionRecord, PlayerState, WorldId } from '../types/game';

export interface WorldProgressSummary {
  worldId: WorldId;
  completedAttempts: number;
  totalAttempts: number;
  percent: number;
  isMissionCompleted: boolean;
  label: string;
  statusText: string;
}

export interface StreakEntry {
  id: string;
  missionId: WorldId;
  worldName: string;
  shortName: string;
  completedAt: string;
  detail: string;
}

export interface CompletionStreakSummary {
  /** Number of filled streak slots out of maxSlots (0..5) */
  count: number;
  maxSlots: number;
  /** Total successful missions recorded across history */
  totalSuccesses: number;
  /** Chronological list of the last `maxSlots` successful missions (oldest -> newest) */
  entries: StreakEntry[];
  isFullStreak: boolean;
}

const SHORT_WORLD_NAMES: Record<WorldId, string> = {
  builder: 'Builder',
  creative: 'Creative',
  fighter: 'Fighter',
  data: 'Data',
  research: 'Research',
  graduation: 'Grad',
};

const WORLD_IDS: WorldId[] = [
  'builder',
  'creative',
  'fighter',
  'data',
  'research',
  'graduation',
];

function getWorldName(worldId: WorldId): string {
  const found = MISSIONS.find((m) => m.id === worldId);
  return found ? found.worldName.replace(/^World \d+\s*·\s*/i, '') : SHORT_WORLD_NAMES[worldId];
}

export function getWorldProgress(state: PlayerState, worldId: WorldId): WorldProgressSummary {
  const isMissionCompleted = state.completedMissions.includes(worldId);

  let rawTotal = 0;
  let rawCompleted = 0;

  switch (worldId) {
    case 'builder':
      rawTotal = state.builderAttempts.length;
      rawCompleted = state.builderAttempts.filter((a) => a.allPassed).length;
      break;
    case 'creative':
      rawTotal = state.creativeAttempts.length;
      rawCompleted = state.creativeAttempts.filter((a) => a.allImageCriteriaMet).length;
      break;
    case 'fighter':
      rawTotal = state.fighterAttempts.length;
      rawCompleted = state.fighterAttempts.filter(
        (a) => a.lastSoloResult?.winner === 'player1'
      ).length;
      break;
    case 'data':
      rawTotal = state.dataAttempts.length;
      rawCompleted = state.dataAttempts.filter((a) => a.answersOrganizerQuestion).length;
      break;
    case 'research':
      rawTotal = state.researchAttempts.length;
      rawCompleted = state.researchAttempts.filter((a) => a.satisfiesOrganizerBrief).length;
      break;
    case 'graduation':
      rawTotal = state.graduationAttempts.length;
      rawCompleted = state.graduationAttempts.filter((a) => a.allPassed).length;
      break;
  }

  // If mission is completed (e.g. synced from another device without local attempt history),
  // reflect at least 1 completed attempt so progress bar matches the Completed badge honestly.
  const completedAttempts = isMissionCompleted ? Math.max(rawCompleted, 1) : rawCompleted;
  const totalAttempts = Math.max(rawTotal, completedAttempts);

  const percent =
    totalAttempts === 0 ? 0 : Math.min(100, Math.round((completedAttempts / totalAttempts) * 100));

  let label: string;
  if (totalAttempts === 0) {
    label = '0 attempts completed';
  } else {
    const noun = totalAttempts === 1 ? 'attempt' : 'attempts';
    label = `${completedAttempts} of ${totalAttempts} ${noun} completed`;
  }

  let statusText: string;
  if (totalAttempts === 0) {
    statusText = 'Not started';
  } else if (completedAttempts === 0) {
    statusText = 'In progress';
  } else {
    statusText = `${percent}%`;
  }

  return {
    worldId,
    completedAttempts,
    totalAttempts,
    percent,
    isMissionCompleted,
    label,
    statusText,
  };
}

export function getAllWorldProgress(state: PlayerState): Record<WorldId, WorldProgressSummary> {
  return {
    builder: getWorldProgress(state, 'builder'),
    creative: getWorldProgress(state, 'creative'),
    fighter: getWorldProgress(state, 'fighter'),
    data: getWorldProgress(state, 'data'),
    research: getWorldProgress(state, 'research'),
    graduation: getWorldProgress(state, 'graduation'),
  };
}

function parseTimestamp(iso: string, fallbackOrder: number): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallbackOrder;
}

/**
 * Computes the Completion Streak from the player's last `maxSlots` (default 5)
 * successful missions across all worlds, deduplicating local passing attempts
 * against recentCompletions records and backfilling cloud/legacy completedMissions.
 */
export function getCompletionStreak(
  state: PlayerState,
  maxSlots = 5
): CompletionStreakSummary {
  const events: Array<StreakEntry & { sortKey: number }> = [];
  const localPassingByWorld = new Map<WorldId, number[]>();

  const pushLocalPass = (
    id: string,
    missionId: WorldId,
    attemptNumber: number,
    createdAt: string,
    fallbackOrder: number
  ) => {
    const ts = parseTimestamp(createdAt, fallbackOrder);
    const list = localPassingByWorld.get(missionId) ?? [];
    list.push(ts);
    localPassingByWorld.set(missionId, list);

    const worldName = getWorldName(missionId);
    events.push({
      id,
      missionId,
      worldName,
      shortName: SHORT_WORLD_NAMES[missionId],
      completedAt: createdAt,
      detail: `${worldName} · Attempt #${attemptNumber}`,
      sortKey: ts,
    });
  };

  let fallbackSeq = 1;
  for (const a of state.builderAttempts) {
    if (a.allPassed) pushLocalPass(a.id, 'builder', a.attemptNumber, a.createdAt, fallbackSeq++);
  }
  for (const a of state.creativeAttempts) {
    if (a.allImageCriteriaMet) {
      pushLocalPass(a.id, 'creative', a.attemptNumber, a.createdAt, fallbackSeq++);
    }
  }
  for (const a of state.fighterAttempts) {
    if (a.lastSoloResult?.winner === 'player1') {
      pushLocalPass(a.id, 'fighter', a.attemptNumber, a.createdAt, fallbackSeq++);
    }
  }
  for (const a of state.dataAttempts) {
    if (a.answersOrganizerQuestion) {
      pushLocalPass(a.id, 'data', a.attemptNumber, a.createdAt, fallbackSeq++);
    }
  }
  for (const a of state.researchAttempts) {
    if (a.satisfiesOrganizerBrief) {
      pushLocalPass(a.id, 'research', a.attemptNumber, a.createdAt, fallbackSeq++);
    }
  }
  for (const a of state.graduationAttempts) {
    if (a.allPassed) {
      pushLocalPass(a.id, 'graduation', a.attemptNumber, a.createdAt, fallbackSeq++);
    }
  }

  // Merge cloud-synced/recorded recentCompletions without double-counting local passing attempts
  const recorded: MissionCompletionRecord[] = Array.isArray(state.recentCompletions)
    ? state.recentCompletions
    : [];
  const representedWorlds = new Set<WorldId>(events.map((e) => e.missionId));

  for (const rec of recorded) {
    if (!rec || !WORLD_IDS.includes(rec.missionId)) continue;
    const recTs = parseTimestamp(rec.completedAt, fallbackSeq++);
    const localTimestamps = localPassingByWorld.get(rec.missionId) ?? [];
    const matchesLocalAttempt = localTimestamps.some((t) => Math.abs(t - recTs) <= 60_000);
    if (matchesLocalAttempt) continue;

    // Avoid duplicating identical recorded entries within 10s
    const dupRecorded = events.some(
      (e) => e.missionId === rec.missionId && Math.abs(e.sortKey - recTs) <= 10_000
    );
    if (dupRecorded) continue;

    const worldName = getWorldName(rec.missionId);
    representedWorlds.add(rec.missionId);
    events.push({
      id: rec.id,
      missionId: rec.missionId,
      worldName,
      shortName: SHORT_WORLD_NAMES[rec.missionId],
      completedAt: rec.completedAt,
      detail: `${worldName} · Completed`,
      sortKey: recTs,
    });
  }

  // Backfill any legacy or cloud-synced completedMissions that have no attempt/completion record
  for (let i = 0; i < state.completedMissions.length; i++) {
    const worldId = state.completedMissions[i];
    if (!WORLD_IDS.includes(worldId) || representedWorlds.has(worldId)) continue;
    const worldName = getWorldName(worldId);
    events.push({
      id: `legacy-${worldId}`,
      missionId: worldId,
      worldName,
      shortName: SHORT_WORLD_NAMES[worldId],
      completedAt: '',
      detail: `${worldName} · Completed`,
      sortKey: i + 1,
    });
  }

  events.sort((a, b) => a.sortKey - b.sortKey);

  const totalSuccesses = events.length;
  const recentEntries: StreakEntry[] = events
    .slice(-maxSlots)
    .map(({ sortKey: _ignored, ...rest }) => rest);

  return {
    count: recentEntries.length,
    maxSlots,
    totalSuccesses,
    entries: recentEntries,
    isFullStreak: recentEntries.length >= maxSlots,
  };
}
