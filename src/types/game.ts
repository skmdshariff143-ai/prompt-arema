import type { ForgeProgressionState } from './levels';

export type WorldId = 'builder' | 'creative' | 'fighter' | 'data' | 'research' | 'graduation';

export type GenerationMode = 'live-ai' | 'demo';

export type SkillId =
  | 'setting_goal'
  | 'describing_constraints'
  | 'conditional_behavior'
  | 'testing_output'
  | 'revising_instruction';

export interface SkillEvidence {
  skillId: SkillId;
  missionId: WorldId;
  summary: string;
  timestamp: string;
}

export interface ProgressiveHints {
  observation: string;
  guidingQuestion: string;
  sampleInstruction: string;
}

export interface MissionDefinition {
  id: WorldId;
  order: number;
  worldName: string;
  title: string;
  skillTaught: string;
  recommendedFirst?: boolean;
  requiresMission?: WorldId;
  imageUrl: string;
  imageAlt: string;
  brief: string;
  limits: string[];
  successCriteria: string[];
  allowedActions: string[];
  starterPrompt: string;
  starterLabel: string;
  hints: ProgressiveHints;
  demoSupportedInstructions: string[];
}

// ---------------- WORLD 1: BUILDER LAB ----------------

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export type QuizLayoutMode = 'one-at-a-time' | 'all-at-once';
export type QuizLockBehavior =
  | 'lock-after-first'
  | 'allow-repeat-scoring'
  | 'allow-change-without-double-score';

export interface QuizConfig {
  title: string;
  subtitle: string;
  layoutMode: QuizLayoutMode;
  pointsPerCorrect: number;
  pointsPerWrong: number;
  lockBehavior: QuizLockBehavior;
  hasRestartButton: boolean;
  restartClearsScore: boolean;
  restartReturnsToFirst: boolean;
  showAnswerFeedback: boolean;
  showProgressCounter: boolean;
  accentColor: 'cobalt' | 'teal' | 'amber' | 'indigo';
  understoodSummary: string;
  assumptions: string[];
  specifiedByPlayer: string[];
}

export type AttributionSource = 'prompt' | 'default' | 'uncertain';

export interface QuizRuleSubAttribution {
  rule: string;
  source: AttributionSource;
  label: string;
  matchedPhrase?: string;
  detail: string;
}

export interface QuizRuleAttribution {
  source: AttributionSource;
  label: string;
  explanation: string;
  matchedPhrase?: string;
  subRules?: QuizRuleSubAttribution[];
}

export interface QuizTestResult {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  replaySteps: QuizReplayStep[];
  attribution?: QuizRuleAttribution;
}

export type QuizReplayStep =
  | { type: 'select'; questionIndex: number; optionIndex: number; label: string }
  | { type: 'next'; label: string }
  | { type: 'restart'; label: string };

export interface BuilderAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  modelUsed: string;
  config: QuizConfig;
  testResults: QuizTestResult[] | null;
  allPassed: boolean;
}

// ---------------- WORLD 2: CREATIVE STUDIO ----------------

export type CheckVerdict = 'Met' | 'Missed' | 'Unclear';

export interface CriterionFeedback {
  id: 'headline' | 'robot' | 'palette' | 'qr_space';
  label: string;
  verdict: CheckVerdict;
  observation: string;
}

export interface DemoPosterSpec {
  headlineText: string;
  includeHeadline: boolean;
  robotCount: number;
  robotStyle: 'friendly' | 'futuristic' | 'retro';
  primaryPalette: 'purple-gold' | 'blue-silver' | 'green-orange' | 'dark-monochrome';
  clearLowerRightQr: boolean;
  subtitleText: string;
  layoutSeed: number;
}

export interface PosterAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  reviewMode: GenerationMode;
  imageModelUsed: string;
  reviewModelUsed: string;
  understoodSummary: string;
  promptFeedback: CriterionFeedback[];
  imageFeedback: CriterionFeedback[];
  overallNote: string;
  allImageCriteriaMet: boolean;
  allPromptCriteriaMet: boolean;
  imageKey: string; // Stored in IndexedDB
  demoSpec?: DemoPosterSpec;
}

// ---------------- WORLD 3: FIGHTER ARENA ----------------

export type AbilityId = 'strike' | 'block' | 'dash' | 'slow';
export type FighterBehavior =
  | 'guard_crystal'
  | 'chase_scout'
  | 'return_on_threat'
  | 'intercept_mid';
export type ConflictPriority =
  | 'protect_crystal_first'
  | 'eliminate_enemy_first'
  | 'balanced';
export type GuardianSilhouette = 'knight' | 'golem' | 'ranger' | 'mage';
export type GuardianEquipment = 'shield' | 'spear' | 'staff' | 'hammer' | 'blade' | 'orb';

export interface FighterBuild {
  name: string;
  title: string;
  silhouette: GuardianSilhouette;
  equipment: GuardianEquipment;
  primaryColor: string;
  accentColor: string;
  abilities: AbilityId[];
  energySpent: number;
  energyBudget: number;
  behaviors: FighterBehavior[];
  conflictPriority: ConflictPriority;
  defenseRadius: number; // 75 to 170 px
  understoodSummary: string;
  assumptions: string[];
  flaggedIssues: string[];
  unsupportedRequests: string[];
  isValid: boolean;
}

export interface ArenaEvent {
  time: number; // seconds
  actor: string;
  type: 'move' | 'ability' | 'damage' | 'block' | 'slow' | 'zone' | 'victory' | 'defeat' | 'draw';
  message: string;
}

export interface ArenaUnitSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  facing: number;
  blocking: boolean;
  slowed: boolean;
  dashing: boolean;
  attacking: boolean;
  primaryColor: string;
  accentColor: string;
  silhouette: GuardianSilhouette;
  equipment: GuardianEquipment;
  isScout?: boolean;
}

export interface ArenaFrame {
  time: number;
  crystalHp: number;
  crystalMaxHp: number;
  units: ArenaUnitSnapshot[];
  activeEffects: Array<{
    type: 'slash' | 'shield' | 'dash' | 'slow' | 'crystal_hit';
    x: number;
    y: number;
    targetX?: number;
    targetY?: number;
    color: string;
  }>;
}

export interface BattleResult {
  mode: 'solo' | 'duel';
  simVersion: string;
  seed: number;
  duration: number;
  winner: 'player1' | 'player2' | 'scout' | 'draw';
  reason: string;
  crystalHpRemaining: number;
  player1HpPct: number;
  player2HpPct: number;
  leftDefenseZoneAt: number | null;
  stats: {
    p1DamageDealt: number;
    p1DamageBlocked: number;
    p1SlowsLanded: number;
    p2DamageDealt: number;
    p2DamageBlocked: number;
    p2SlowsLanded: number;
  };
  events: ArenaEvent[];
  frames: ArenaFrame[];
}

export interface FighterAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  modelUsed: string;
  build: FighterBuild;
  lastSoloResult: {
    seed: number;
    simVersion: string;
    winner: 'player1' | 'scout' | 'draw';
    reason: string;
    crystalHpRemaining: number;
    duration: number;
    leftDefenseZoneAt: number | null;
    keyEvents: ArenaEvent[];
  } | null;
}

export interface SavedBattleReplay {
  id: string;
  createdAt: string;
  label: string;
  mode: 'solo' | 'duel';
  simVersion: string;
  seed: number;
  player1Build: FighterBuild;
  player2Build?: FighterBuild;
  winner: 'player1' | 'player2' | 'scout' | 'draw';
  reason: string;
}

// ---------------- GRADUATION CHALLENGE ----------------

export type DeduplicationStrategy = 'none' | 'by_email' | 'by_student_id' | 'by_submission_id';

export interface WorkflowConfig {
  workflowName: string;
  deduplicationStrategy: DeduplicationStrategy;
  lockSubmitButtonWhilePending: boolean;
  validateEmailRequired: boolean;
  sendConfirmationOnNewOnly: boolean;
  duplicateResponseMessage: string;
  understoodSummary: string;
  assumptions: string[];
  specifiedByPlayer: string[];
}

export interface WorkflowSimulationStep {
  id: string;
  timeLabel: string;
  studentId: string;
  studentName: string;
  email: string;
  actionLabel: string;
  status: 'confirmed' | 'duplicate_blocked' | 'validation_rejected' | 'duplicate_sent_bug';
  confirmationsTotalAfter: number;
  detail: string;
}

export interface WorkflowTestResult {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

export interface GraduationAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  modelUsed: string;
  config: WorkflowConfig;
  simulationSteps: WorkflowSimulationStep[] | null;
  testResults: WorkflowTestResult[] | null;
  allPassed: boolean;
}

// ---------------- WORLD 4: DATA DETECTIVE ----------------

export interface StallSaleRow {
  id: string;
  stall: 'Robotics' | 'Gaming' | 'Food';
  item: string;
  unitsSold: number;
  unitPrice: number;
  unitsRefunded: number;
}

export type DataMetric =
  | 'net_revenue'
  | 'gross_revenue'
  | 'units_sold'
  | 'net_units'
  | 'refund_amount'
  | 'ambiguous';

export type ResolvedDataMetric = Exclude<DataMetric, 'ambiguous'>;
export type DataGrouping = 'stall' | 'item';
export type DataSortDirection = 'desc' | 'asc';
export type DataEvidenceMode = 'winner_only' | 'full_ranking' | 'totals_and_ranking';

export interface DataPlanChoiceNote {
  field: string;
  choice: string;
  sourceDetail?: string;
  reason?: string;
}

export interface DataAnalysisPlan {
  metric: DataMetric;
  grouping: DataGrouping;
  sortDirection: DataSortDirection;
  evidenceMode: DataEvidenceMode;
  needsClarification: boolean;
  clarificationQuestion: string | null;
  plainEnglishPlan: string;
  fromPrompt: DataPlanChoiceNote[];
  assumed: DataPlanChoiceNote[];
  explicitUiOverride?: {
    metric: ResolvedDataMetric;
    label: string;
    selectedAt: string;
  } | null;
}

export interface DataItemBreakdown {
  item: string;
  unitsSold: number;
  unitPrice: number;
  unitsRefunded: number;
  netUnits: number;
  grossRevenue: number;
  refundAmount: number;
  netRevenue: number;
}

export interface DataRankedEntry {
  rank: number;
  key: string;
  label: string;
  itemsIncluded: string[];
  itemBreakdown?: DataItemBreakdown[];
  unitsSold: number;
  unitsRefunded: number;
  netUnits: number;
  grossRevenue: number;
  refundAmount: number;
  netRevenue: number;
  metricValue: number;
  formattedValue: string;
}

export interface DataExecutionResult {
  metricUsed: ResolvedDataMetric;
  metricLabel: string;
  unitKind: 'rupees' | 'units';
  grouping: DataGrouping;
  sortDirection: DataSortDirection;
  rows: DataRankedEntry[];
  winner: DataRankedEntry;
  answersOrganizerQuestion: boolean;
  alignmentNote: string;
}

export interface DataMethodCheckResult {
  predictedWinner: 'Robotics' | 'Gaming' | 'Food';
  actualWinner: string;
  predictionCorrect: boolean;
  result: DataExecutionResult;
  completedAt: string;
}

export interface DataAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  modelUsed: string;
  plan: DataAnalysisPlan;
  execution: DataExecutionResult | null;
  answersOrganizerQuestion: boolean;
  methodCheck: DataMethodCheckResult | null;
}

// ---------------- WORLD 5: RESEARCH DESK ----------------

export type ResearchDocId = 'D1' | 'D2' | 'D3' | 'D4';

export interface ResearchDocument {
  id: ResearchDocId;
  title: string;
  dateLabel: string;
  body: string;
  isNewEvidence?: boolean;
}

export type ResearchTopic =
  | 'venue'
  | 'date'
  | 'start_time'
  | 'arrival_time'
  | 'certificates';

export type ResearchSourceScope = 'all_available' | 'only_original_d1' | 'explicit_docs';

export interface ResearchPlanNote {
  field: string;
  choice: string;
  matchedPhrase?: string;
  reason?: string;
}

export interface ResearchPlan {
  topicsRequested: ResearchTopic[];
  sourceScope: ResearchSourceScope;
  allowedDocIds: ResearchDocId[];
  preferUpdatedVenue: boolean;
  requestedQuotesInPrompt: boolean;
  requestedMissingCheckInPrompt: boolean;
  needsClarification: boolean;
  clarificationQuestion: string | null;
  plainEnglishPlan: string;
  fromPrompt: ResearchPlanNote[];
  appSupplied: ResearchPlanNote[];
  explicitUiOverride?: {
    topicsRequested: ResearchTopic[];
    label: string;
    selectedAt: string;
  } | null;
}

export interface ResearchCitationValidation {
  valid: boolean;
  exactMatch: boolean;
  supportsTopic: boolean;
  reason: string;
}

export interface ResearchCitation {
  docId: ResearchDocId;
  docTitle: string;
  dateLabel: string;
  quote: string;
  validation: ResearchCitationValidation;
}

export type ResearchClaimStatus =
  | 'verified'
  | 'outdated_source_restricted'
  | 'missing_in_sources'
  | 'confirmed_with_condition';

export interface ResearchClaimResult {
  topic: ResearchTopic;
  label: string;
  statement: string;
  valueSummary: string;
  status: ResearchClaimStatus;
  condition?: string;
  supersedesDocId?: ResearchDocId;
  citations: ResearchCitation[];
  citationCreditSource: 'prompt' | 'app_default' | 'none';
}

export interface ResearchOrganizerCheck {
  id: 'venue' | 'date' | 'start_time' | 'certificates';
  label: string;
  passed: boolean;
  detail: string;
}

export interface ResearchExecutionResult {
  docPackIds: ResearchDocId[];
  sourcesUsed: ResearchDocId[];
  announcementText: string;
  claims: ResearchClaimResult[];
  followedPlayerPrompt: boolean;
  promptFeedback: string;
  satisfiesOrganizerBrief: boolean;
  organizerFeedback: string;
  organizerChecks: ResearchOrganizerCheck[];
}

export type ResearchNewEvidencePrediction =
  | 'certificates'
  | 'venue'
  | 'schedule'
  | 'none_restricted';

export interface ResearchNewEvidenceResult {
  predictedChange: ResearchNewEvidencePrediction;
  actualChangedTopics: ResearchTopic[];
  predictionCorrect: boolean;
  updatedExecution: ResearchExecutionResult;
  explanation: string;
  completedAt: string;
}

export interface ResearchAttempt {
  id: string;
  attemptNumber: number;
  createdAt: string;
  prompt: string;
  mode: GenerationMode;
  modelUsed: string;
  plan: ResearchPlan;
  execution: ResearchExecutionResult | null;
  satisfiesOrganizerBrief: boolean;
  newEvidenceCheck: ResearchNewEvidenceResult | null;
}

// ---------------- PLAYER STATE & SETTINGS ----------------

export interface AppSettings {
  reducedMotion: boolean;
  preferredMode: GenerationMode;
  modeChosenByUser?: boolean;
  textModel: string;
  imageModel: string;
  showThoughtProcess: boolean;
}

export interface MissionCompletionRecord {
  id: string;
  missionId: WorldId;
  completedAt: string;
}

export interface PlayerState {
  version: number;
  completedMissions: WorldId[];
  recentCompletions?: MissionCompletionRecord[];
  skills: SkillEvidence[];
  drafts: Record<WorldId, string>;
  builderAttempts: BuilderAttempt[];
  creativeAttempts: PosterAttempt[];
  fighterAttempts: FighterAttempt[];
  dataAttempts: DataAttempt[];
  researchAttempts: ResearchAttempt[];
  graduationAttempts: GraduationAttempt[];
  savedReplays: SavedBattleReplay[];
  settings: AppSettings;
  progression: ForgeProgressionState;
}

export interface ServerConfigResponse {
  defaultTextModel: string;
  defaultJudgeModel?: string;
  defaultImageModel: string;
  defaultEmbeddingModel?: string;
  allowedTextModels: string[];
  allowedImageModels: string[];
  verifiedModels?: string[];
  hasApiKey: boolean;
}
