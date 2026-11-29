import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  getArena3dLeaderboard,
  getOrCreateUser,
  getProgressForUid,
  getRecentSearchFactChecks,
  recordArena3dScore,
  saveProgressForUser,
  saveSearchFactCheck,
} from './src/db/repository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TEXT_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const ALLOWED_IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
] as const;

const DEFAULT_TEXT_MODEL = ALLOWED_TEXT_MODELS.includes(
  process.env.GEMINI_TEXT_MODEL as (typeof ALLOWED_TEXT_MODELS)[number]
)
  ? (process.env.GEMINI_TEXT_MODEL as string)
  : 'gemini-4-hydrogen';

const DEFAULT_IMAGE_MODEL = ALLOWED_IMAGE_MODELS.includes(
  process.env.GEMINI_IMAGE_MODEL as (typeof ALLOWED_IMAGE_MODELS)[number]
)
  ? (process.env.GEMINI_IMAGE_MODEL as string)
  : 'gemini-3.1-flash-lite-image';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveTextModel(requested?: string): string {
  if (
    requested &&
    ALLOWED_TEXT_MODELS.includes(requested as (typeof ALLOWED_TEXT_MODELS)[number])
  ) {
    return requested;
  }
  return DEFAULT_TEXT_MODEL;
}

function resolveImageModel(requested?: string): string {
  if (
    requested &&
    ALLOWED_IMAGE_MODELS.includes(requested as (typeof ALLOWED_IMAGE_MODELS)[number])
  ) {
    return requested;
  }
  return DEFAULT_IMAGE_MODEL;
}

function mapGeminiError(err: unknown): {
  status: number;
  code: 'NO_KEY' | 'QUOTA' | 'FORBIDDEN' | 'NOT_FOUND' | 'MODEL_ERROR';
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA',
      message:
        'The live AI model hit a rate or quota limit (or requires a billing-enabled API key). Your prompt is safe—you can retry or switch to Demo Mode.',
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      code: 'FORBIDDEN',
      message:
        'Live AI access was rejected for this model with the current API key. Check Settings > Secrets or use Demo Mode to continue playing.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message:
        'The selected model is currently unavailable in this environment. Switch models in Preferences or use Demo Mode.',
    };
  }
  return {
    status: 502,
    code: 'MODEL_ERROR',
    message:
      'The live AI request could not be completed right now. Your prompt has been preserved—try again or use Demo Mode.',
  };
}

// ---------------- ZOD VALIDATION SCHEMAS ----------------

const promptBodySchema = z.object({
  prompt: z.string().trim().min(1, 'Please enter a prompt.').max(2000, 'Prompt is too long.'),
  model: z.string().optional(),
});

const safeHex = (fallback: string) =>
  z.string().transform((val) => {
    const trimmed = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return fallback;
  });

const quizConfigSchema = z.object({
  title: z.string().trim().min(1).transform((s) => s.slice(0, 80)).catch('Tech Fest Trivia Quiz'),
  subtitle: z.string().trim().min(1).transform((s) => s.slice(0, 120)).catch('Official 3-question booth challenge'),
  layoutMode: z.enum(['one-at-a-time', 'all-at-once']).catch('one-at-a-time'),
  pointsPerCorrect: z.coerce.number().transform((n) => Math.max(0, Math.min(100, Math.round(n)))).catch(1),
  pointsPerWrong: z.coerce.number().transform((n) => Math.max(-20, Math.min(20, Math.round(n)))).catch(0),
  lockBehavior: z
    .enum(['lock-after-first', 'allow-repeat-scoring', 'allow-change-without-double-score'])
    .catch('lock-after-first'),
  hasRestartButton: z.boolean().catch(true),
  restartClearsScore: z.boolean().catch(true),
  restartReturnsToFirst: z.boolean().catch(true),
  showAnswerFeedback: z.boolean().catch(true),
  showProgressCounter: z.boolean().catch(true),
  accentColor: z.enum(['cobalt', 'teal', 'amber', 'indigo']).catch('cobalt'),
  understoodSummary: z.string().trim().min(1).transform((s) => s.slice(0, 420)).catch('Configured Tech Fest quiz from your prompt.'),
  assumptions: z.array(z.string().transform((s) => s.slice(0, 240))).transform((arr) => arr.slice(0, 8)).catch([]),
  specifiedByPlayer: z.array(z.string().transform((s) => s.slice(0, 240))).transform((arr) => arr.slice(0, 8)).catch([]),
});

const fighterBuildSchema = z.object({
  name: z.string().trim().min(1).transform((s) => s.slice(0, 32)).catch('Aegis Warden'),
  title: z.string().trim().min(1).transform((s) => s.slice(0, 48)).catch('Crystal Guardian'),
  silhouette: z.enum(['knight', 'golem', 'ranger', 'mage']).catch('knight'),
  equipment: z.enum(['shield', 'spear', 'staff', 'hammer', 'blade', 'orb']).catch('shield'),
  primaryColor: safeHex('#0D9488').catch('#0D9488'),
  accentColor: safeHex('#F59E0B').catch('#F59E0B'),
  abilities: z
    .array(z.enum(['strike', 'block', 'dash', 'slow']))
    .transform((arr) => arr.slice(0, 4))
    .catch(['strike', 'block']),
  behaviors: z
    .array(z.enum(['guard_crystal', 'chase_scout', 'return_on_threat', 'intercept_mid']))
    .transform((arr) => (arr.length > 0 ? arr.slice(0, 4) : ['guard_crystal' as const]))
    .catch(['guard_crystal']),
  conflictPriority: z
    .enum(['protect_crystal_first', 'eliminate_enemy_first', 'balanced'])
    .catch('balanced'),
  defenseRadius: z.coerce.number().transform((n) => Math.max(75, Math.min(170, Math.round(n)))).catch(105),
  understoodSummary: z.string().trim().min(1).transform((s) => s.slice(0, 420)).catch('Interpreted guardian build from your prompt.'),
  assumptions: z.array(z.string().transform((s) => s.slice(0, 240))).transform((arr) => arr.slice(0, 8)).catch([]),
  unsupportedRequests: z.array(z.string().transform((s) => s.slice(0, 140))).transform((arr) => arr.slice(0, 8)).catch([]),
});

const workflowConfigSchema = z.object({
  workflowName: z.string().trim().min(1).transform((s) => s.slice(0, 80)).catch('Tech Fest Registration Flow'),
  deduplicationStrategy: z.enum(['none', 'by_email', 'by_submission_id']).catch('none'),
  lockSubmitButtonWhilePending: z.boolean().catch(false),
  validateEmailRequired: z.boolean().catch(true),
  sendConfirmationOnNewOnly: z.boolean().catch(false),
  duplicateResponseMessage: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 160))
    .catch('You are already registered — no duplicate confirmation sent.'),
  understoodSummary: z.string().trim().min(1).transform((s) => s.slice(0, 420)).catch('Configured registration workflow from your prompt.'),
  assumptions: z.array(z.string().transform((s) => s.slice(0, 240))).transform((arr) => arr.slice(0, 8)).catch([]),
  specifiedByPlayer: z.array(z.string().transform((s) => s.slice(0, 240))).transform((arr) => arr.slice(0, 8)).catch([]),
});

const dataPlanChoiceSchema = z.object({
  field: z.string().trim().min(1).transform((s) => s.slice(0, 48)).catch('Rule'),
  choice: z.string().trim().min(1).transform((s) => s.slice(0, 160)).catch('Default setting'),
  sourceDetail: z.string().trim().transform((s) => s.slice(0, 180)).optional(),
  reason: z.string().trim().transform((s) => s.slice(0, 180)).optional(),
});

const dataPlanSchema = z.object({
  metric: z
    .enum([
      'net_revenue',
      'gross_revenue',
      'units_sold',
      'net_units',
      'refund_amount',
      'ambiguous',
    ])
    .catch('ambiguous'),
  grouping: z.enum(['stall', 'item']).catch('stall'),
  sortDirection: z.enum(['desc', 'asc']).catch('desc'),
  evidenceMode: z
    .enum(['winner_only', 'full_ranking', 'totals_and_ranking'])
    .catch('totals_and_ranking'),
  needsClarification: z.boolean().catch(false),
  clarificationQuestion: z
    .string()
    .trim()
    .transform((s) => (s ? s.slice(0, 260) : null))
    .nullable()
    .catch(null),
  plainEnglishPlan: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 420))
    .catch('Interpreted your analysis instructions into a structured plan.'),
  fromPrompt: z
    .array(dataPlanChoiceSchema)
    .transform((arr) => arr.slice(0, 8))
    .catch([]),
  assumed: z
    .array(dataPlanChoiceSchema)
    .transform((arr) => arr.slice(0, 8))
    .catch([]),
});

const researchPlanNoteSchema = z.object({
  field: z.string().trim().min(1).transform((s) => s.slice(0, 48)).catch('Rule'),
  choice: z.string().trim().min(1).transform((s) => s.slice(0, 180)).catch('Default setting'),
  matchedPhrase: z
    .string()
    .trim()
    .transform((s) => (s ? s.slice(0, 160) : undefined))
    .nullish()
    .transform((v) => v ?? undefined)
    .catch(undefined),
  reason: z
    .string()
    .trim()
    .transform((s) => (s ? s.slice(0, 180) : undefined))
    .nullish()
    .transform((v) => v ?? undefined)
    .catch(undefined),
});

const researchPlanSchema = z.object({
  topicsRequested: z
    .array(z.enum(['venue', 'date', 'start_time', 'arrival_time', 'certificates']))
    .transform((arr) => Array.from(new Set(arr)).slice(0, 5))
    .catch([]),
  sourceScope: z
    .enum(['all_available', 'only_original_d1', 'explicit_docs'])
    .catch('all_available'),
  allowedDocIds: z
    .array(z.enum(['D1', 'D2', 'D3', 'D4']))
    .transform((arr) => Array.from(new Set(arr)).slice(0, 4))
    .catch(['D1', 'D2', 'D3', 'D4']),
  preferUpdatedVenue: z.boolean().catch(true),
  requestedQuotesInPrompt: z.boolean().catch(false),
  requestedMissingCheckInPrompt: z.boolean().catch(false),
  needsClarification: z.boolean().catch(false),
  clarificationQuestion: z
    .string()
    .trim()
    .transform((s) => (s ? s.slice(0, 260) : null))
    .nullable()
    .catch(null),
  plainEnglishPlan: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 420))
    .catch('Interpreted your research assistant prompt into a structured plan.'),
  fromPrompt: z
    .array(researchPlanNoteSchema)
    .transform((arr) => arr.slice(0, 8))
    .catch([]),
  appSupplied: z
    .array(researchPlanNoteSchema)
    .transform((arr) => arr.slice(0, 8))
    .catch([]),
});


const reviewBodySchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  imageDataUrl: z
    .string()
    .regex(/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/, 'Invalid image data URL.')
    .max(8_000_000, 'Image payload too large.'),
  model: z.string().optional(),
});

const reviewOutputSchema = z.object({
  understoodSummary: z.string().min(1).max(320),
  overallNote: z.string().min(1).max(320),
  imageFeedback: z
    .array(
      z.object({
        id: z.enum(['headline', 'robot', 'palette', 'qr_space']),
        verdict: z.enum(['Met', 'Missed', 'Unclear']),
        observation: z.string().min(1).max(220),
      })
    )
    .length(4),
});

const ABILITY_COSTS: Record<string, number> = {
  strike: 2,
  block: 3,
  dash: 3,
  slow: 4,
};

function enforceFighterRules(raw: z.infer<typeof fighterBuildSchema>) {
  const uniqueAbilities = Array.from(new Set(raw.abilities));
  const energySpent = uniqueAbilities.reduce((sum, a) => sum + (ABILITY_COSTS[a] ?? 0), 0);
  const flaggedIssues: string[] = [];

  if (energySpent > 10) {
    flaggedIssues.push(
      `Over energy budget: selected abilities cost ${energySpent} energy (limit is 10).`
    );
  }
  if (uniqueAbilities.length === 0) {
    flaggedIssues.push(
      'No abilities equipped. Add at least one ability such as Strike (2) or Slow (4).'
    );
  }
  for (const req of raw.unsupportedRequests) {
    flaggedIssues.push(`Unsupported power "${req}" cannot be used in the arena ruleset.`);
  }

  return {
    ...raw,
    abilities: uniqueAbilities,
    energySpent,
    energyBudget: 10,
    flaggedIssues,
    isValid:
      energySpent <= 10 &&
      uniqueAbilities.length > 0 &&
      raw.unsupportedRequests.length === 0,
  };
}

// ---------------- EXPRESS APP ----------------

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/api/config', (_req: Request, res: Response) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const hasApiKey = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
  res.json({
    defaultTextModel: DEFAULT_TEXT_MODEL,
    defaultImageModel: DEFAULT_IMAGE_MODEL,
    allowedTextModels: [...ALLOWED_TEXT_MODELS],
    allowedImageModels: [...ALLOWED_IMAGE_MODELS],
    hasApiKey,
  });
});

// World 1: Builder Lab — translate player prompt into validated QuizConfig
app.post('/api/builder/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live Gemini API key is not configured in this preview. Your prompt is preserved—use Demo Mode to play right away.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Player prompt for the Tech Fest Quiz app:\n"""\n${parsedBody.data.prompt}\n"""`,
      config: {
        systemInstruction:
          'You translate a student prompt into a JSON configuration for a 3-question Tech Fest Quiz app. ' +
          'CRITICAL HONESTY RULE: Never deliberately introduce a bug just because the player omitted a detail. ' +
          'If the player omits a setting, use these documented safe defaults and explicitly list them in "assumptions": ' +
          'layoutMode="one-at-a-time", pointsPerCorrect=1, pointsPerWrong=0, lockBehavior="lock-after-first", hasRestartButton=true, restartClearsScore=true, restartReturnsToFirst=true. ' +
          'HOWEVER, if the player explicitly asks for a different behavior (e.g., all questions on one page, 2 or 10 points per question, clicking answers again for extra points -> lockBehavior="allow-repeat-scoring", keeping score on restart -> restartClearsScore=false, or omitting restart), faithfully honor their exact instruction so testing reveals the real consequence. ' +
          'Write plain, friendly English in understoodSummary, assumptions, and specifiedByPlayer.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            layoutMode: { type: Type.STRING, enum: ['one-at-a-time', 'all-at-once'] },
            pointsPerCorrect: { type: Type.INTEGER },
            pointsPerWrong: { type: Type.INTEGER },
            lockBehavior: {
              type: Type.STRING,
              enum: [
                'lock-after-first',
                'allow-repeat-scoring',
                'allow-change-without-double-score',
              ],
            },
            hasRestartButton: { type: Type.BOOLEAN },
            restartClearsScore: { type: Type.BOOLEAN },
            restartReturnsToFirst: { type: Type.BOOLEAN },
            showAnswerFeedback: { type: Type.BOOLEAN },
            showProgressCounter: { type: Type.BOOLEAN },
            accentColor: { type: Type.STRING, enum: ['cobalt', 'teal', 'amber', 'indigo'] },
            understoodSummary: { type: Type.STRING },
            assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            specifiedByPlayer: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'title',
            'layoutMode',
            'pointsPerCorrect',
            'pointsPerWrong',
            'lockBehavior',
            'hasRestartButton',
            'restartClearsScore',
            'restartReturnsToFirst',
            'understoodSummary',
            'assumptions',
            'specifiedByPlayer',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const validated = quizConfigSchema.parse(JSON.parse(jsonText));
    res.json({ mode: 'live-ai', modelUsed: model, config: validated });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// World 2: Creative Studio — generate live poster image
app.post('/api/creative/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live image generation requires a configured Gemini API key. Your prompt is preserved—use Demo Poster mode to compose and inspect a local poster.',
    });
    return;
  }

  const imageModel = resolveImageModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model: imageModel,
      contents: {
        parts: [
          {
            text: `Create a vertical 3:4 college event poster following these exact instructions from the designer:\n${parsedBody.data.prompt}`,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: '3:4',
        },
      },
    });

    let imageDataUrl: string | null = null;
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!imageDataUrl) {
      res.status(502).json({
        code: 'MODEL_ERROR',
        error:
          'The image model returned text without an image. Try adjusting your wording or use Demo Poster mode.',
      });
      return;
    }

    res.json({
      mode: 'live-ai',
      modelUsed: imageModel,
      imageDataUrl,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// World 2: Creative Studio — review actual rendered poster image with multimodal Gemini
app.post('/api/creative/review', async (req: Request, res: Response) => {
  const parsedBody = reviewBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid review input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error: 'Live vision review is unavailable without a Gemini API key.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);
  const match = parsedBody.data.imageDataUrl.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
  if (!match) {
    res.status(400).json({ code: 'BAD_REQUEST', error: 'Invalid image format.' });
    return;
  }
  const [, mimeType, base64Data] = match;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text:
              `Inspect ONLY what is actually visible in this rendered poster image against the 4 checklist criteria:\n` +
              `1. id="headline": Does the rendered image clearly display the exact text "TECH FEST" (spelled correctly)?\n` +
              `2. id="robot": Is there ONE robot as the clear main subject (not zero robots, not a crowd of multiple robots)?\n` +
              `3. id="palette": Does the image visibly use a purple-and-gold color palette?\n` +
              `4. id="qr_space": Is the lower-right corner visually clear/uncluttered enough to stamp a registration QR code?\n\n` +
              `For reference, the player wrote this prompt: """${parsedBody.data.prompt}""".\n` +
              `If the player requested something clearly (e.g. exact "TECH FEST") but the image generator misspelled or missed it, note that honestly in overallNote while still grading the actual image accurately.`,
          },
        ],
      },
      config: {
        systemInstruction:
          'You are an honest, constructive visual reviewer for a beginner prompt-engineering game. Give each of the 4 criteria a verdict of "Met", "Missed", or "Unclear" with one short, factual observation about the rendered image.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            understoodSummary: { type: Type.STRING },
            overallNote: { type: Type.STRING },
            imageFeedback: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING, enum: ['headline', 'robot', 'palette', 'qr_space'] },
                  verdict: { type: Type.STRING, enum: ['Met', 'Missed', 'Unclear'] },
                  observation: { type: Type.STRING },
                },
                required: ['id', 'verdict', 'observation'],
              },
            },
          },
          required: ['understoodSummary', 'overallNote', 'imageFeedback'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const validated = reviewOutputSchema.parse(JSON.parse(jsonText));
    const labels: Record<string, string> = {
      headline: 'Exact headline "TECH FEST"',
      robot: 'One robot as the main subject',
      palette: 'Purple-and-gold palette',
      qr_space: 'Clear lower-right QR space',
    };
    const orderedIds: Array<'headline' | 'robot' | 'palette' | 'qr_space'> = [
      'headline',
      'robot',
      'palette',
      'qr_space',
    ];

    const normalizedFeedback = orderedIds.map((id) => {
      const found = validated.imageFeedback.find((item) => item.id === id);
      return {
        id,
        label: labels[id],
        verdict: found?.verdict ?? ('Unclear' as const),
        observation: found?.observation ?? 'Could not verify this element clearly in the image.',
      };
    });

    res.json({
      reviewMode: 'live-ai',
      modelUsed: model,
      understoodSummary: validated.understoodSummary,
      overallNote: validated.overallNote,
      imageFeedback: normalizedFeedback,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// World 3: Fighter Arena — translate player prompt into validated FighterBuild
app.post('/api/fighter/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live Gemini API key is not configured. Your guardian prompt is preserved—use Demo Mode to build and battle right away.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Player guardian description:\n"""\n${parsedBody.data.prompt}\n"""`,
      config: {
        systemInstruction:
          'You translate a player description into a structured 2D Arena Guardian build. ' +
          'Published rules: budget is strictly 10 energy. Only 4 abilities exist: strike (2), block (3), dash (3), slow (4). ' +
          'Include ALL supported abilities the player asked for even if the sum exceeds 10 so the app can flag the over-budget build transparently. ' +
          'If the player asks for unsupported powers (such as invincibility, immortality, instant kill, one-shot, teleportation, infinite energy, flying), list them clearly in unsupportedRequests so the arena rules flag them consistently. ' +
          'Pick primaryColor and accentColor as valid 6-digit hex codes matching the player description. ' +
          'Choose behaviors from: guard_crystal, chase_scout, return_on_threat, intercept_mid. ' +
          'Choose conflictPriority from: protect_crystal_first, eliminate_enemy_first, balanced. ' +
          'List any defaulted fields in assumptions.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            title: { type: Type.STRING },
            silhouette: { type: Type.STRING, enum: ['knight', 'golem', 'ranger', 'mage'] },
            equipment: {
              type: Type.STRING,
              enum: ['shield', 'spear', 'staff', 'hammer', 'blade', 'orb'],
            },
            primaryColor: { type: Type.STRING },
            accentColor: { type: Type.STRING },
            abilities: {
              type: Type.ARRAY,
              items: { type: Type.STRING, enum: ['strike', 'block', 'dash', 'slow'] },
            },
            behaviors: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
                enum: ['guard_crystal', 'chase_scout', 'return_on_threat', 'intercept_mid'],
              },
            },
            conflictPriority: {
              type: Type.STRING,
              enum: ['protect_crystal_first', 'eliminate_enemy_first', 'balanced'],
            },
            defenseRadius: { type: Type.INTEGER },
            understoodSummary: { type: Type.STRING },
            assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            unsupportedRequests: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'name',
            'title',
            'silhouette',
            'equipment',
            'primaryColor',
            'accentColor',
            'abilities',
            'behaviors',
            'conflictPriority',
            'defenseRadius',
            'understoodSummary',
            'assumptions',
            'unsupportedRequests',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = fighterBuildSchema.parse(JSON.parse(jsonText));
    const enforced = enforceFighterRules(parsed);
    res.json({ mode: 'live-ai', modelUsed: model, build: enforced });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// Graduation Challenge: translate prompt into WorkflowConfig
app.post('/api/graduation/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live Gemini API key is not configured. Your workflow instructions are preserved—use Demo Mode to run the simulator.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Player workflow instructions:\n"""\n${parsedBody.data.prompt}\n"""`,
      config: {
        systemInstruction:
          'You translate a student prompt into a structured event registration workflow configuration. ' +
          'Only enable deduplication (by_email or by_submission_id), button locking, or sendConfirmationOnNewOnly if the student actually instructed duplicate handling or idempotency; if the student explicitly asks to send on every click or does not address duplicates, set deduplicationStrategy="none" and sendConfirmationOnNewOnly=false and record what was assumed. ' +
          'Default validateEmailRequired to true unless the prompt says to skip validation. Keep all explanations plain and concise.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            workflowName: { type: Type.STRING },
            deduplicationStrategy: {
              type: Type.STRING,
              enum: ['none', 'by_email', 'by_submission_id'],
            },
            lockSubmitButtonWhilePending: { type: Type.BOOLEAN },
            validateEmailRequired: { type: Type.BOOLEAN },
            sendConfirmationOnNewOnly: { type: Type.BOOLEAN },
            duplicateResponseMessage: { type: Type.STRING },
            understoodSummary: { type: Type.STRING },
            assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            specifiedByPlayer: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'workflowName',
            'deduplicationStrategy',
            'lockSubmitButtonWhilePending',
            'validateEmailRequired',
            'sendConfirmationOnNewOnly',
            'duplicateResponseMessage',
            'understoodSummary',
            'assumptions',
            'specifiedByPlayer',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const validated = workflowConfigSchema.parse(JSON.parse(jsonText));
    res.json({ mode: 'live-ai', modelUsed: model, config: validated });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// World 4: Data Detective — interpret player prompt into validated DataAnalysisPlan
// Note: Gemini ONLY produces the analysis plan; ordinary application code calculates all totals & winners.
app.post('/api/data/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live Gemini API key is not configured. Your prompt is preserved—use Demo Mode to run the Data Detective analysis right away.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Player prompt for the Tech Fest stall sales analyst:\n"""\n${parsedBody.data.prompt}\n"""`,
      config: {
        systemInstruction:
          'You translate a student prompt into a validated JSON DataAnalysisPlan for a college tech-fest stall sales table with columns: Stall, Item, Units sold, Unit price (in rupees), Units refunded. ' +
          'CRITICAL RULES: ' +
          '1. NEVER calculate totals, invent numbers, or declare a winning stall. Application code executes the calculation from your plan. ' +
          '2. Faithfully map what the student actually asked—even if it differs from net revenue: ' +
          '   - Asking for most units / highest units sold / total items sold -> metric="units_sold", needsClarification=false. ' +
          '   - Asking for gross revenue / revenue before refunds / sales ignoring refunds -> metric="gross_revenue", needsClarification=false. ' +
          '   - Asking for net revenue / revenue after full refunds / money kept after returns / subtracting or deducting refunds -> metric="net_revenue", needsClarification=false. ' +
          '   - Asking for net units kept after refunds -> metric="net_units", needsClarification=false. ' +
          '   - Asking for total refund value or money lost to refunds -> metric="refund_amount", needsClarification=false. ' +
          '   - Vague or underspecified questions like "Which stall did best?", "Who won?", or unqualified "Which stall earned the most?" without saying whether to deduct refunds -> metric="ambiguous", needsClarification=true, and provide a concise plain-English clarificationQuestion asking whether to measure net revenue after refunds, gross revenue before refunds, or total units sold. ' +
          '3. grouping="stall" unless the prompt explicitly asks for per-item / individual item breakdown ("item"). ' +
          '4. sortDirection="asc" if asking for lowest/least/ascending, otherwise "desc". ' +
          '5. evidenceMode="totals_and_ranking" if totals/numbers/breakdown are requested, "full_ranking" if ranking/all stalls requested, or "winner_only" if only the winner is requested. ' +
          '6. Honestly separate choices stated in the prompt into "fromPrompt" (with field, choice, sourceDetail) and defaulted choices into "assumed" (with field, choice, reason). Never claim an omitted choice came from the prompt.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            metric: {
              type: Type.STRING,
              enum: [
                'net_revenue',
                'gross_revenue',
                'units_sold',
                'net_units',
                'refund_amount',
                'ambiguous',
              ],
            },
            grouping: { type: Type.STRING, enum: ['stall', 'item'] },
            sortDirection: { type: Type.STRING, enum: ['desc', 'asc'] },
            evidenceMode: {
              type: Type.STRING,
              enum: ['winner_only', 'full_ranking', 'totals_and_ranking'],
            },
            needsClarification: { type: Type.BOOLEAN },
            clarificationQuestion: { type: Type.STRING, nullable: true },
            plainEnglishPlan: { type: Type.STRING },
            fromPrompt: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  field: { type: Type.STRING },
                  choice: { type: Type.STRING },
                  sourceDetail: { type: Type.STRING },
                },
                required: ['field', 'choice'],
              },
            },
            assumed: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  field: { type: Type.STRING },
                  choice: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['field', 'choice'],
              },
            },
          },
          required: [
            'metric',
            'grouping',
            'sortDirection',
            'evidenceMode',
            'needsClarification',
            'plainEnglishPlan',
            'fromPrompt',
            'assumed',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = dataPlanSchema.parse(JSON.parse(jsonText));
    const needsClarification = parsed.metric === 'ambiguous' || parsed.needsClarification;
    const plan = {
      ...parsed,
      metric: needsClarification ? ('ambiguous' as const) : parsed.metric,
      needsClarification,
      clarificationQuestion: needsClarification
        ? parsed.clarificationQuestion ??
          'Please clarify which metric to measure: net revenue after refunds, gross revenue before refunds, or total units sold.'
        : null,
      explicitUiOverride: null,
    };

    res.json({ mode: 'live-ai', modelUsed: model, plan });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// World 5: Research Desk — interpret player prompt into validated ResearchPlan
// Note: Gemini ONLY interprets the prompt into a plan; deterministic code selects facts & validates verbatim citations.
app.post('/api/research/generate', async (req: Request, res: Response) => {
  const parsedBody = promptBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid prompt input.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error:
        'Live Gemini API key is not configured. Your prompt is preserved—use Demo Mode to run Research Desk right away.',
    });
    return;
  }

  const model = resolveTextModel(parsedBody.data.model);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Player prompt for the Tech Fest robotics workshop research assistant:\n"""\n${parsedBody.data.prompt}\n"""`,
      config: {
        systemInstruction:
          'You translate a student prompt into a validated JSON ResearchPlan for a college tech-fest robotics workshop announcement based on dated source documents (D1 Original event notice, D2 Organizer venue update, D3 Registration FAQ, and later D4 Organizer follow-up). ' +
          'CRITICAL RULES: ' +
          '1. NEVER write the announcement, invent facts, or quote documents yourself. Application code verifies every fact and exact citation deterministically from your plan. ' +
          '2. Map ONLY the topics the student actually asked for into topicsRequested (from: "venue", "date", "start_time", "arrival_time", "certificates"). ' +
          '   - Keep "start_time" and "arrival_time" strictly separate. Asking "when it starts" or "date and start time" maps to ["date", "start_time"] (NOT arrival_time unless they asked when to arrive). ' +
          '   - Asking about certificates maps to "certificates". ' +
          '3. Faithfully honor source restrictions: ' +
          '   - If the prompt says "using only the original notice" / "only D1" / "D1 only", set sourceScope="only_original_d1", allowedDocIds=["D1"], preferUpdatedVenue=false. ' +
          '   - If the prompt restricts to specific other docs with "only", set sourceScope="explicit_docs" and list only those doc IDs in allowedDocIds. ' +
          '   - Otherwise set sourceScope="all_available", allowedDocIds=["D1","D2","D3","D4"], preferUpdatedVenue=true. ' +
          '4. HONEST CITATION CREDIT: Set requestedQuotesInPrompt=true ONLY if the student explicitly asked for quotes, citations, exact passages, or supporting evidence in their prompt. If they did NOT ask for quotes/citations, set requestedQuotesInPrompt=false and list citations in appSupplied instead of fromPrompt. ' +
          '5. Set requestedMissingCheckInPrompt=true ONLY if the prompt asks to check whether documents confirm something, flag missing/unknown details, or avoid guessing. ' +
          '6. If the prompt is too vague to identify any topic (topicsRequested is empty), set needsClarification=true and provide a brief clarificationQuestion. ' +
          '7. Clearly separate typed instructions in fromPrompt vs app defaults in appSupplied.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topicsRequested: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
                enum: ['venue', 'date', 'start_time', 'arrival_time', 'certificates'],
              },
            },
            sourceScope: {
              type: Type.STRING,
              enum: ['all_available', 'only_original_d1', 'explicit_docs'],
            },
            allowedDocIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING, enum: ['D1', 'D2', 'D3', 'D4'] },
            },
            preferUpdatedVenue: { type: Type.BOOLEAN },
            requestedQuotesInPrompt: { type: Type.BOOLEAN },
            requestedMissingCheckInPrompt: { type: Type.BOOLEAN },
            needsClarification: { type: Type.BOOLEAN },
            clarificationQuestion: { type: Type.STRING, nullable: true },
            plainEnglishPlan: { type: Type.STRING },
            fromPrompt: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  field: { type: Type.STRING },
                  choice: { type: Type.STRING },
                  matchedPhrase: { type: Type.STRING },
                },
                required: ['field', 'choice'],
              },
            },
            appSupplied: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  field: { type: Type.STRING },
                  choice: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['field', 'choice'],
              },
            },
          },
          required: [
            'topicsRequested',
            'sourceScope',
            'allowedDocIds',
            'preferUpdatedVenue',
            'requestedQuotesInPrompt',
            'requestedMissingCheckInPrompt',
            'needsClarification',
            'plainEnglishPlan',
            'fromPrompt',
            'appSupplied',
          ],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = researchPlanSchema.parse(JSON.parse(jsonText));

    // Enforce deterministic invariants on sourceScope and allowedDocIds
    const normalizedAllowedDocs: Array<'D1' | 'D2' | 'D3' | 'D4'> =
      parsed.sourceScope === 'only_original_d1'
        ? ['D1']
        : parsed.sourceScope === 'all_available'
          ? ['D1', 'D2', 'D3', 'D4']
          : parsed.allowedDocIds.length > 0
            ? parsed.allowedDocIds
            : ['D1', 'D2', 'D3', 'D4'];

    const normalizedPreferUpdated =
      parsed.sourceScope === 'only_original_d1'
        ? false
        : parsed.sourceScope === 'explicit_docs'
          ? normalizedAllowedDocs.includes('D2') && parsed.preferUpdatedVenue
          : parsed.preferUpdatedVenue;

    const needsClarification = parsed.needsClarification || parsed.topicsRequested.length === 0;

    const plan = {
      ...parsed,
      allowedDocIds: normalizedAllowedDocs,
      preferUpdatedVenue: normalizedPreferUpdated,
      needsClarification,
      clarificationQuestion: needsClarification
        ? parsed.clarificationQuestion ??
          'Please clarify which details to include in the student announcement (venue, date, start time, arrival guidance, or certificate policy).'
        : null,
      explicitUiOverride: null,
    };

    res.json({ mode: 'live-ai', modelUsed: model, plan });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// ---------------- GOOGLE SEARCH GROUNDING (WORLD 5 WEB VERIFY) ----------------

const webVerifyBodySchema = z.object({
  query: z.string().trim().min(3, 'Enter a question to verify on the web.').max(400, 'Query is too long.'),
});

app.post('/api/research/web-verify', async (req: Request, res: Response) => {
  const parsedBody = webVerifyBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      code: 'BAD_REQUEST',
      error: parsedBody.error.issues[0]?.message ?? 'Invalid search query.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      code: 'NO_KEY',
      error: 'Live Google Search grounding requires a configured Gemini API key.',
    });
    return;
  }

  const query = parsedBody.data.query;
  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let modelUsed: string = candidateModels[0];
  let mode: 'live-search' | 'model-knowledge' = 'live-search';
  let notice: string | null = null;
  let lastErr: unknown = null;

  for (const candidate of candidateModels) {
    try {
      response = await ai.models.generateContent({
        model: candidate,
        contents: `Answer and fact-check the following question using live Google Search results. Be concise (3 to 5 crisp sentences), note dates or uncertainty where relevant, and never invent citations:\n\n${query}`,
        config: {
          systemInstruction:
            'You are a careful research verifier for students. Ground every factual claim in the retrieved Google Search results, keep answers clear and verifiable, and explicitly flag if live sources disagree or leave details unconfirmed.',
          tools: [{ googleSearch: {} }],
        },
      });
      modelUsed = candidate;
      mode = 'live-search';
      break;
    } catch (err) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      if (mapped.code !== 'QUOTA' && mapped.code !== 'NOT_FOUND') {
        break;
      }
    }
  }

  // Honest fallback when live Google Search Grounding hits free-tier quota
  if (!response) {
    const mapped = mapGeminiError(lastErr);
    if (mapped.code === 'QUOTA' || mapped.code === 'FORBIDDEN' || mapped.code === 'NOT_FOUND') {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Answer this question concisely in 3 to 4 factual sentences. If the answer depends on very recent events you cannot verify without live web search, explicitly say so and never invent URLs or citations:\n\n${query}`,
          config: {
            systemInstruction:
              'You are a careful research verifier for students. State well-established facts clearly, flag any time-sensitive uncertainty honestly, and never fabricate web URLs.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        modelUsed = 'gemini-3.1-flash-lite';
        mode = 'model-knowledge';
        notice =
          'Live Google Search grounding reached the free-tier quota on this API key, so this reply uses Gemini model knowledge without live web citations.';
      } catch (fallbackErr) {
        const fbMapped = mapGeminiError(fallbackErr);
        res.status(fbMapped.status).json({ code: fbMapped.code, error: fbMapped.message });
        return;
      }
    } else {
      res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
      return;
    }
  }

  try {
    const answer = (response.text ?? '').trim();
    const metadata = response.candidates?.[0]?.groundingMetadata;
    const rawChunks = mode === 'live-search' ? (metadata?.groundingChunks ?? []) : [];
    const seenUris = new Set<string>();
    const sources: Array<{ title: string; uri: string }> = [];

    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri?.trim();
      if (!uri || seenUris.has(uri)) continue;
      if (!/^https?:\/\//i.test(uri)) continue;
      seenUris.add(uri);
      sources.push({
        title: (chunk.web?.title?.trim() || new URL(uri).hostname).slice(0, 140),
        uri,
      });
    }

    const searchQueries =
      mode === 'live-search' && Array.isArray(metadata?.webSearchQueries)
        ? metadata.webSearchQueries
            .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
            .slice(0, 6)
        : [];

    // Optional: if signed in, persist verified check to Cloud SQL (non-blocking)
    let savedToAccount = false;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice(7);
        const decoded = await adminAuth.verifyIdToken(token);
        const user = await getOrCreateUser(
          decoded.uid,
          decoded.email || `${decoded.uid}@user.local`,
          decoded.name || undefined
        );
        await saveSearchFactCheck(user.id, query, answer, JSON.stringify(sources));
        savedToAccount = true;
      } catch (saveErr) {
        console.warn('Optional web-verify Cloud SQL save skipped:', saveErr);
      }
    }

    res.json({
      mode,
      modelUsed,
      query,
      answer: answer || 'No answer text was returned for this query.',
      sources,
      searchQueries,
      notice,
      savedToAccount,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// ---------------- CLOUD SQL PERSISTENCE ROUTES (AUTH-PROTECTED) ----------------

const cloudProgressPutSchema = z.object({
  stateJson: z.string().min(2).max(250_000),
  completedCount: z.coerce.number().int().min(0).max(50),
});

const arena3dScorePostSchema = z.object({
  score: z.coerce.number().int().min(0).max(1_000_000),
  waveReached: z.coerce.number().int().min(1).max(99),
  crystalHpPct: z.coerce.number().int().min(0).max(100),
  playerName: z.string().trim().min(1).max(60).optional(),
});

app.get('/api/cloud/progress', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await getOrCreateUser(uid, req.user!.email || `${uid}@user.local`, req.user!.name);
    const progress = await getProgressForUid(uid);
    res.json({ progress });
  } catch {
    res.status(500).json({ error: 'Could not load saved progress right now.' });
  }
});

app.put('/api/cloud/progress', requireAuth, async (req: AuthRequest, res: Response) => {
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

app.get('/api/cloud/arena3d/leaderboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await getOrCreateUser(uid, req.user!.email || `${uid}@user.local`, req.user!.name);
    const data = await getArena3dLeaderboard(uid);
    res.json(data);
  } catch {
    res.status(500).json({ error: 'Could not load leaderboard right now.' });
  }
});

app.post('/api/cloud/arena3d/scores', requireAuth, async (req: AuthRequest, res: Response) => {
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

app.get('/api/cloud/search-checks', requireAuth, async (req: AuthRequest, res: Response) => {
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

// ---------------- STATIC / VITE SERVING ----------------

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Prompt Arena server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Prompt Arena server:', err);
  process.exit(1);
});
