import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDemoWorkflowConfig,
  normalizeWorkflowConfigForPrompt,
  runWorkflowSimulation,
} from '../src/engines/workflowEngine';
import {
  buildDemoDataPlan,
  executeDataAnalysis,
  TECH_FEST_STALL_DATA,
} from '../src/engines/dataEngine';
import { MISSIONS } from '../src/missions/registry';
import {
  adoptGuestProgressIntoAccount,
  canWriteCloudProgress,
  CloudSyncStatus,
  getDefaultPlayerState,
  getStorageKey,
  loadPlayerState,
  mergeCloudProgressIntoLocal,
  savePlayerState,
  serializeCloudProgress,
  StorageLike,
  StorageScope,
} from '../src/storage/gameStore';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  keys(): string[] {
    return Array.from(this.map.keys());
  }
}

function runAllReliabilityChecks() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS | ${name}`);
  };

  // ==================== 1. GRADUATION STUDENT-ID IDENTITY RULES ====================

  check(
    'Graduation: student-ID prompt uses by_student_id, never credits email, and passes all 6 events including shared email & changed email',
    () => {
      const prompt =
        'Register once per student ID, ignore duplicate submissions, and send one confirmation per student.';
      const cfg = buildDemoWorkflowConfig(prompt);
      assert.equal(cfg.deduplicationStrategy, 'by_student_id');
      assert.equal(cfg.sendConfirmationOnNewOnly, true);
      assert.equal(
        cfg.specifiedByPlayer.some((s) => /student\s*id/i.test(s)),
        true,
        'Should credit student ID in specifiedByPlayer'
      );
      assert.equal(
        cfg.specifiedByPlayer.some((s) => /by email|existing registrations by email/i.test(s)),
        false,
        'Must NEVER credit an inferred email rule when player specified student ID'
      );

      const sim = runWorkflowSimulation(cfg);
      assert.equal(sim.allPassed, true);
      assert.equal(sim.steps.length, 6);

      // Shared email (Noah STU-104 using maya@college.edu) must be confirmed
      const noahStep = sim.steps.find((s) => s.id === 'evt-5');
      assert.equal(noahStep?.studentId, 'STU-104');
      assert.equal(noahStep?.status, 'confirmed');

      // Changed email (Maya STU-101 using maya.alt@college.edu) must be blocked as duplicate
      const mayaAltStep = sim.steps.find((s) => s.id === 'evt-6');
      assert.equal(mayaAltStep?.studentId, 'STU-101');
      assert.equal(mayaAltStep?.status, 'duplicate_blocked');

      // Every test has distinct non-empty expected and actual strings
      for (const t of sim.tests) {
        assert.ok(t.expected.length > 0 && t.actual.length > 0);
      }
    }
  );

  check(
    'Graduation: Live/Demo parity normalizer corrects a Live AI model that mistakenly returns by_email for a student-ID prompt',
    () => {
      const prompt =
        'Register once per student ID, ignore duplicate submissions, and send one confirmation per student.';
      const faultyLiveOutput = {
        workflowName: 'Registration Flow',
        deduplicationStrategy: 'by_email' as const,
        lockSubmitButtonWhilePending: false,
        validateEmailRequired: true,
        sendConfirmationOnNewOnly: true,
        duplicateResponseMessage: 'Already registered.',
        understoodSummary: 'Deduplicates by email and sends one confirmation.',
        assumptions: [],
        specifiedByPlayer: ['Duplicate handling: check existing registrations by email'],
      };
      const normalized = normalizeWorkflowConfigForPrompt(prompt, faultyLiveOutput);
      assert.equal(normalized.deduplicationStrategy, 'by_student_id');
      assert.equal(
        normalized.specifiedByPlayer.some((s) => /by email/i.test(s)),
        false
      );
      assert.equal(
        normalized.specifiedByPlayer.some((s) => /student\s*id/i.test(s)),
        true
      );
      assert.equal(runWorkflowSimulation(normalized).allPassed, true);
    }
  );

  check(
    'Graduation: explicit email rule is honored as written and exposes shared-email & changed-email failures',
    () => {
      const cfg = buildDemoWorkflowConfig(
        'Check existing registrations by email, require a valid email, and send one confirmation per email.'
      );
      assert.equal(cfg.deduplicationStrategy, 'by_email');
      const sim = runWorkflowSimulation(cfg);
      assert.equal(sim.allPassed, false);
      const sharedTest = sim.tests.find((t) => t.id === 'shared-email-allowed');
      const changedTest = sim.tests.find((t) => t.id === 'changed-email-blocked');
      assert.equal(sharedTest?.passed, false);
      assert.equal(changedTest?.passed, false);
    }
  );

  check(
    'Graduation: ambiguous duplicate prompt without naming an identifier never credits email',
    () => {
      const cfg = buildDemoWorkflowConfig('Ignore duplicate submissions and send one confirmation.');
      assert.equal(cfg.deduplicationStrategy, 'none');
      assert.equal(
        cfg.specifiedByPlayer.some((s) => /email/i.test(s)),
        false
      );
      assert.equal(
        cfg.assumptions.some((a) => /identifier|student id/i.test(a)),
        true
      );
    }
  );

  // ==================== 2. ACCOUNT ISOLATION & DRAFT SYNC ====================

  check(
    'Account Isolation: guest -> Account A -> sign out -> Account B on one device keeps scopes strictly isolated and preserves guest save',
    () => {
      const device1Storage = new MemoryStorage();
      const cloudDb = new Map<string, string>();

      const guestScope: StorageScope = { kind: 'guest' };
      const scopeA: StorageScope = { kind: 'user', uid: 'uid-account-a' };
      const scopeB: StorageScope = { kind: 'user', uid: 'uid-account-b' };

      // Step 1: Guest writes a draft and completes Builder Lab
      const guestState = getDefaultPlayerState();
      guestState.drafts.builder = 'Guest original builder draft';
      guestState.completedMissions = ['builder'];
      savePlayerState(guestState, guestScope, device1Storage);

      // Step 2: Sign in as Account A (brand-new account adopts guest progress, guest save stays untouched)
      const localAInit = loadPlayerState(scopeA, device1Storage);
      const adoptedA = adoptGuestProgressIntoAccount(
        localAInit,
        loadPlayerState(guestScope, device1Storage),
        cloudDb.has('uid-account-a')
      );
      const stateA = mergeCloudProgressIntoLocal(adoptedA, cloudDb.get('uid-account-a'));
      // Account A edits private drafts & completes Data Detective
      stateA.drafts.data = 'Account A secret net revenue draft';
      stateA.drafts.research = 'Account A research draft';
      stateA.completedMissions = ['builder', 'data'];
      savePlayerState(stateA, scopeA, device1Storage);
      cloudDb.set('uid-account-a', serializeCloudProgress(stateA));

      // Step 3: Account A signs out -> Guest state MUST still have guest's original data (NOT Account A's data!)
      const guestAfterSignOut = loadPlayerState(guestScope, device1Storage);
      assert.equal(guestAfterSignOut.drafts.builder, 'Guest original builder draft');
      assert.equal(guestAfterSignOut.drafts.data, '');
      assert.deepEqual(guestAfterSignOut.completedMissions, ['builder']);

      // Step 4: Account B signs in on the SAME device (Account B has its own cloud record)
      cloudDb.set(
        'uid-account-b',
        JSON.stringify({
          completedMissions: ['creative'],
          skills: [],
          drafts: {
            builder: '',
            creative: 'Account B poster draft',
            fighter: '',
            data: '',
            research: '',
            graduation: '',
          },
        })
      );
      const localBInit = loadPlayerState(scopeB, device1Storage);
      const adoptedB = adoptGuestProgressIntoAccount(
        localBInit,
        loadPlayerState(guestScope, device1Storage),
        cloudDb.has('uid-account-b')
      );
      const stateB = mergeCloudProgressIntoLocal(adoptedB, cloudDb.get('uid-account-b'));
      savePlayerState(stateB, scopeB, device1Storage);

      assert.equal(stateB.drafts.data, '', 'Account B MUST NOT see Account A data draft');
      assert.equal(stateB.drafts.research, '', 'Account B MUST NOT see Account A research draft');
      assert.equal(stateB.drafts.builder, '', 'Account B with cloud record MUST NOT adopt guest draft');
      assert.equal(stateB.drafts.creative, 'Account B poster draft');
      assert.deepEqual(stateB.completedMissions, ['creative']);

      // Verify distinct localStorage keys exist
      assert.notEqual(getStorageKey(guestScope), getStorageKey(scopeA));
      assert.notEqual(getStorageKey(scopeA), getStorageKey(scopeB));

      // Step 5: Account A signs in on Device 2 (empty localStorage) -> restores drafts + completedMissions!
      const device2Storage = new MemoryStorage();
      const device2LocalA = loadPlayerState(scopeA, device2Storage);
      assert.equal(device2LocalA.drafts.data, '');
      const device2RestoredA = mergeCloudProgressIntoLocal(
        device2LocalA,
        cloudDb.get('uid-account-a')
      );
      assert.equal(device2RestoredA.drafts.data, 'Account A secret net revenue draft');
      assert.equal(device2RestoredA.drafts.research, 'Account A research draft');
      assert.deepEqual(device2RestoredA.completedMissions, ['builder', 'data']);
    }
  );

  check(
    'Account Sync Safety: failed or stale cloud read blocks cloud writes and keeps local work recoverable',
    () => {
      const storage = new MemoryStorage();
      const scopeA: StorageScope = { kind: 'user', uid: 'uid-a' };

      // Account A has local draft work while offline / cloud read fails
      const localWork = getDefaultPlayerState();
      localWork.drafts.data = 'Offline unsaved work for Account A';
      savePlayerState(localWork, scopeA, storage);

      const failedStatus: CloudSyncStatus = 'failed';
      assert.equal(
        canWriteCloudProgress({
          activeUid: 'uid-a',
          hydratedUid: null,
          cloudSyncStatus: failedStatus,
        }),
        false,
        'Failed cloud read must block PUT overwrite'
      );

      assert.equal(
        canWriteCloudProgress({
          activeUid: 'uid-b',
          hydratedUid: 'uid-a',
          cloudSyncStatus: 'ready',
        }),
        false,
        'Stale hydratedUid from another account must block PUT overwrite'
      );

      assert.equal(
        canWriteCloudProgress({
          activeUid: 'uid-a',
          hydratedUid: 'uid-a',
          cloudSyncStatus: 'ready',
        }),
        true
      );

      // Local work remains completely recoverable
      const reloaded = loadPlayerState(scopeA, storage);
      assert.equal(reloaded.drafts.data, 'Offline unsaved work for Account A');
    }
  );

  // ==================== 3. DATA DETECTIVE SPOILER-FREE & FIRST-ATTEMPT RULE ====================

  check(
    'Data Detective: brief, limits, successCriteria, hints, and demo guide do not spoil Robotics/₹10,000/Food/Gaming before calculation',
    () => {
      const dataMission = MISSIONS.find((m) => m.id === 'data');
      assert.ok(dataMission);
      const preAttemptText = [
        dataMission.brief,
        ...dataMission.limits,
        ...dataMission.successCriteria,
        dataMission.hints.observation,
        dataMission.hints.guidingQuestion,
        ...dataMission.demoSupportedInstructions,
      ].join('\n');

      assert.doesNotMatch(preAttemptText, /Robotics/i, 'Should not spoil Robotics before calculation');
      assert.doesNotMatch(preAttemptText, /₹10,000|10,000/, 'Should not spoil ₹10,000 before calculation');
      assert.doesNotMatch(preAttemptText, /₹12,000|12,000/, 'Should not spoil ₹12,000 before calculation');
      assert.doesNotMatch(preAttemptText, /100 units/i, 'Should not spoil Food 100 units before calculation');
      assert.doesNotMatch(preAttemptText, /Gaming refunds drop from 20 to 5/i, 'Should not spoil changed-data details in brief');
    }
  );

  check(
    'Data Detective: a correct first attempt answers the organizer question immediately',
    () => {
      const plan = buildDemoDataPlan(
        'Calculate net revenue after full refunds for each stall, combine all items per stall, and rank highest first.'
      );
      const exec = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
      assert.ok(exec);
      assert.equal(exec.answersOrganizerQuestion, true);
      assert.equal(exec.winner.label, 'Robotics');
      assert.equal(exec.winner.metricValue, 10000);
    }
  );

  // ==================== 4. ALL REGISTRY MISSION ARTWORK EXISTS FOR PROD BUILD ====================

  check('Assets: every mission imageUrl in registry.ts exists under public/ and is optimized (< 250KB)', () => {
    for (const mission of MISSIONS) {
      assert.ok(
        mission.imageUrl.startsWith('/images/worlds/'),
        `${mission.id} imageUrl should be served from public /images/worlds/: ${mission.imageUrl}`
      );
      const diskPath = path.resolve(process.cwd(), 'public', mission.imageUrl.replace(/^\//, ''));
      assert.equal(fs.existsSync(diskPath), true, `Missing artwork file: ${diskPath}`);
      const stat = fs.statSync(diskPath);
      assert.ok(stat.size > 5_000, `Artwork file unexpectedly tiny: ${diskPath}`);
      assert.ok(stat.size < 250_000, `Artwork file not optimized (<250KB): ${diskPath} (${stat.size} bytes)`);
    }
  });

  console.log(`\nAll ${passed} reliability & learning-quality engine checks passed.`);
}

runAllReliabilityChecks();
