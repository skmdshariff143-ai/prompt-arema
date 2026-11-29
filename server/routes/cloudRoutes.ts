import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  getArena3dLeaderboard,
  getOrCreateUser,
  getProgressForUid,
  getRecentSearchFactChecks,
  recordArena3dScore,
  saveProgressForUser,
} from '../../src/db/repository.ts';
import { requireAuth, type AuthRequest } from '../../src/middleware/auth.ts';

const cloudProgressPutSchema = z.object({
  stateJson: z.string().min(2).max(250_000),
  completedCount: z.coerce.number().int().min(0).max(500),
});

const arena3dScorePostSchema = z.object({
  score: z.coerce.number().int().min(0).max(1_000_000),
  waveReached: z.coerce.number().int().min(1).max(99),
  crystalHpPct: z.coerce.number().int().min(0).max(100),
  playerName: z.string().trim().min(1).max(60).optional(),
});

export function createCloudRouter(): Router {
  const router = Router();

  router.get('/progress', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email || `${uid}@user.local`, req.user!.name);
      const progress = await getProgressForUid(uid);
      res.json({ progress });
    } catch {
      res.status(500).json({ error: 'Could not load saved progress right now.' });
    }
  });

  router.put('/progress', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = cloudProgressPutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid progress payload.' });
      return;
    }

    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email || `${uid}@user.local`,
        req.user!.name
      );
      const saved = await saveProgressForUser(
        user.id,
        parsed.data.stateJson,
        parsed.data.completedCount
      );
      res.json({ updatedAt: saved.updatedAt, completedCount: saved.completedCount });
    } catch {
      res.status(500).json({ error: 'Could not save progress right now.' });
    }
  });

  router.get('/arena3d/leaderboard', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email || `${uid}@user.local`, req.user!.name);
      const data = await getArena3dLeaderboard(uid);
      res.json(data);
    } catch {
      res.status(500).json({ error: 'Could not load leaderboard right now.' });
    }
  });

  router.post('/arena3d/scores', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = arena3dScorePostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid score submission.' });
      return;
    }

    try {
      const uid = req.user!.uid;
      const user = await getOrCreateUser(
        uid,
        req.user!.email || `${uid}@user.local`,
        parsed.data.playerName || req.user!.name
      );
      const saved = await recordArena3dScore(
        user.id,
        parsed.data.playerName || user.displayName,
        parsed.data.score,
        parsed.data.waveReached,
        parsed.data.crystalHpPct
      );
      const leaderboard = await getArena3dLeaderboard(uid);
      res.status(201).json({ saved, ...leaderboard });
    } catch {
      res.status(500).json({ error: 'Could not record score right now.' });
    }
  });

  router.get('/search-checks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      await getOrCreateUser(uid, req.user!.email || `${uid}@user.local`, req.user!.name);
      const rows = await getRecentSearchFactChecks(uid);
      const history = rows.map((row) => {
        let sources: Array<{ title: string; uri: string }> = [];
        try {
          const parsed = JSON.parse(row.sourcesJson);
          if (Array.isArray(parsed)) {
            sources = parsed;
          }
        } catch {
          sources = [];
        }
        return {
          id: row.id,
          query: row.query,
          answerSummary: row.answerSummary,
          sources,
          createdAt: row.createdAt,
        };
      });
      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Could not load saved web verifications right now.' });
    }
  });

  return router;
}
