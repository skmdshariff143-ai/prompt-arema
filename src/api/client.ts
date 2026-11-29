import {
  CriterionFeedback,
  FighterBuild,
  QuizConfig,
  ServerConfigResponse,
  WorkflowConfig,
} from '../types/game';

export class ApiRequestError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
  }
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(
      'Could not reach the Prompt Arena server. Your prompt is safe—retry or switch to Demo Mode.',
      'NETWORK_ERROR',
      0
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiRequestError(
      typeof data.error === 'string'
        ? data.error
        : 'Live AI request failed. Your prompt is preserved—retry or use Demo Mode.',
      typeof data.code === 'string' ? data.code : 'MODEL_ERROR',
      response.status
    );
  }
  return data as T;
}

export async function fetchServerConfig(): Promise<ServerConfigResponse> {
  const res = await fetch('/api/config');
  if (!res.ok) {
    return {
      defaultTextModel: 'gemini-4-hydrogen',
      defaultImageModel: 'gemini-3.1-flash-lite-image',
      allowedTextModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      allowedImageModels: ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1'],
      hasApiKey: false,
    };
  }
  return (await res.json()) as ServerConfigResponse;
}

export async function requestBuilderQuiz(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; config: QuizConfig }>(
    '/api/builder/generate',
    { prompt, model }
  );
}

export async function requestCreativePoster(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; imageDataUrl: string }>(
    '/api/creative/generate',
    { prompt, model }
  );
}

export async function requestCreativeReview(
  prompt: string,
  imageDataUrl: string,
  model: string
) {
  return postJson<{
    reviewMode: 'live-ai';
    modelUsed: string;
    understoodSummary: string;
    overallNote: string;
    imageFeedback: CriterionFeedback[];
  }>('/api/creative/review', { prompt, imageDataUrl, model });
}

export async function requestFighterBuild(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; build: FighterBuild }>(
    '/api/fighter/generate',
    { prompt, model }
  );
}

export async function requestWorkflowConfig(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; config: WorkflowConfig }>(
    '/api/graduation/generate',
    { prompt, model }
  );
}
