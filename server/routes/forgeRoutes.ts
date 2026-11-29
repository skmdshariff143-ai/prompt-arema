import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  getForgeLevelById,
  listPublicForgeLevels,
  toPublicLevel,
} from '../../src/levels/registry.ts';
import {
  checkRateLimit,
  countTokensForText,
  estimateTokenCount,
} from '../ai/cacheAndLimits.ts';
import { executeForgeJudge, executeForgeRun } from '../ai/forgeEngine.ts';
import {
  getGeminiClient,
  hasConfiguredApiKey,
  logGeminiFailure,
  mapGeminiError,
  resolveJudgeModel,
  resolveTextModel,
} from '../ai/modelConfig.ts';

const runBodySchema = z.object({
  levelId: z.string().trim().min(1).max(64),
  prompt: z.string().trim().min(1, 'Please enter a prompt.').max(4000, 'Prompt is too long.'),
  mode: z.enum(['live', 'demo']).default('live'),
  model: z.string().optional(),
});

const judgeBodySchema = z.object({
  levelId: z.string().trim().min(1).max(64),
  prompt: z.string().trim().min(1, 'Prompt is required.').max(4000),
  rawOutput: z.string().max(12000),
  tokenCount: z.number().int().min(0).max(50000).optional(),
  hintsUsed: z.number().int().min(0).max(3).default(0),
  mode: z.enum(['live', 'demo']).default('live'),
  model: z.string().optional(),
});

const tokensBodySchema = z.object({
  text: z.string().max(8000),
  model: z.string().optional(),
  mode: z.enum(['live', 'demo']).optional(),
});

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : req.socket.remoteAddress;
  return ip || 'unknown-client';
}

export function createForgeRouter(): Router {
  const router = Router();

  router.get('/levels', (_req: Request, res: Response) => {
    res.json({ levels: listPublicForgeLevels() });
  });

  router.get('/levels/:levelId', (req: Request, res: Response) => {
    const level = getForgeLevelById(req.params.levelId);
    if (!level) {
      res.status(404).json({ error: 'Level not found.', code: 'NOT_FOUND' });
      return;
    }
    res.json({ level: toPublicLevel(level) });
  });

  router.post('/tokens', async (req: Request, res: Response) => {
    const parsed = tokensBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid token count request.' });
      return;
    }
    const { text, model, mode } = parsed.data;
    if (!text.trim()) {
      res.json({ tokenCount: 0, exact: true });
      return;
    }
    if (mode === 'demo' || !hasConfiguredApiKey()) {
      res.json({ tokenCount: estimateTokenCount(text), exact: false });
      return;
    }
    const resolved = resolveTextModel(model);
    const tokenCount = await countTokensForText(getGeminiClient(), resolved, text);
    res.json({ tokenCount, exact: true });
  });

  router.post('/run', async (req: Request, res: Response) => {
    const parsed = runBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid run request.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    const { levelId, prompt, mode, model } = parsed.data;
    // Always load level strictly server-side; client never supplies systemInstruction or hiddenTests
    const level = getForgeLevelById(levelId);
    if (!level) {
      res.status(404).json({ error: 'Unknown level ID.', code: 'NOT_FOUND' });
      return;
    }

    if (mode === 'live') {
      if (!hasConfiguredApiKey()) {
        const mapped = {
          status: 503,
          code: 'NO_KEY' as const,
          message:
            'Live AI is not configured on this server. Your prompt is safe—switch to Demo Mode to play right away.',
        };
        logGeminiFailure('/api/forge/run', resolveTextModel(model), mapped);
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        return;
      }

      const limit = checkRateLimit(`forge-run:${getClientKey(req)}`, 40, 60_000);
      if (!limit.allowed) {
        res.status(429).json({
          error: `Too many live runs in a short window. Wait ${limit.retryAfterSec}s or continue immediately in Demo Mode.`,
          code: 'RATE_LIMITED',
        });
        return;
      }
    }

    const resolvedModel = resolveTextModel(model);
    try {
      const result = await executeForgeRun({
        level,
        prompt,
        mode,
        requestedModel: resolvedModel,
      });
      res.json({
        levelId: level.id,
        rawOutput: result.rawOutput,
        tokenCount: result.tokenCount,
        mode: result.mode,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      logGeminiFailure('/api/forge/run', resolvedModel, mapped);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  router.post('/judge', async (req: Request, res: Response) => {
    const parsed = judgeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid judge request.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    const { levelId, prompt, rawOutput, tokenCount, hintsUsed, mode, model } = parsed.data;
    const level = getForgeLevelById(levelId);
    if (!level) {
      res.status(404).json({ error: 'Unknown level ID.', code: 'NOT_FOUND' });
      return;
    }

    if (mode === 'live') {
      if (!hasConfiguredApiKey()) {
        const mapped = {
          status: 503,
          code: 'NO_KEY' as const,
          message:
            'Live AI judge is not configured on this server. Switch to Demo Mode to evaluate locally.',
        };
        logGeminiFailure('/api/forge/judge', resolveJudgeModel(model), mapped);
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        return;
      }

      const limit = checkRateLimit(`forge-judge:${getClientKey(req)}`, 40, 60_000);
      if (!limit.allowed) {
        res.status(429).json({
          error: `Judge rate limit reached. Wait ${limit.retryAfterSec}s or switch to Demo Mode.`,
          code: 'RATE_LIMITED',
        });
        return;
      }
    }

    const resolvedModel = resolveJudgeModel(model);
    try {
      const attempt = await executeForgeJudge({
        level,
        prompt,
        rawOutput,
        tokenCount,
        hintsUsed,
        mode,
        requestedModel: resolvedModel,
      });
      res.json(attempt);
    } catch (err) {
      const mapped = mapGeminiError(err);
      logGeminiFailure('/api/forge/judge', resolvedModel, mapped);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  return router;
}
