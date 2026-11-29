import {
  DeduplicationStrategy,
  WorkflowConfig,
  WorkflowSimulationStep,
  WorkflowTestResult,
} from '../types/game';

export interface IncomingSubmission {
  id: string;
  timeLabel: string;
  studentId: string;
  studentName: string;
  email: string;
  submissionId: string;
  actionLabel: string;
  isRapidDoubleClick: boolean;
}

export const SUBMISSION_STREAM: IncomingSubmission[] = [
  {
    id: 'evt-1',
    timeLabel: '00:00.0s',
    studentId: 'STU-101',
    studentName: 'Maya Patel',
    email: 'maya@college.edu',
    submissionId: 'sub-maya-01',
    actionLabel: 'Clicks Submit (1st press)',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-2',
    timeLabel: '00:00.4s',
    studentId: 'STU-101',
    studentName: 'Maya Patel',
    email: 'maya@college.edu',
    submissionId: 'sub-maya-01',
    actionLabel: 'Clicks Submit again (rapid double-click)',
    isRapidDoubleClick: true,
  },
  {
    id: 'evt-3',
    timeLabel: '00:02.1s',
    studentId: 'STU-102',
    studentName: 'Dev Lin',
    email: 'dev@college.edu',
    submissionId: 'sub-dev-02',
    actionLabel: 'Clicks Submit (new student)',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-4',
    timeLabel: '00:03.5s',
    studentId: 'STU-103',
    studentName: 'Sara Kim',
    email: '',
    submissionId: 'sub-sara-03',
    actionLabel: 'Clicks Submit with blank email',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-5',
    timeLabel: '00:05.0s',
    studentId: 'STU-104',
    studentName: 'Noah Patel',
    email: 'maya@college.edu',
    submissionId: 'sub-noah-04',
    actionLabel: 'Different student sharing family/lab email',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-6',
    timeLabel: '00:06.8s',
    studentId: 'STU-101',
    studentName: 'Maya Patel',
    email: 'maya.alt@college.edu',
    submissionId: 'sub-maya-05',
    actionLabel: 'Same student re-submitting with changed email',
    isRapidDoubleClick: false,
  },
];

export type ExplicitIdentityIntent =
  | 'explicit_none'
  | 'by_student_id'
  | 'by_submission_id'
  | 'by_email'
  | 'ambiguous_duplicate_intent'
  | 'none_mentioned';

/**
 * Shared deterministic parser for identity / deduplication rules.
 * Used identically by both Demo Mode (`buildDemoWorkflowConfig`) and Live AI
 * (`server.ts` `/api/graduation/generate`) so neither path ever silently swaps
 * a player's requested `student ID` rule for an inferred email rule.
 */
export function detectExplicitWorkflowIdentityRule(prompt: string): ExplicitIdentityIntent {
  const lower = prompt.toLowerCase();

  const asksToBlockDuplicates =
    /ignore|prevent|dedup|only once|one confirmation|once per|block repeat|already registered|no duplicate|duplicate/.test(
      lower
    );

  if (
    /every time|always send|send.+each click|each press/.test(lower) &&
    !asksToBlockDuplicates
  ) {
    return 'explicit_none';
  }

  // Explicit student-ID rule MUST take precedence over any incidental mention of "email"
  // (e.g., "require a valid email, register once per student ID, send one confirmation email").
  if (/\bstudent[\s_-]*id\b|\bcampus[\s_-]*id\b|\broll[\s_-]*(?:number|no|id)\b/.test(lower)) {
    return 'by_student_id';
  }

  if (/\bsubmission[\s_-]*id\b|\brequest[\s_-]*id\b|\bidempotency(?:\s+key)?\b/.test(lower)) {
    return 'by_submission_id';
  }

  if (
    /(?:by|per|same|duplicate|existing|unique|match(?:ing)?(?:\s+on)?|check(?:ing)?(?:\s+existing(?:\s+registrations)?)?(?:\s+by)?)\s+(?:an?\s+)?email(?:\s+address)?\b/.test(
      lower
    ) ||
    /\bemail(?:\s+address)?\s+(?:is\s+)?(?:already\s+registered|duplicate|unique|only\s+once)\b/.test(
      lower
    ) ||
    /\bonce\s+per\s+email\b/.test(lower)
  ) {
    return 'by_email';
  }

  if (asksToBlockDuplicates) {
    return 'ambiguous_duplicate_intent';
  }

  return 'none_mentioned';
}

function formatStrategyLabel(strategy: DeduplicationStrategy): string {
  switch (strategy) {
    case 'by_student_id':
      return 'by student ID';
    case 'by_email':
      return 'by email';
    case 'by_submission_id':
      return 'by submission ID';
    default:
      return 'none';
  }
}

/**
 * Enforces identical identity-rule attribution and strategy invariants across
 * both Live AI and Demo Mode responses.
 */
export function normalizeWorkflowConfigForPrompt(
  prompt: string,
  config: WorkflowConfig
): WorkflowConfig {
  const intent = detectExplicitWorkflowIdentityRule(prompt);
  let strategy: DeduplicationStrategy = config.deduplicationStrategy;
  let sendConfirmationOnNewOnly = config.sendConfirmationOnNewOnly;
  let specified = [...config.specifiedByPlayer];
  let assumptions = [...config.assumptions];

  const stripEmailDedupCredit = (items: string[]) =>
    items.filter(
      (item) =>
        !(
          /email/i.test(item) &&
          /dedup|duplicate|existing|identity|once|already/i.test(item)
        )
    );

  if (intent === 'by_student_id') {
    strategy = 'by_student_id';
    sendConfirmationOnNewOnly = true;
    specified = stripEmailDedupCredit(specified);
    if (!specified.some((s) => /student\s*id/i.test(s))) {
      specified.unshift('Duplicate handling: register once per student ID');
    }
    assumptions = assumptions.filter((a) => !/by email|no duplicate/i.test(a));
  } else if (intent === 'by_submission_id') {
    strategy = 'by_submission_id';
    sendConfirmationOnNewOnly = true;
    specified = stripEmailDedupCredit(specified);
    if (!specified.some((s) => /submission\s*id|request\s*id|idempotency/i.test(s))) {
      specified.unshift('Duplicate handling: deduplicate by submission ID');
    }
  } else if (intent === 'by_email') {
    strategy = 'by_email';
    sendConfirmationOnNewOnly = true;
    if (!specified.some((s) => /email/i.test(s) && /dedup|duplicate|existing|once/i.test(s))) {
      specified.unshift('Duplicate handling: check existing registrations by email');
    }
  } else if (intent === 'explicit_none') {
    strategy = 'none';
    sendConfirmationOnNewOnly = false;
    specified = stripEmailDedupCredit(specified);
  } else if (intent === 'ambiguous_duplicate_intent') {
    // Player asked to block duplicates without specifying WHICH identifier (student ID, email, or submission ID).
    // Never silently assume email and credit it to the player.
    strategy = 'none';
    sendConfirmationOnNewOnly = config.lockSubmitButtonWhilePending;
    specified = stripEmailDedupCredit(specified);
    const note =
      'Duplicate prevention was requested without naming an identifier (student ID, email, or submission ID), so no automatic identity key was inferred.';
    if (!assumptions.some((a) => /identifier|student id/i.test(a))) {
      assumptions.unshift(note);
    }
  } else {
    strategy = 'none';
    sendConfirmationOnNewOnly = config.lockSubmitButtonWhilePending;
    specified = stripEmailDedupCredit(specified);
  }

  const understoodSummary =
    strategy === 'by_student_id' && /by email/i.test(config.understoodSummary)
      ? `Checks existing registrations by student ID so each student receives only one confirmation, ${
          config.validateEmailRequired
            ? 'requires a valid email address'
            : 'skips email validation'
        }${config.lockSubmitButtonWhilePending ? ', and locks Submit while pending' : ''}.`
      : intent === 'ambiguous_duplicate_intent' && /by email/i.test(config.understoodSummary)
        ? `Duplicate handling was requested without naming an identity key (such as student ID), so no deduplication gate was applied${
            config.lockSubmitButtonWhilePending ? ' beyond locking Submit during double-clicks' : ''
          }.`
        : config.understoodSummary;

  return {
    ...config,
    deduplicationStrategy: strategy,
    sendConfirmationOnNewOnly,
    understoodSummary,
    specifiedByPlayer: specified.slice(0, 8),
    assumptions: assumptions.slice(0, 8),
  };
}

export function runWorkflowSimulation(config: WorkflowConfig): {
  steps: WorkflowSimulationStep[];
  tests: WorkflowTestResult[];
  allPassed: boolean;
} {
  const seenStudentIds = new Set<string>();
  const seenEmails = new Set<string>();
  const seenSubmissionIds = new Set<string>();
  const confirmationsByStudentId: Record<string, number> = {};
  let totalConfirmations = 0;
  let blankEmailConfirmations = 0;

  const steps: WorkflowSimulationStep[] = [];

  for (const evt of SUBMISSION_STREAM) {
    const emailNorm = evt.email.trim().toLowerCase();
    const studentIdNorm = evt.studentId.trim().toUpperCase();

    // 1. Validate email
    if (config.validateEmailRequired && (!emailNorm || !emailNorm.includes('@'))) {
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
        studentId: evt.studentId,
        studentName: evt.studentName,
        email: evt.email || '(empty)',
        actionLabel: evt.actionLabel,
        status: 'validation_rejected',
        confirmationsTotalAfter: totalConfirmations,
        detail: 'Rejected before registration: missing valid email address.',
      });
      continue;
    }

    // 2. Duplicate check / button lock
    const blockedByLock =
      evt.isRapidDoubleClick && config.lockSubmitButtonWhilePending;
    const isDuplicateByStudentId =
      config.deduplicationStrategy === 'by_student_id' &&
      seenStudentIds.has(studentIdNorm);
    const isDuplicateByEmail =
      config.deduplicationStrategy === 'by_email' &&
      emailNorm.length > 0 &&
      seenEmails.has(emailNorm);
    const isDuplicateBySubId =
      config.deduplicationStrategy === 'by_submission_id' &&
      seenSubmissionIds.has(evt.submissionId);

    const isDuplicateDetected =
      blockedByLock || isDuplicateByStudentId || isDuplicateByEmail || isDuplicateBySubId;

    if (isDuplicateDetected && config.sendConfirmationOnNewOnly) {
      const reason = blockedByLock
        ? 'Submit locked'
        : formatStrategyLabel(config.deduplicationStrategy);
      const isWronglyBlockedSharedEmail =
        isDuplicateByEmail && !seenStudentIds.has(studentIdNorm);
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
        studentId: evt.studentId,
        studentName: evt.studentName,
        email: evt.email || '(empty)',
        actionLabel: evt.actionLabel,
        status: 'duplicate_blocked',
        confirmationsTotalAfter: totalConfirmations,
        detail: isWronglyBlockedSharedEmail
          ? `Blocked by email match (${evt.email} already registered to another student), even though ${evt.studentId} is a different student. Returned: "${config.duplicateResponseMessage}".`
          : `Duplicate prevented (${reason}). Returned: "${config.duplicateResponseMessage}".`,
      });
      continue;
    }

    // Otherwise, confirmation is sent
    seenStudentIds.add(studentIdNorm);
    if (emailNorm) seenEmails.add(emailNorm);
    seenSubmissionIds.add(evt.submissionId);
    totalConfirmations += 1;

    if (!emailNorm) {
      blankEmailConfirmations += 1;
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
        studentId: evt.studentId,
        studentName: evt.studentName,
        email: '(empty)',
        actionLabel: evt.actionLabel,
        status: 'duplicate_sent_bug',
        confirmationsTotalAfter: totalConfirmations,
        detail: 'Sent a confirmation even though the email field was blank!',
      });
      continue;
    }

    confirmationsByStudentId[studentIdNorm] =
      (confirmationsByStudentId[studentIdNorm] ?? 0) + 1;
    const isDuplicateBug = confirmationsByStudentId[studentIdNorm] > 1;

    steps.push({
      id: evt.id,
      timeLabel: evt.timeLabel,
      studentId: evt.studentId,
      studentName: evt.studentName,
      email: evt.email,
      actionLabel: evt.actionLabel,
      status: isDuplicateBug ? 'duplicate_sent_bug' : 'confirmed',
      confirmationsTotalAfter: totalConfirmations,
      detail: isDuplicateBug
        ? `Duplicate confirmation #${confirmationsByStudentId[studentIdNorm]} sent for student ${evt.studentId} (${evt.email})!`
        : `Confirmation email sent to ${evt.email} for student ${evt.studentId}.`,
    });
  }

  const mayaCount = confirmationsByStudentId['STU-101'] ?? 0;
  const devCount = confirmationsByStudentId['STU-102'] ?? 0;
  const noahCount = confirmationsByStudentId['STU-104'] ?? 0;
  const mayaDoubleClickBlocked =
    steps.find((s) => s.id === 'evt-2')?.status === 'duplicate_blocked';
  const mayaChangedEmailBlocked =
    steps.find((s) => s.id === 'evt-6')?.status === 'duplicate_blocked';

  const tests: WorkflowTestResult[] = [
    {
      id: 'maya-double-click',
      name: 'Rapid double-click by Maya (STU-101) is ignored',
      passed: mayaDoubleClickBlocked,
      expected: 'evt-2 blocked as duplicate',
      actual: mayaDoubleClickBlocked
        ? 'evt-2 blocked as duplicate'
        : 'evt-2 sent a duplicate confirmation',
    },
    {
      id: 'dev-confirmed',
      name: 'Second unique student Dev (STU-102) receives 1 confirmation',
      passed: devCount === 1,
      expected: '1 confirmation for STU-102',
      actual: `${devCount} confirmation${devCount === 1 ? '' : 's'} for STU-102`,
    },
    {
      id: 'blank-rejected',
      name: 'Blank email submission by Sara (STU-103) is rejected',
      passed: blankEmailConfirmations === 0,
      expected: '0 confirmations for blank email',
      actual: `${blankEmailConfirmations} confirmation${blankEmailConfirmations === 1 ? '' : 's'} for blank email`,
    },
    {
      id: 'shared-email-allowed',
      name: 'Second student Noah (STU-104) sharing maya@college.edu still gets registered',
      passed: noahCount === 1,
      expected: '1 confirmation for STU-104 (distinct student ID)',
      actual: `${noahCount} confirmation${noahCount === 1 ? '' : 's'} for STU-104`,
    },
    {
      id: 'changed-email-blocked',
      name: 'Same student Maya (STU-101) changing email to maya.alt@college.edu is blocked',
      passed: mayaChangedEmailBlocked && mayaCount === 1,
      expected: '1 total confirmation for STU-101 (evt-6 blocked)',
      actual: `${mayaCount} total confirmation${mayaCount === 1 ? '' : 's'} for STU-101 (${
        mayaChangedEmailBlocked ? 'evt-6 blocked' : 'evt-6 sent a 2nd confirmation'
      })`,
    },
    {
      id: 'total-three',
      name: 'Total confirmations across all 6 events equals 3 (one per valid student ID)',
      passed: totalConfirmations === 3,
      expected: '3 total confirmations',
      actual: `${totalConfirmations} total confirmation${totalConfirmations === 1 ? '' : 's'}`,
    },
  ];

  return {
    steps,
    tests,
    allPassed: tests.every((t) => t.passed),
  };
}

export function buildDemoWorkflowConfig(prompt: string): WorkflowConfig {
  const lower = prompt.toLowerCase();
  const assumptions: string[] = [];
  const specifiedByPlayer: string[] = [];

  const identityIntent = detectExplicitWorkflowIdentityRule(prompt);
  let deduplicationStrategy: DeduplicationStrategy = 'none';

  if (identityIntent === 'explicit_none') {
    deduplicationStrategy = 'none';
    specifiedByPlayer.push('Duplicate handling: send on every Submit click');
  } else if (identityIntent === 'by_student_id') {
    deduplicationStrategy = 'by_student_id';
    specifiedByPlayer.push('Duplicate handling: register once per student ID');
  } else if (identityIntent === 'by_submission_id') {
    deduplicationStrategy = 'by_submission_id';
    specifiedByPlayer.push('Duplicate handling: deduplicate by submission ID');
  } else if (identityIntent === 'by_email') {
    deduplicationStrategy = 'by_email';
    specifiedByPlayer.push('Duplicate handling: check existing registrations by email');
  } else if (identityIntent === 'ambiguous_duplicate_intent') {
    deduplicationStrategy = 'none';
    assumptions.push(
      'Duplicate prevention was requested without naming an identifier (student ID, email, or submission ID), so no automatic identity key was inferred.'
    );
  } else {
    deduplicationStrategy = 'none';
    assumptions.push(
      'No duplicate-checking rule was mentioned, so the workflow processes every Submit click independently.'
    );
  }

  let lockSubmitButtonWhilePending = false;
  if (/lock (?:the )?submit|disable (?:the )?(?:submit )?button|prevent double[- ]?click/.test(lower)) {
    lockSubmitButtonWhilePending = true;
    specifiedByPlayer.push('Submit button: disabled while request is processing');
  } else {
    assumptions.push('Submit button locking was not requested.');
  }

  let validateEmailRequired = true;
  if (/skip email validation|allow blank email|no validation/.test(lower)) {
    validateEmailRequired = false;
    specifiedByPlayer.push('Validation: blank emails allowed');
  } else if (/require.+email|valid email|check email|reject.+blank|missing email/.test(lower)) {
    validateEmailRequired = true;
    specifiedByPlayer.push('Validation: require a valid email address');
  } else {
    assumptions.push('Email validation defaulted to requiring a valid email address.');
  }

  const sendConfirmationOnNewOnly =
    deduplicationStrategy !== 'none' || lockSubmitButtonWhilePending;

  const msgMatch = prompt.match(/["“]([^"”]{4,60})["”]/);
  const duplicateResponseMessage = msgMatch
    ? msgMatch[1]
    : 'You are already registered — no duplicate confirmation sent.';

  const understoodSummary =
    [
      deduplicationStrategy === 'none' && !lockSubmitButtonWhilePending
        ? identityIntent === 'ambiguous_duplicate_intent'
          ? 'Duplicate prevention was mentioned without specifying which identifier (student ID, email, or submission ID) defines a unique student'
          : 'Processes every Submit click without duplicate filtering'
        : `Blocks repeat confirmations (${
            deduplicationStrategy !== 'none'
              ? `dedup ${formatStrategyLabel(deduplicationStrategy)}`
              : 'submit lock only'
          })`,
      validateEmailRequired
        ? 'validates that an email is provided'
        : 'does not validate email presence',
      sendConfirmationOnNewOnly
        ? 'sends confirmation only for brand-new registrations'
        : 'sends a confirmation email on every submission',
    ].join(', ') + '.';

  return normalizeWorkflowConfigForPrompt(prompt, {
    workflowName: 'Tech Fest Registration Flow',
    deduplicationStrategy,
    lockSubmitButtonWhilePending,
    validateEmailRequired,
    sendConfirmationOnNewOnly,
    duplicateResponseMessage,
    understoodSummary,
    assumptions,
    specifiedByPlayer,
  });
}
