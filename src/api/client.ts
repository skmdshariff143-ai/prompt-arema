import {
  CriterionFeedback,
  DataAnalysisPlan,
  FighterBuild,
  QuizConfig,
  ResearchPlan,
  ServerConfigResponse,
  WorkflowConfig,
} from '../types/game';
import type {
  AttemptResult,
  ForgeRunResponse,
  PublicLevelDefinition,
} from '../types/levels';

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
      defaultTextModel: 'gemini-3.1-flash-lite',
      defaultJudgeModel: 'gemini-3.1-flash-lite',
      defaultImageModel: 'gemini-3.1-flash-lite-image',
      defaultEmbeddingModel: 'gemini-embedding-2',
      allowedTextModels: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
      allowedImageModels: ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1'],
      verifiedModels: [],
      hasApiKey: false,
    };
  }
  return (await res.json()) as ServerConfigResponse;
}

export async function fetchForgeLevels(): Promise<PublicLevelDefinition[]> {
  const res = await fetch('/api/forge/levels');
  if (!res.ok) {
    throw new ApiRequestError('Could not load Forge levels.', 'LOAD_ERROR', res.status);
  }
  const data = (await res.json()) as { levels: PublicLevelDefinition[] };
  return data.levels;
}

export async function fetchForgeLevel(levelId: string): Promise<PublicLevelDefinition> {
  const res = await fetch(`/api/forge/levels/${encodeURIComponent(levelId)}`);
  if (!res.ok) {
    throw new ApiRequestError('Could not load Forge level.', 'NOT_FOUND', res.status);
  }
  const data = (await res.json()) as { level: PublicLevelDefinition };
  return data.level;
}

export async function requestForgeTokens(params: {
  text: string;
  model?: string;
  mode?: 'live' | 'demo';
}): Promise<{ tokenCount: number; exact: boolean }> {
  return postJson<{ tokenCount: number; exact: boolean }>('/api/forge/tokens', {
    text: params.text,
    model: params.model,
    mode: params.mode,
  });
}

export async function requestForgeRun(params: {
  levelId: string;
  prompt: string;
  mode: 'live' | 'demo';
  model?: string;
}): Promise<ForgeRunResponse> {
  return postJson<ForgeRunResponse>('/api/forge/run', {
    levelId: params.levelId,
    prompt: params.prompt,
    mode: params.mode,
    model: params.model,
  });
}

export async function requestForgeJudge(params: {
  levelId: string;
  prompt: string;
  rawOutput: string;
  tokenCount?: number;
  hintsUsed: number;
  mode: 'live' | 'demo';
  model?: string;
}): Promise<AttemptResult> {
  return postJson<AttemptResult>('/api/forge/judge', {
    levelId: params.levelId,
    prompt: params.prompt,
    rawOutput: params.rawOutput,
    tokenCount: params.tokenCount,
    hintsUsed: params.hintsUsed,
    mode: params.mode,
    model: params.model,
  });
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

export async function requestDataPlan(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; plan: DataAnalysisPlan }>(
    '/api/data/generate',
    { prompt, model }
  );
}

export async function requestResearchPlan(prompt: string, model: string) {
  return postJson<{ mode: 'live-ai'; modelUsed: string; plan: ResearchPlan }>(
    '/api/research/generate',
    { prompt, model }
  );
}

export interface WebSearchSource {
  title: string;
  uri: string;
}

export interface WebSearchVerifyResponse {
  mode: 'live-search' | 'model-knowledge';
  modelUsed: string;
  query: string;
  answer: string;
  sources: WebSearchSource[];
  searchQueries: string[];
  notice?: string | null;
  savedToAccount: boolean;
}

export async function requestWebSearchVerify(
  query: string,
  idToken?: string | null
): Promise<WebSearchVerifyResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  let response: Response;
  try {
    response = await fetch('/api/research/web-verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
    });
  } catch {
    throw new ApiRequestError(
      'Could not reach the server to run live web verification.',
      'NETWORK_ERROR',
      0
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiRequestError(
      typeof data.error === 'string' ? data.error : 'Live web verification failed.',
      typeof data.code === 'string' ? data.code : 'MODEL_ERROR',
      response.status
    );
  }
  return data as WebSearchVerifyResponse;
}

export interface CloudProgressPayload {
  stateJson: string;
  completedCount: number;
  updatedAt: string;
}

export interface Arena3dLeaderboardEntry {
  id: number;
  playerName: string;
  score: number;
  waveReached: number;
  crystalHpPct: number;
  createdAt: string;
}

export interface Arena3dLeaderboardResponse {
  topScores: Arena3dLeaderboardEntry[];
  personalBest: {
    score: number;
    waveReached: number;
    crystalHpPct: number;
  } | null;
}

export interface SavedSearchCheckItem {
  id: number;
  query: string;
  answerSummary: string;
  sources: WebSearchSource[];
  createdAt: string;
}

async function authedJson<T>(
  url: string,
  idToken: string,
  options: { method?: 'GET' | 'POST' | 'PUT'; body?: Record<string, unknown> } = {}
): Promise<T> {
  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiRequestError(
      typeof data.error === 'string' ? data.error : 'Account sync request failed.',
      'SYNC_ERROR',
      res.status
    );
  }
  return data as T;
}

export async function fetchCloudProgress(idToken: string) {
  return authedJson<{ progress: CloudProgressPayload | null }>('/api/cloud/progress', idToken);
}

export async function saveCloudProgress(
  idToken: string,
  stateJson: string,
  completedCount: number
) {
  return authedJson<{ updatedAt: string; completedCount: number }>(
    '/api/cloud/progress',
    idToken,
    {
      method: 'PUT',
      body: { stateJson, completedCount },
    }
  );
}

export async function fetchArena3dLeaderboard(idToken: string) {
  return authedJson<Arena3dLeaderboardResponse>('/api/cloud/arena3d/leaderboard', idToken);
}

export async function submitArena3dScore(
  idToken: string,
  payload: { score: number; waveReached: number; crystalHpPct: number; playerName?: string }
) {
  return authedJson<Arena3dLeaderboardResponse & { saved: Arena3dLeaderboardEntry }>(
    '/api/cloud/arena3d/scores',
    idToken,
    {
      method: 'POST',
      body: payload,
    }
  );
}

export async function fetchSavedSearchChecks(idToken: string) {
  return authedJson<{ history: SavedSearchCheckItem[] }>('/api/cloud/search-checks', idToken);
}


