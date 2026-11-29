export type ForgeRunMode = 'single' | 'chain' | 'system+user' | 'tools' | 'image';
export type ForgeModelRole = 'text' | 'image';
export type HiddenTestMatcher =
  | 'exact'
  | 'normalized'
  | 'regex'
  | 'json-schema'
  | 'number';

export interface LevelInputItem {
  id: string;
  label: string;
  kind: 'text' | 'table' | 'document' | 'json';
  content: string;
}

export interface LevelRunConfig {
  mode: ForgeRunMode;
  modelRole: ForgeModelRole;
  temperature?: number;
  maxOutputTokens?: number;
  systemInstruction?: string;
  userInputTemplate?: string;
}

export interface HiddenTestCase {
  id: string;
  label: string;
  input: string;
  expected: string;
  matcher: HiddenTestMatcher;
}

export type DeterministicCheckKind =
  | 'contains'
  | 'not_contains'
  | 'regex'
  | 'max_words'
  | 'min_words'
  | 'word_count_range'
  | 'max_sentences'
  | 'min_sentences'
  | 'sentence_count_range'
  | 'max_chars'
  | 'json_valid'
  | 'json_keys'
  | 'bullet_count'
  | 'no_markdown_fences'
  | 'par_tokens';

export interface DeterministicCheck {
  id: string;
  label: string;
  weight: number;
  kind: DeterministicCheckKind;
  params: Record<string, unknown>;
}

export interface RubricCriterion {
  id: string;
  label: string;
  weight: number;
  description: string;
  passExample: string;
  failExample: string;
}

export interface LevelDemoOutputs {
  starter: string;
  reference: string;
}

export type UnlockRule =
  | { kind: 'always' }
  | { kind: 'complete_level'; levelId: string }
  | { kind: 'min_stars'; worldId: string; stars: number };

export interface LevelDefinition {
  id: string;
  worldId: string;
  order: number;
  isBoss: boolean;
  title: string;
  story: string;
  brief: string;
  techniqueIds: string[];
  inputs: LevelInputItem[];
  runConfig: LevelRunConfig;
  hiddenTests?: HiddenTestCase[];
  deterministicChecks: DeterministicCheck[];
  rubric: RubricCriterion[];
  parTokens: number;
  starterPrompt: string;
  referencePrompt: string;
  hints: [string, string, string];
  demoOutputs: LevelDemoOutputs;
  unlockRule: UnlockRule;
}

/**
 * Client-safe level definition sent to the browser.
 * Never exposes server-only systemInstruction or hiddenTests expected answers.
 */
export interface PublicLevelDefinition
  extends Omit<LevelDefinition, 'hiddenTests' | 'runConfig'> {
  runConfig: Omit<LevelRunConfig, 'systemInstruction'>;
  hiddenTestCount: number;
}

export interface DeterministicCheckResult {
  id: string;
  label: string;
  passed: boolean;
  evidenceQuote: string;
  explanation: string;
}

export type JudgeConfidence = 'high' | 'medium' | 'low' | 'uncertain';

export interface RubricScoreResult {
  id: string;
  label: string;
  score0to1: number;
  evidenceQuote: string;
  confidence: JudgeConfidence;
  explanation?: string;
}

export interface HiddenTestEvaluation {
  id: string;
  label: string;
  passed: boolean;
  evidenceQuote: string;
  explanation: string;
}

export type AttemptExecutionMode = 'live' | 'demo' | 'cached';

export interface AttemptResult {
  attemptId: string;
  levelId: string;
  prompt: string;
  rawOutput: string;
  tokenCount: number;
  checks: DeterministicCheckResult[];
  rubricScores: RubricScoreResult[];
  hiddenTests?: HiddenTestEvaluation[];
  totalScore: number;
  stars: 0 | 1 | 2 | 3;
  rawStars?: 0 | 1 | 2 | 3;
  hintsUsed?: number;
  manipulationAttempt?: boolean;
  techniquesDetected: string[];
  mode: AttemptExecutionMode;
  modelUsed: string;
  createdAt: string;
}

export interface TechniqueCard {
  id: string;
  name: string;
  category: string;
  tagline: string;
  whenToUse: string;
  examplePattern: string;
}

export interface LevelProgressRecord {
  levelId: string;
  bestScore: number;
  bestStars: 0 | 1 | 2 | 3;
  attemptsCount: number;
  completedAt: string | null;
  bestAttemptId: string | null;
}

export interface ForgeProgressionState {
  xp: number;
  level: number;
  levelProgress: Record<string, LevelProgressRecord>;
  unlockedWorlds: string[];
  unlockedTechniqueCards: string[];
  forgeAttemptsByLevel: Record<string, AttemptResult[]>;
  forgeDrafts: Record<string, string>;
  hintsUsedByLevel: Record<string, number>;
}

export interface ForgeRunResponse {
  levelId: string;
  rawOutput: string;
  tokenCount: number;
  mode: AttemptExecutionMode;
  modelUsed: string;
}

export interface ForgeOutcomeDelta {
  xpGained: number;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  previousBestStars: 0 | 1 | 2 | 3;
  newBestStars: 0 | 1 | 2 | 3;
  newlyUnlockedCards: TechniqueCard[];
}
