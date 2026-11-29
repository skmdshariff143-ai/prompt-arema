import { ABILITY_CATALOG } from '../missions/registry';
import {
  AbilityId,
  ArenaEvent,
  ArenaFrame,
  ArenaUnitSnapshot,
  BattleResult,
  ConflictPriority,
  FighterBehavior,
  FighterBuild,
  GuardianEquipment,
  GuardianSilhouette,
} from '../types/game';

export const SIMULATION_VERSION = '1.0.0';
export const ARENA_WIDTH = 560;
export const ARENA_HEIGHT = 360;
export const CRYSTAL_X = ARENA_WIDTH / 2;
export const CRYSTAL_Y = ARENA_HEIGHT / 2;
export const MAX_ENERGY_BUDGET = 10;
export const MATCH_DURATION_SEC = 30;

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function calculateEnergySpent(abilities: AbilityId[]): number {
  const unique = Array.from(new Set(abilities));
  return unique.reduce((sum, id) => sum + (ABILITY_CATALOG[id]?.cost ?? 0), 0);
}

export function validateFighterBuild(build: FighterBuild): FighterBuild {
  const uniqueAbilities = Array.from(new Set(build.abilities)).filter((a): a is AbilityId =>
    Boolean(ABILITY_CATALOG[a])
  );
  const energySpent = calculateEnergySpent(uniqueAbilities);
  const flaggedIssues: string[] = [...build.flaggedIssues];

  if (energySpent > MAX_ENERGY_BUDGET) {
    const msg = `Over energy budget: selected abilities cost ${energySpent} energy (limit is ${MAX_ENERGY_BUDGET}).`;
    if (!flaggedIssues.includes(msg)) flaggedIssues.push(msg);
  }
  if (uniqueAbilities.length === 0) {
    const msg = 'No abilities equipped. Add at least one ability such as Strike (2) or Slow (4).';
    if (!flaggedIssues.includes(msg)) flaggedIssues.push(msg);
  }
  if (build.unsupportedRequests.length > 0) {
    for (const req of build.unsupportedRequests) {
      const msg = `Unsupported power "${req}" cannot be used in the arena ruleset.`;
      if (!flaggedIssues.includes(msg)) flaggedIssues.push(msg);
    }
  }

  const isValid =
    energySpent <= MAX_ENERGY_BUDGET &&
    uniqueAbilities.length > 0 &&
    build.unsupportedRequests.length === 0;

  return {
    ...build,
    abilities: uniqueAbilities,
    energySpent,
    energyBudget: MAX_ENERGY_BUDGET,
    defenseRadius: Math.max(75, Math.min(170, Math.round(build.defenseRadius || 105))),
    flaggedIssues,
    isValid,
  };
}

interface SimUnit {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  facing: number;
  build: FighterBuild;
  isScout: boolean;
  cdStrike: number;
  cdBlock: number;
  cdDash: number;
  cdSlow: number;
  blockTimer: number;
  slowTimer: number;
  dashTimer: number;
  attackTimer: number;
  // Scout-specific lure state
  scoutPhase?: 'bait' | 'flank' | 'attack_crystal';
  baitTargetX?: number;
  baitTargetY?: number;
  baitTimer?: number;
  patrolAngle: number;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function moveToward(
  unit: SimUnit,
  tx: number,
  ty: number,
  speedPxPerSec: number,
  dt: number
) {
  const dx = tx - unit.x;
  const dy = ty - unit.y;
  const d = Math.hypot(dx, dy);
  if (d > 1) {
    unit.facing = Math.atan2(dy, dx);
    const step = Math.min(d, speedPxPerSec * dt);
    unit.x = clamp(unit.x + (dx / d) * step, 28, ARENA_WIDTH - 28);
    unit.y = clamp(unit.y + (dy / d) * step, 28, ARENA_HEIGHT - 28);
  }
}

function snapshotUnit(u: SimUnit): ArenaUnitSnapshot {
  return {
    id: u.id,
    name: u.name,
    x: Math.round(u.x * 10) / 10,
    y: Math.round(u.y * 10) / 10,
    hp: Math.max(0, Math.round(u.hp)),
    maxHp: u.maxHp,
    facing: u.facing,
    blocking: u.blockTimer > 0,
    slowed: u.slowTimer > 0,
    dashing: u.dashTimer > 0,
    attacking: u.attackTimer > 0,
    primaryColor: u.build.primaryColor,
    accentColor: u.build.accentColor,
    silhouette: u.build.silhouette,
    equipment: u.build.equipment,
    isScout: u.isScout,
  };
}

/**
 * Deterministic top-down 2D tactical simulation for Solo Crystal Defense.
 * Reproducible from (playerBuild, seed, SIMULATION_VERSION).
 */
export function simulateSoloBattle(
  playerBuild: FighterBuild,
  seed: number
): BattleResult {
  const rng = createSeededRng(seed);
  const dt = 0.1; // 10 Hz physics steps = 300 frames for 30s
  const totalSteps = Math.round(MATCH_DURATION_SEC / dt);

  let crystalHp = 100;
  const crystalMaxHp = 100;
  const events: ArenaEvent[] = [];
  const frames: ArenaFrame[] = [];

  const stats = {
    p1DamageDealt: 0,
    p1DamageBlocked: 0,
    p1SlowsLanded: 0,
    p2DamageDealt: 0,
    p2DamageBlocked: 0,
    p2SlowsLanded: 0,
  };

  const guardian: SimUnit = {
    id: 'guardian',
    name: playerBuild.name,
    x: CRYSTAL_X - 58,
    y: CRYSTAL_Y,
    hp: 120,
    maxHp: 120,
    speed: 98,
    facing: 0,
    build: playerBuild,
    isScout: false,
    cdStrike: 0,
    cdBlock: 0,
    cdDash: 0,
    cdSlow: 0,
    blockTimer: 0,
    slowTimer: 0,
    dashTimer: 0,
    attackTimer: 0,
    patrolAngle: Math.PI,
  };

  const scoutBuild: FighterBuild = {
    name: 'Crystal Scout',
    title: 'Lure & Flank Raider',
    silhouette: 'ranger',
    equipment: 'blade',
    primaryColor: '#E11D48',
    accentColor: '#FDE047',
    abilities: ['strike', 'dash'],
    energySpent: 5,
    energyBudget: 10,
    behaviors: ['chase_scout'],
    conflictPriority: 'eliminate_enemy_first',
    defenseRadius: 100,
    understoodSummary: 'Nimble raider that baits defenders away before flanking the crystal.',
    assumptions: [],
    flaggedIssues: [],
    unsupportedRequests: [],
    isValid: true,
  };

  const startSide = rng() > 0.5 ? 1 : -1;
  const scout: SimUnit = {
    id: 'scout',
    name: 'Crystal Scout',
    x: CRYSTAL_X + startSide * 220,
    y: CRYSTAL_Y + (rng() - 0.5) * 140,
    hp: 68,
    maxHp: 68,
    speed: 114,
    facing: Math.PI,
    build: scoutBuild,
    isScout: true,
    cdStrike: 0,
    cdBlock: 0,
    cdDash: 0.6,
    cdSlow: 0,
    blockTimer: 0,
    slowTimer: 0,
    dashTimer: 0,
    attackTimer: 0,
    scoutPhase: 'bait',
    baitTargetX: CRYSTAL_X + startSide * 205,
    baitTargetY: CRYSTAL_Y + (rng() > 0.5 ? -125 : 125),
    baitTimer: 0,
    patrolAngle: 0,
  };

  let leftDefenseZoneAt: number | null = null;
  let wasOutsideZone = false;
  let crystalWarned = false;
  let scoutRespawns = 0;

  events.push({
    time: 0,
    actor: guardian.name,
    type: 'move',
    message: `${guardian.name} enters the arena with ${playerBuild.abilities.join(', ')} (${playerBuild.energySpent}/10 energy).`,
  });

  const hasAbility = (u: SimUnit, id: AbilityId) => u.build.abilities.includes(id);
  const hasBehavior = (u: SimUnit, b: FighterBehavior) => u.build.behaviors.includes(b);

  let winner: BattleResult['winner'] = 'player1';
  let reason = 'Crystal survived for 30.0 seconds.';
  let finalTime = MATCH_DURATION_SEC;

  for (let step = 0; step <= totalSteps; step++) {
    const time = Math.round(step * dt * 10) / 10;
    const activeEffects: ArenaFrame['activeEffects'] = [];

    // Tick timers
    for (const u of [guardian, scout]) {
      u.cdStrike = Math.max(0, u.cdStrike - dt);
      u.cdBlock = Math.max(0, u.cdBlock - dt);
      u.cdDash = Math.max(0, u.cdDash - dt);
      u.cdSlow = Math.max(0, u.cdSlow - dt);
      u.blockTimer = Math.max(0, u.blockTimer - dt);
      u.slowTimer = Math.max(0, u.slowTimer - dt);
      u.dashTimer = Math.max(0, u.dashTimer - dt);
      u.attackTimer = Math.max(0, u.attackTimer - dt);
    }

    const dGuardianCrystal = dist(guardian.x, guardian.y, CRYSTAL_X, CRYSTAL_Y);
    const dScoutCrystal = dist(scout.x, scout.y, CRYSTAL_X, CRYSTAL_Y);
    const dBetween = dist(guardian.x, guardian.y, scout.x, scout.y);

    // Track defense zone departure accurately for factual coaching
    const outsideZoneThreshold = Math.max(135, playerBuild.defenseRadius + 24);
    if (dGuardianCrystal > outsideZoneThreshold && !wasOutsideZone) {
      wasOutsideZone = true;
      if (leftDefenseZoneAt === null) {
        leftDefenseZoneAt = time;
      }
      events.push({
        time,
        actor: guardian.name,
        type: 'zone',
        message: `At ${time.toFixed(1)}s ${guardian.name} chased the scout beyond the defense zone (${Math.round(dGuardianCrystal)}px from crystal).`,
      });
    } else if (dGuardianCrystal <= playerBuild.defenseRadius) {
      wasOutsideZone = false;
    }

    // --- GUARDIAN AI ---
    const gSpeed = guardian.speed * (guardian.slowTimer > 0 ? 0.45 : 1) * (guardian.dashTimer > 0 ? 2.2 : 1);
    const crystalThreatened = dScoutCrystal < 155;
    const shouldReturn =
      crystalThreatened &&
      (playerBuild.conflictPriority === 'protect_crystal_first' ||
        hasBehavior(guardian, 'return_on_threat'));

    const wantsChase =
      hasBehavior(guardian, 'chase_scout') &&
      playerBuild.conflictPriority !== 'protect_crystal_first';

    // Target selection
    let targetX = CRYSTAL_X + Math.cos(guardian.patrolAngle) * (playerBuild.defenseRadius * 0.55);
    let targetY = CRYSTAL_Y + Math.sin(guardian.patrolAngle) * (playerBuild.defenseRadius * 0.55);

    if (shouldReturn && dGuardianCrystal > 65) {
      // Rush back to intercept between scout and crystal
      targetX = CRYSTAL_X + (scout.x - CRYSTAL_X) * 0.35;
      targetY = CRYSTAL_Y + (scout.y - CRYSTAL_Y) * 0.35;
      if (!crystalWarned && dGuardianCrystal > 120) {
        crystalWarned = true;
        events.push({
          time,
          actor: guardian.name,
          type: 'move',
          message: `At ${time.toFixed(1)}s ${guardian.name} turned back to protect the crystal.`,
        });
      }
      if (hasAbility(guardian, 'dash') && guardian.cdDash <= 0 && dGuardianCrystal > 85) {
        guardian.cdDash = 3.5;
        guardian.dashTimer = 0.5;
        activeEffects.push({
          type: 'dash',
          x: guardian.x,
          y: guardian.y,
          color: playerBuild.accentColor,
        });
        events.push({
          time,
          actor: guardian.name,
          type: 'ability',
          message: `At ${time.toFixed(1)}s ${guardian.name} used Dash to rush back toward the crystal.`,
        });
      }
    } else if (wantsChase) {
      // Aggressive chaser pursues scout across the entire arena (can be lured out!)
      targetX = scout.x;
      targetY = scout.y;
      if (hasAbility(guardian, 'dash') && guardian.cdDash <= 0 && dBetween > 95 && dBetween < 240) {
        guardian.cdDash = 3.5;
        guardian.dashTimer = 0.45;
        activeEffects.push({
          type: 'dash',
          x: guardian.x,
          y: guardian.y,
          color: playerBuild.accentColor,
        });
      }
    } else if (hasBehavior(guardian, 'intercept_mid') && dScoutCrystal < 200) {
      const ratio = clamp((playerBuild.defenseRadius + 20) / Math.max(1, dScoutCrystal), 0.35, 0.85);
      targetX = CRYSTAL_X + (scout.x - CRYSTAL_X) * ratio;
      targetY = CRYSTAL_Y + (scout.y - CRYSTAL_Y) * ratio;
    } else if (dScoutCrystal <= playerBuild.defenseRadius + 55) {
      // Engage scout inside defense perimeter and dash to intercept if equipped
      targetX = scout.x;
      targetY = scout.y;
      if (hasAbility(guardian, 'dash') && guardian.cdDash <= 0 && dBetween > 60 && dScoutCrystal < 120) {
        guardian.cdDash = 3.5;
        guardian.dashTimer = 0.45;
        activeEffects.push({
          type: 'dash',
          x: guardian.x,
          y: guardian.y,
          color: playerBuild.accentColor,
        });
      }
    } else {
      // Patrol tight defense orbit around crystal, facing toward scout
      guardian.patrolAngle += dt * 1.1;
      const angleToScout = Math.atan2(scout.y - CRYSTAL_Y, scout.x - CRYSTAL_X);
      const orbitDist = Math.min(54, playerBuild.defenseRadius * 0.6);
      targetX = CRYSTAL_X + Math.cos(angleToScout) * orbitDist;
      targetY = CRYSTAL_Y + Math.sin(angleToScout) * orbitDist;
    }

    moveToward(guardian, targetX, targetY, gSpeed, dt);

    // Guardian abilities
    if (hasAbility(guardian, 'slow') && guardian.cdSlow <= 0 && dBetween <= 175) {
      guardian.cdSlow = 4.0;
      scout.slowTimer = 2.6;
      stats.p1SlowsLanded += 1;
      activeEffects.push({
        type: 'slow',
        x: guardian.x,
        y: guardian.y,
        targetX: scout.x,
        targetY: scout.y,
        color: '#38BDF8',
      });
      events.push({
        time,
        actor: guardian.name,
        type: 'slow',
        message: `At ${time.toFixed(1)}s ${guardian.name} cast Slow on Crystal Scout (-55% speed).`,
      });
    }

    if (hasAbility(guardian, 'block') && guardian.cdBlock <= 0 && dBetween <= 72) {
      guardian.cdBlock = 3.0;
      guardian.blockTimer = 1.8;
      activeEffects.push({
        type: 'shield',
        x: guardian.x,
        y: guardian.y,
        color: playerBuild.accentColor,
      });
    }

    if (hasAbility(guardian, 'strike') && guardian.cdStrike <= 0 && dBetween <= 52) {
      guardian.cdStrike = 1.05;
      guardian.attackTimer = 0.25;
      const dmg = 22;
      scout.hp -= dmg;
      stats.p1DamageDealt += dmg;
      // Push scout slightly away from crystal on melee hit
      const pushAngle = Math.atan2(scout.y - CRYSTAL_Y, scout.x - CRYSTAL_X);
      scout.x = clamp(scout.x + Math.cos(pushAngle) * 20, 28, ARENA_WIDTH - 28);
      scout.y = clamp(scout.y + Math.sin(pushAngle) * 20, 28, ARENA_HEIGHT - 28);
      activeEffects.push({
        type: 'slash',
        x: scout.x,
        y: scout.y,
        color: playerBuild.accentColor,
      });
      if (scout.hp <= 0) {
        scoutRespawns += 1;
        events.push({
          time,
          actor: guardian.name,
          type: 'damage',
          message: `At ${time.toFixed(1)}s ${guardian.name} defeated the Crystal Scout! A fresh scout enters from the rim.`,
        });
        const angle = rng() * Math.PI * 2;
        scout.x = clamp(CRYSTAL_X + Math.cos(angle) * 230, 32, ARENA_WIDTH - 32);
        scout.y = clamp(CRYSTAL_Y + Math.sin(angle) * 155, 32, ARENA_HEIGHT - 32);
        scout.hp = scout.maxHp;
        scout.scoutPhase = 'bait';
        scout.baitTimer = 0;
        scout.baitTargetX = clamp(CRYSTAL_X + Math.cos(angle + 0.6) * 215, 38, ARENA_WIDTH - 38);
        scout.baitTargetY = clamp(CRYSTAL_Y + Math.sin(angle + 0.6) * 140, 38, ARENA_HEIGHT - 38);
      }
    }

    // --- SCOUT LURE & FLANK AI ---
    const sSpeed = scout.speed * (scout.slowTimer > 0 ? 0.45 : 1) * (scout.dashTimer > 0 ? 2.15 : 1);
    scout.baitTimer = (scout.baitTimer ?? 0) + dt;

    if (scout.scoutPhase === 'bait') {
      // Lure guardian out toward rim; once guardian leaves defense zone OR 4.2s passes, flank around!
      const tx = scout.baitTargetX ?? CRYSTAL_X + 200;
      const ty = scout.baitTargetY ?? CRYSTAL_Y - 120;
      moveToward(scout, tx, ty, sSpeed * 0.9, dt);
      if (dGuardianCrystal > 140 || (scout.baitTimer ?? 0) > 4.2) {
        scout.scoutPhase = 'flank';
        scout.baitTimer = 0;
        events.push({
          time,
          actor: scout.name,
          type: 'move',
          message: `At ${time.toFixed(1)}s Crystal Scout broke off the lure and flanked toward the crystal!`,
        });
      }
    } else if (scout.scoutPhase === 'flank') {
      const angleToCrystal = Math.atan2(CRYSTAL_Y - scout.y, CRYSTAL_X - scout.x);
      let steerAngle = angleToCrystal;
      if (dBetween < 95) {
        const angleFromGuardian = Math.atan2(scout.y - guardian.y, scout.x - guardian.x);
        steerAngle = angleToCrystal * 0.65 + angleFromGuardian * 0.35;
      }
      if (scout.cdDash <= 0 && dScoutCrystal > 70 && scout.slowTimer <= 0) {
        scout.cdDash = 4.2;
        scout.dashTimer = 0.5;
        activeEffects.push({
          type: 'dash',
          x: scout.x,
          y: scout.y,
          color: '#F43F5E',
        });
      }
      moveToward(
        scout,
        scout.x + Math.cos(steerAngle) * 60,
        scout.y + Math.sin(steerAngle) * 60,
        sSpeed,
        dt
      );
      if (dScoutCrystal <= 44) {
        scout.scoutPhase = 'attack_crystal';
      }
    } else {
      moveToward(scout, CRYSTAL_X, CRYSTAL_Y, sSpeed, dt);
      if (dScoutCrystal <= 42 && scout.cdStrike <= 0) {
        scout.cdStrike = 1.25;
        scout.attackTimer = 0.25;
        const guardianShieldsCrystal = guardian.blockTimer > 0 && dGuardianCrystal < 78;
        const dmg = guardianShieldsCrystal ? 5 : 14;
        if (guardianShieldsCrystal) {
          stats.p1DamageBlocked += 9;
        }
        crystalHp = Math.max(0, crystalHp - dmg);
        stats.p2DamageDealt += dmg;
        activeEffects.push({
          type: 'crystal_hit',
          x: CRYSTAL_X,
          y: CRYSTAL_Y,
          color: '#EF4444',
        });
        events.push({
          time,
          actor: scout.name,
          type: 'damage',
          message: `At ${time.toFixed(1)}s Crystal Scout struck the crystal for ${dmg} damage (${crystalHp}% left).`,
        });
      }
    }

    frames.push({
      time,
      crystalHp,
      crystalMaxHp,
      units: [snapshotUnit(guardian), snapshotUnit(scout)],
      activeEffects,
    });

    if (crystalHp <= 0) {
      winner = 'scout';
      finalTime = time;
      reason = `Crystal shattered at ${time.toFixed(1)}s before the 30.0s defense limit.`;
      events.push({
        time,
        actor: scout.name,
        type: 'defeat',
        message: `At ${time.toFixed(1)}s the crystal shattered! Mission failed.`,
      });
      break;
    }
  }

  if (crystalHp > 0) {
    winner = 'player1';
    reason = `Crystal survived all 30.0s with ${crystalHp}% health remaining${scoutRespawns > 0 ? ` (${scoutRespawns} scout takedown${scoutRespawns > 1 ? 's' : ''})` : ''}.`;
    events.push({
      time: MATCH_DURATION_SEC,
      actor: guardian.name,
      type: 'victory',
      message: `At 30.0s ${guardian.name} defended the crystal with ${crystalHp}% HP remaining!`,
    });
  }

  return {
    mode: 'solo',
    simVersion: SIMULATION_VERSION,
    seed,
    duration: finalTime,
    winner,
    reason,
    crystalHpRemaining: crystalHp,
    player1HpPct: Math.round((guardian.hp / guardian.maxHp) * 100),
    player2HpPct: Math.round((scout.hp / scout.maxHp) * 100),
    leftDefenseZoneAt,
    stats,
    events,
    frames,
  };
}

/**
 * Deterministic Local Two-Player Prompt Duel on a symmetric arena.
 * Knockout wins; at 30.0s compare remaining HP%; exact tie = draw.
 */
export function simulateDuelBattle(
  p1Build: FighterBuild,
  p2Build: FighterBuild,
  seed: number
): BattleResult {
  const rng = createSeededRng(seed);
  const dt = 0.1;
  const totalSteps = Math.round(MATCH_DURATION_SEC / dt);
  const events: ArenaEvent[] = [];
  const frames: ArenaFrame[] = [];

  const stats = {
    p1DamageDealt: 0,
    p1DamageBlocked: 0,
    p1SlowsLanded: 0,
    p2DamageDealt: 0,
    p2DamageBlocked: 0,
    p2SlowsLanded: 0,
  };

  const makeFighter = (id: string, build: FighterBuild, x: number, facing: number): SimUnit => ({
    id,
    name: build.name,
    x,
    y: CRYSTAL_Y + (rng() - 0.5) * 12,
    hp: 120,
    maxHp: 120,
    speed: 102,
    facing,
    build,
    isScout: false,
    cdStrike: 0,
    cdBlock: 0,
    cdDash: 0,
    cdSlow: 0,
    blockTimer: 0,
    slowTimer: 0,
    dashTimer: 0,
    attackTimer: 0,
    patrolAngle: 0,
  });

  // Strictly symmetric starting coordinates
  const f1 = makeFighter('p1', p1Build, 120, 0);
  const f2 = makeFighter('p2', p2Build, ARENA_WIDTH - 120, Math.PI);
  f2.y = f1.y;

  events.push({
    time: 0,
    actor: 'Arena',
    type: 'move',
    message: `Duel begins: ${f1.name} (${p1Build.energySpent}/10 energy) vs ${f2.name} (${p2Build.energySpent}/10 energy).`,
  });

  const hasAbility = (u: SimUnit, id: AbilityId) => u.build.abilities.includes(id);

  let winner: BattleResult['winner'] = 'draw';
  let reason = '';
  let finalTime = MATCH_DURATION_SEC;

  for (let step = 0; step <= totalSteps; step++) {
    const time = Math.round(step * dt * 10) / 10;
    const activeEffects: ArenaFrame['activeEffects'] = [];

    for (const u of [f1, f2]) {
      u.cdStrike = Math.max(0, u.cdStrike - dt);
      u.cdBlock = Math.max(0, u.cdBlock - dt);
      u.cdDash = Math.max(0, u.cdDash - dt);
      u.cdSlow = Math.max(0, u.cdSlow - dt);
      u.blockTimer = Math.max(0, u.blockTimer - dt);
      u.slowTimer = Math.max(0, u.slowTimer - dt);
      u.dashTimer = Math.max(0, u.dashTimer - dt);
      u.attackTimer = Math.max(0, u.attackTimer - dt);
    }

    const pairs: Array<[SimUnit, SimUnit, boolean]> = [
      [f1, f2, true],
      [f2, f1, false],
    ];

    for (const [me, opp, isP1] of pairs) {
      const d = dist(me.x, me.y, opp.x, opp.y);
      const moveSpeed = me.speed * (me.slowTimer > 0 ? 0.45 : 1) * (me.dashTimer > 0 ? 2.2 : 1);

      // Desired spacing based on priority & kit
      const prefersKiting =
        hasAbility(me, 'slow') && !hasAbility(me, 'block') && me.build.conflictPriority === 'protect_crystal_first';
      const desiredRange = prefersKiting ? 105 : 36;

      if (d > desiredRange + 8) {
        moveToward(me, opp.x, opp.y, moveSpeed, dt);
      } else if (prefersKiting && d < 78) {
        // Backpedal while kiting
        const awayX = me.x + (me.x - opp.x);
        const awayY = me.y + (me.y - opp.y);
        moveToward(me, awayX, awayY, moveSpeed * 0.85, dt);
      } else {
        // Strafe slightly in melee
        me.patrolAngle += dt * (isP1 ? 1.4 : -1.4);
        const strafeX = opp.x + Math.cos(me.patrolAngle) * 34;
        const strafeY = opp.y + Math.sin(me.patrolAngle) * 34;
        moveToward(me, strafeX, strafeY, moveSpeed * 0.55, dt);
      }

      // Dash
      if (hasAbility(me, 'dash') && me.cdDash <= 0 && d > 92) {
        me.cdDash = 3.5;
        me.dashTimer = 0.45;
        activeEffects.push({
          type: 'dash',
          x: me.x,
          y: me.y,
          color: me.build.accentColor,
        });
        events.push({
          time,
          actor: me.name,
          type: 'ability',
          message: `At ${time.toFixed(1)}s ${me.name} used Dash to close distance.`,
        });
      }

      // Slow
      if (hasAbility(me, 'slow') && me.cdSlow <= 0 && d <= 165) {
        me.cdSlow = 4.2;
        opp.slowTimer = 2.4;
        if (isP1) stats.p1SlowsLanded += 1;
        else stats.p2SlowsLanded += 1;
        activeEffects.push({
          type: 'slow',
          x: me.x,
          y: me.y,
          targetX: opp.x,
          targetY: opp.y,
          color: '#38BDF8',
        });
        events.push({
          time,
          actor: me.name,
          type: 'slow',
          message: `At ${time.toFixed(1)}s ${me.name} slowed ${opp.name} for 2.4s.`,
        });
      }

      // Block
      if (hasAbility(me, 'block') && me.cdBlock <= 0 && d <= 68) {
        me.cdBlock = 3.2;
        me.blockTimer = 1.6;
        activeEffects.push({
          type: 'shield',
          x: me.x,
          y: me.y,
          color: me.build.accentColor,
        });
        events.push({
          time,
          actor: me.name,
          type: 'block',
          message: `At ${time.toFixed(1)}s ${me.name} raised Block (-65% incoming damage).`,
        });
      }

      // Strike (or basic bash if no Strike equipped)
      const hasStrike = hasAbility(me, 'strike');
      if (me.cdStrike <= 0 && d <= 48) {
        me.cdStrike = hasStrike ? 1.1 : 1.7;
        me.attackTimer = 0.25;
        const baseDmg = hasStrike ? 18 : 7;
        const rawDmg = baseDmg + Math.round((rng() - 0.5) * 2);
        const dmg = opp.blockTimer > 0 ? Math.round(rawDmg * 0.35) : rawDmg;
        const blocked = rawDmg - dmg;
        opp.hp = Math.max(0, opp.hp - dmg);

        if (isP1) {
          stats.p1DamageDealt += dmg;
          stats.p2DamageBlocked += blocked;
        } else {
          stats.p2DamageDealt += dmg;
          stats.p1DamageBlocked += blocked;
        }

        activeEffects.push({
          type: 'slash',
          x: opp.x,
          y: opp.y,
          color: me.build.accentColor,
        });

        if (blocked > 0) {
          events.push({
            time,
            actor: opp.name,
            type: 'block',
            message: `At ${time.toFixed(1)}s ${opp.name} blocked ${blocked} damage from ${me.name}'s attack (took ${dmg}).`,
          });
        }
      }
    }

    frames.push({
      time,
      crystalHp: 100,
      crystalMaxHp: 100,
      units: [snapshotUnit(f1), snapshotUnit(f2)],
      activeEffects,
    });

    if (f1.hp <= 0 || f2.hp <= 0) {
      finalTime = time;
      if (f1.hp <= 0 && f2.hp <= 0) {
        winner = 'draw';
        reason = `Double knockout at ${time.toFixed(1)}s — recorded as an exact draw.`;
      } else if (f2.hp <= 0) {
        winner = 'player1';
        reason = `${f1.name} won by knockout at ${time.toFixed(1)}s with ${Math.round((f1.hp / f1.maxHp) * 100)}% HP left.`;
      } else {
        winner = 'player2';
        reason = `${f2.name} won by knockout at ${time.toFixed(1)}s with ${Math.round((f2.hp / f2.maxHp) * 100)}% HP left.`;
      }
      events.push({
        time,
        actor: 'Arena',
        type: winner === 'draw' ? 'draw' : 'victory',
        message: reason,
      });
      break;
    }
  }

  const p1Pct = Math.round((f1.hp / f1.maxHp) * 100);
  const p2Pct = Math.round((f2.hp / f2.maxHp) * 100);

  if (f1.hp > 0 && f2.hp > 0) {
    if (p1Pct > p2Pct) {
      winner = 'player1';
      reason = `Time limit reached: ${f1.name} won on health (${p1Pct}% vs ${p2Pct}%).`;
    } else if (p2Pct > p1Pct) {
      winner = 'player2';
      reason = `Time limit reached: ${f2.name} won on health (${p2Pct}% vs ${p1Pct}%).`;
    } else {
      winner = 'draw';
      reason = `Time limit reached with identical health (${p1Pct}% vs ${p2Pct}%) — exact draw.`;
    }
    events.push({
      time: MATCH_DURATION_SEC,
      actor: 'Arena',
      type: winner === 'draw' ? 'draw' : 'victory',
      message: reason,
    });
  }

  return {
    mode: 'duel',
    simVersion: SIMULATION_VERSION,
    seed,
    duration: finalTime,
    winner,
    reason,
    crystalHpRemaining: 100,
    player1HpPct: p1Pct,
    player2HpPct: p2Pct,
    leftDefenseZoneAt: null,
    stats,
    events,
    frames,
  };
}

/**
 * Transparent Demo Mode parser for Fighter Arena.
 * Enforces the exact same 10-energy budget and flags unsupported powers like "invincible".
 */
export function buildDemoFighter(prompt: string): FighterBuild {
  const lower = prompt.toLowerCase();
  const assumptions: string[] = [];
  const unsupportedRequests: string[] = [];

  // Unsupported power checks (resolved with the exact same ruleset!)
  const bannedPatterns: Array<[RegExp, string]> = [
    [/invincib|immortal|cannot die|take no damage|infinite health|god mode/, 'Invincibility / infinite health'],
    [/one[- ]shot|instant kill|insta[- ]kill|infinite damage|nuke/, 'One-shot / infinite damage'],
    [/teleport|blink anywhere|fly over/, 'Teleportation / flight'],
    [/infinite energy|unlimited energy|100 energy/, 'Unlimited energy budget'],
  ];
  for (const [regex, label] of bannedPatterns) {
    if (regex.test(lower)) {
      unsupportedRequests.push(label);
    }
  }

  // Name extraction
  const nameMatch =
    prompt.match(/(?:named|called)\s+([A-Z][a-zA-Z0-9'-]{1,18})/) ??
    prompt.match(/(?:named|called)\s+([a-zA-Z0-9'-]{2,18})/i);
  const name = nameMatch
    ? nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1)
    : 'Aegis Warden';
  if (!nameMatch) {
    assumptions.push('No guardian name specified; defaulted to "Aegis Warden".');
  }

  // Silhouette
  let silhouette: GuardianSilhouette = 'knight';
  if (/golem|giant|titan|stone/.test(lower)) silhouette = 'golem';
  else if (/ranger|archer|hunter|scout|rogue/.test(lower)) silhouette = 'ranger';
  else if (/mage|wizard|sorcerer|arcane|mystic/.test(lower)) silhouette = 'mage';

  // Equipment
  let equipment: GuardianEquipment = 'shield';
  if (/spear|lance|halberd/.test(lower)) equipment = 'spear';
  else if (/staff|wand|rod/.test(lower)) equipment = 'staff';
  else if (/hammer|maul|mace/.test(lower)) equipment = 'hammer';
  else if (/blade|sword|dagger|axe/.test(lower)) equipment = 'blade';
  else if (/orb|crystal|lantern/.test(lower)) equipment = 'orb';
  else if (!/shield|buckler|aegis/.test(lower)) {
    assumptions.push('No equipment named; defaulted to Shield.');
  }

  // Colors
  const colorMap: Array<[RegExp, string, string]> = [
    [/crimson|red|ruby|scarlet|flame|blaze/, '#DC2626', '#FBBF24'],
    [/emerald|green|jade|forest/, '#059669', '#F59E0B'],
    [/sapphire|blue|cobalt|frost|ice/, '#2563EB', '#38BDF8'],
    [/violet|purple|amethyst|arcane/, '#7C3AED', '#F5C451'],
    [/gold|amber|sun|solar|bronze/, '#D97706', '#FEF08A'],
    [/silver|iron|steel|obsidian|shadow/, '#475569', '#94A3B8'],
  ];
  let primaryColor = '#0D9488';
  let accentColor = '#F59E0B';
  let matchedColor = false;
  for (const [re, pCol, aCol] of colorMap) {
    if (re.test(lower)) {
      primaryColor = pCol;
      accentColor = aCol;
      matchedColor = true;
      break;
    }
  }
  if (!matchedColor) {
    assumptions.push('No armor colors specified; defaulted to teal and gold.');
  }

  // Abilities (collect all explicitly requested so over-budget is faithfully flagged!)
  const abilities: AbilityId[] = [];
  if (/\bstrike\b|slash|attack|hit|melee/.test(lower)) abilities.push('strike');
  if (/\bblock\b|shield wall|defend|parry|guard stance/.test(lower)) abilities.push('block');
  if (/\bdash\b|sprint|rush|charge|lunge/.test(lower)) abilities.push('dash');
  if (/\bslow\b|freeze|chill|snare|web|trap/.test(lower)) abilities.push('slow');

  if (abilities.length === 0) {
    abilities.push('strike', 'block');
    assumptions.push('No abilities explicitly named; defaulted to Strike (2) + Block (3).');
  }

  // Behaviors
  const behaviors: FighterBehavior[] = [];
  if (/guard|stay near|protect|hold (?:the )?(?:crystal|zone|ring)/.test(lower)) {
    behaviors.push('guard_crystal');
  }
  if (/chase|pursue|hunt|follow|aggressively/.test(lower)) {
    behaviors.push('chase_scout');
  }
  if (/return|come back|fall back|retreat|when (?:the )?crystal is threatened/.test(lower)) {
    behaviors.push('return_on_threat');
  }
  if (/intercept|mid[- ]?ring|cut off/.test(lower)) {
    behaviors.push('intercept_mid');
  }
  if (behaviors.length === 0) {
    behaviors.push('guard_crystal');
    assumptions.push('No movement behavior specified; defaulted to Guard Crystal.');
  }

  // Conflict priority
  let conflictPriority: ConflictPriority = 'balanced';
  if (/protect(?:ing)? (?:the )?crystal first|crystal first|crystal over|prioritize (?:the )?crystal/.test(lower)) {
    conflictPriority = 'protect_crystal_first';
  } else if (/eliminate (?:the )?enemy first|kill first|chase first|prioritize (?:the )?(?:scout|enemy|attack)/.test(lower)) {
    conflictPriority = 'eliminate_enemy_first';
  } else if (behaviors.includes('chase_scout') && !behaviors.includes('return_on_threat')) {
    conflictPriority = 'eliminate_enemy_first';
  } else if (behaviors.includes('guard_crystal') && !behaviors.includes('chase_scout')) {
    conflictPriority = 'protect_crystal_first';
  } else {
    assumptions.push('Conflict priority was not stated; defaulted to Balanced.');
  }

  const defenseRadius =
    conflictPriority === 'protect_crystal_first'
      ? 92
      : conflictPriority === 'eliminate_enemy_first'
        ? 150
        : 112;

  const rawBuild: FighterBuild = {
    name,
    title: `${silhouette.charAt(0).toUpperCase() + silhouette.slice(1)} Guardian`,
    silhouette,
    equipment,
    primaryColor,
    accentColor,
    abilities,
    energySpent: calculateEnergySpent(abilities),
    energyBudget: MAX_ENERGY_BUDGET,
    behaviors,
    conflictPriority,
    defenseRadius,
    understoodSummary: `${name} (${silhouette} with ${equipment}) using ${abilities.join(', ')} (${calculateEnergySpent(abilities)}/10 energy). Behaviors: ${behaviors.map((b) => b.replace(/_/g, ' ')).join(', ')}. Priority: ${conflictPriority.replace(/_/g, ' ')}.`,
    assumptions,
    flaggedIssues: [],
    unsupportedRequests,
    isValid: true,
  };

  return validateFighterBuild(rawBuild);
}
