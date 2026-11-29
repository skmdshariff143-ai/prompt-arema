import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const ALLOWED_TEXT_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
] as const;

export const ALLOWED_IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
] as const;

export const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2';

export type AllowedTextModel = (typeof ALLOWED_TEXT_MODELS)[number];
export type AllowedImageModel = (typeof ALLOWED_IMAGE_MODELS)[number];

let activeDefaultTextModel: AllowedTextModel = ALLOWED_TEXT_MODELS.includes(
  process.env.GEMINI_TEXT_MODEL as AllowedTextModel
)
  ? (process.env.GEMINI_TEXT_MODEL as AllowedTextModel)
  : 'gemini-3.1-flash-lite';

let activeDefaultJudgeModel: AllowedTextModel = ALLOWED_TEXT_MODELS.includes(
  process.env.GEMINI_JUDGE_MODEL as AllowedTextModel
)
  ? (process.env.GEMINI_JUDGE_MODEL as AllowedTextModel)
  : activeDefaultTextModel;

let activeDefaultImageModel: AllowedImageModel = ALLOWED_IMAGE_MODELS.includes(
  process.env.GEMINI_IMAGE_MODEL as AllowedImageModel
)
  ? (process.env.GEMINI_IMAGE_MODEL as AllowedImageModel)
  : 'gemini-3.1-flash-lite-image';

let verifiedModelNames: string[] = [];
let startupVerificationCompleted = false;

export function hasConfiguredApiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI | null {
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

export function resolveTextModel(requested?: string): AllowedTextModel {
  if (requested && ALLOWED_TEXT_MODELS.includes(requested as AllowedTextModel)) {
    return requested as AllowedTextModel;
  }
  return activeDefaultTextModel;
}

export function resolveJudgeModel(requested?: string): AllowedTextModel {
  if (requested && ALLOWED_TEXT_MODELS.includes(requested as AllowedTextModel)) {
    return requested as AllowedTextModel;
  }
  return activeDefaultJudgeModel;
}

export function resolveImageModel(requested?: string): AllowedImageModel {
  if (requested && ALLOWED_IMAGE_MODELS.includes(requested as AllowedImageModel)) {
    return requested as AllowedImageModel;
  }
  return activeDefaultImageModel;
}

/**
 * Gemini 4 family models disallow legacy sampling params like temperature/topP/topK.
 * Only pass temperature on models that explicitly support it (e.g. gemini-3.1-flash-lite).
 */
export function supportsTemperature(model: string): boolean {
  return !(
    model === 'gemini-4-hydrogen' ||
    model === 'gemini-4-neon' ||
    model === 'gemini-4-argon' ||
    model === 'gemini-4-carbon'
  );
}

/**
 * Probes ai.models.list() once at server startup to verify which configured models
 * are available on the current API key. Fails gracefully if offline or key is absent.
 */
export async function verifyModelsAtStartup(): Promise<void> {
  if (startupVerificationCompleted) return;
  startupVerificationCompleted = true;

  const ai = getGeminiClient();
  if (!ai) {
    console.info('[model-config] GEMINI_API_KEY not configured; running with Demo Mode default.');
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const discovered = new Set<string>();

    try {
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      for await (const model of pager) {
        if (controller.signal.aborted) break;
        const rawName = typeof model.name === 'string' ? model.name : '';
        const normalized = rawName.replace(/^models\//, '').trim();
        if (normalized) {
          discovered.add(normalized);
        }
        if (discovered.size >= 120) break;
      }
    } finally {
      clearTimeout(timeout);
    }

    const trackedCandidates: string[] = [
      ...ALLOWED_TEXT_MODELS,
      ...ALLOWED_IMAGE_MODELS,
      DEFAULT_EMBEDDING_MODEL,
    ];
    verifiedModelNames = trackedCandidates.filter((m) => discovered.has(m));

    if (verifiedModelNames.length > 0) {
      if (!discovered.has(activeDefaultTextModel)) {
        const fallbackText = ALLOWED_TEXT_MODELS.find((m) => discovered.has(m));
        if (fallbackText) {
          activeDefaultTextModel = fallbackText;
          activeDefaultJudgeModel = fallbackText;
        }
      }
      if (!discovered.has(activeDefaultImageModel)) {
        const fallbackImage = ALLOWED_IMAGE_MODELS.find((m) => discovered.has(m));
        if (fallbackImage) {
          activeDefaultImageModel = fallbackImage;
        }
      }
    }

    console.info(
      `[model-config] Verified ${verifiedModelNames.length}/${trackedCandidates.length} configured models via models.list (defaultText=${activeDefaultTextModel}, defaultJudge=${activeDefaultJudgeModel})`
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 120) : 'unknown';
    console.warn(
      `[model-config] Startup models.list verification skipped (${reason}); keeping defaultText=${activeDefaultTextModel}`
    );
  }
}

export function getPublicModelConfig() {
  return {
    defaultTextModel: activeDefaultTextModel,
    defaultJudgeModel: activeDefaultJudgeModel,
    defaultImageModel: activeDefaultImageModel,
    defaultEmbeddingModel: DEFAULT_EMBEDDING_MODEL,
    allowedTextModels: [...ALLOWED_TEXT_MODELS],
    allowedImageModels: [...ALLOWED_IMAGE_MODELS],
    verifiedModels: [...verifiedModelNames],
    hasApiKey: hasConfiguredApiKey(),
  };
}

export type GeminiErrorCode =
  | 'NO_KEY'
  | 'QUOTA'
  | 'RATE_LIMITED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'INVALID_OUTPUT'
  | 'MODEL_ERROR';

export function mapGeminiError(err: unknown): {
  status: number;
  code: GeminiErrorCode;
  message: string;
} {
  if (err instanceof SyntaxError || err instanceof z.ZodError) {
    return {
      status: 502,
      code: 'INVALID_OUTPUT',
      message:
        'The live AI model returned an unexpected format. Your prompt is safe—try again or switch to Demo Mode.',
    };
  }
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
  if (
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated') ||
    lower.includes('401')
  ) {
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
  if (lower.includes('timeout') || lower.includes('deadline_exceeded') || lower.includes('abort')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message:
        'The live AI request timed out. Your prompt is safe—retry or switch to Demo Mode.',
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      code: 'NETWORK',
      message:
        'Could not reach the live AI provider right now. Your prompt is safe—retry or switch to Demo Mode.',
    };
  }
  return {
    status: 502,
    code: 'MODEL_ERROR',
    message:
      'The live AI request could not be completed right now. Your prompt has been preserved—try again or use Demo Mode.',
  };
}

/**
 * Privacy-safe server diagnostic log. Logs ONLY route, model, HTTP status, and error category.
 * NEVER logs credentials, API keys, auth tokens, or raw player prompts.
 */
export function logGeminiFailure(
  route: string,
  model: string,
  mapped: { status: number; code: GeminiErrorCode }
): void {
  console.warn(
    `[live-ai] route=${route} model=${model} status=${mapped.status} category=${mapped.code}`
  );
}
