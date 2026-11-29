import type { LevelDefinition, PublicLevelDefinition } from '../types/levels';
import { W1_L1_LITERAL_GENIE } from './world1Sample';

export const FORGE_LEVELS: LevelDefinition[] = [W1_L1_LITERAL_GENIE];

export const FORGE_LEVEL_MAP: Record<string, LevelDefinition> = Object.fromEntries(
  FORGE_LEVELS.map((level) => [level.id, level])
);

export function getForgeLevelById(levelId: string): LevelDefinition | undefined {
  return FORGE_LEVEL_MAP[levelId];
}

/**
 * Strips server-only fields (systemInstruction and hiddenTests expected answers)
 * before sending a level definition to browser clients.
 */
export function toPublicLevel(level: LevelDefinition): PublicLevelDefinition {
  const { systemInstruction: _hiddenSys, ...publicRunConfig } = level.runConfig;
  const { hiddenTests, runConfig: _rawRunConfig, ...rest } = level;

  return {
    ...rest,
    runConfig: publicRunConfig,
    hiddenTestCount: hiddenTests?.length ?? 0,
  };
}

export function listPublicForgeLevels(): PublicLevelDefinition[] {
  return FORGE_LEVELS.map(toPublicLevel);
}
