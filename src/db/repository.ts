import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { arena3dScores, playerProgress, searchFactChecks, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const cleanName = (displayName?.trim() || email.split('@')[0] || 'Player').slice(0, 60);
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: cleanName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: cleanName,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Could not synchronize user profile right now.', { cause: error });
  }
}

export async function getProgressForUid(uid: string) {
  try {
    const rows = await db
      .select({
        stateJson: playerProgress.stateJson,
        completedCount: playerProgress.completedCount,
        updatedAt: playerProgress.updatedAt,
      })
      .from(playerProgress)
      .innerJoin(users, eq(playerProgress.userId, users.id))
      .where(eq(users.uid, uid))
      .limit(1);

    return rows[0] ?? null;
  } catch (error) {
    console.error('Database progress fetch failed:', error);
    throw new Error('Could not load saved progress right now.', { cause: error });
  }
}

export async function saveProgressForUser(
  userId: number,
  stateJson: string,
  completedCount: number
) {
  try {
    const rows = await db
      .insert(playerProgress)
      .values({
        userId,
        stateJson,
        completedCount,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: playerProgress.userId,
        set: {
          stateJson,
          completedCount,
          updatedAt: new Date(),
        },
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error('Database progress save failed:', error);
    throw new Error('Could not save progress right now.', { cause: error });
  }
}

export async function recordArena3dScore(
  userId: number,
  playerName: string,
  score: number,
  waveReached: number,
  crystalHpPct: number
) {
  try {
    const rows = await db
      .insert(arena3dScores)
      .values({
        userId,
        playerName: playerName.slice(0, 60),
        score: Math.max(0, Math.round(score)),
        waveReached: Math.max(1, Math.round(waveReached)),
        crystalHpPct: Math.max(0, Math.min(100, Math.round(crystalHpPct))),
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error('Database score insert failed:', error);
    throw new Error('Could not record arena score right now.', { cause: error });
  }
}

export async function getArena3dLeaderboard(uid: string) {
  try {
    const topScores = await db
      .select({
        id: arena3dScores.id,
        playerName: arena3dScores.playerName,
        score: arena3dScores.score,
        waveReached: arena3dScores.waveReached,
        crystalHpPct: arena3dScores.crystalHpPct,
        createdAt: arena3dScores.createdAt,
      })
      .from(arena3dScores)
      .orderBy(desc(arena3dScores.score), desc(arena3dScores.createdAt))
      .limit(10);

    const personalRows = await db
      .select({
        score: arena3dScores.score,
        waveReached: arena3dScores.waveReached,
        crystalHpPct: arena3dScores.crystalHpPct,
      })
      .from(arena3dScores)
      .innerJoin(users, eq(arena3dScores.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(arena3dScores.score))
      .limit(1);

    return {
      topScores,
      personalBest: personalRows[0] ?? null,
    };
  } catch (error) {
    console.error('Database leaderboard fetch failed:', error);
    throw new Error('Could not load leaderboard right now.', { cause: error });
  }
}

export async function saveSearchFactCheck(
  userId: number,
  query: string,
  answerSummary: string,
  sourcesJson: string
) {
  try {
    const rows = await db
      .insert(searchFactChecks)
      .values({
        userId,
        query: query.slice(0, 300),
        answerSummary: answerSummary.slice(0, 4000),
        sourcesJson,
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error('Database search check insert failed:', error);
    throw new Error('Could not save fact check right now.', { cause: error });
  }
}

export async function getRecentSearchFactChecks(uid: string) {
  try {
    return await db
      .select({
        id: searchFactChecks.id,
        query: searchFactChecks.query,
        answerSummary: searchFactChecks.answerSummary,
        sourcesJson: searchFactChecks.sourcesJson,
        createdAt: searchFactChecks.createdAt,
      })
      .from(searchFactChecks)
      .innerJoin(users, eq(searchFactChecks.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(searchFactChecks.createdAt))
      .limit(8);
  } catch (error) {
    console.error('Database search history fetch failed:', error);
    throw new Error('Could not load saved web verifications right now.', { cause: error });
  }
}
