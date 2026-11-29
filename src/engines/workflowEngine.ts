import {
  DeduplicationStrategy,
  WorkflowConfig,
  WorkflowSimulationStep,
  WorkflowTestResult,
} from '../types/game';

interface IncomingSubmission {
  id: string;
  timeLabel: string;
  studentName: string;
  email: string;
  submissionId: string;
  actionLabel: string;
  isRapidDoubleClick: boolean;
}

const SUBMISSION_STREAM: IncomingSubmission[] = [
  {
    id: 'evt-1',
    timeLabel: '00:00.0s',
    studentName: 'Maya Patel',
    email: 'maya@college.edu',
    submissionId: 'sub-maya-01',
    actionLabel: 'Clicks Submit (1st press)',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-2',
    timeLabel: '00:00.4s',
    studentName: 'Maya Patel',
    email: 'maya@college.edu',
    submissionId: 'sub-maya-01',
    actionLabel: 'Clicks Submit again (rapid double-click)',
    isRapidDoubleClick: true,
  },
  {
    id: 'evt-3',
    timeLabel: '00:02.1s',
    studentName: 'Dev Lin',
    email: 'dev@college.edu',
    submissionId: 'sub-dev-02',
    actionLabel: 'Clicks Submit (new student)',
    isRapidDoubleClick: false,
  },
  {
    id: 'evt-4',
    timeLabel: '00:03.5s',
    studentName: 'Sara Kim',
    email: '',
    submissionId: 'sub-sara-03',
    actionLabel: 'Clicks Submit with blank email',
    isRapidDoubleClick: false,
  },
];

export function runWorkflowSimulation(config: WorkflowConfig): {
  steps: WorkflowSimulationStep[];
  tests: WorkflowTestResult[];
  allPassed: boolean;
} {
  const seenEmails = new Set<string>();
  const seenSubmissionIds = new Set<string>();
  const confirmationsByEmail: Record<string, number> = {};
  let totalConfirmations = 0;
  let blankEmailConfirmations = 0;

  const steps: WorkflowSimulationStep[] = [];

  for (const evt of SUBMISSION_STREAM) {
    const emailNorm = evt.email.trim().toLowerCase();

    // 1. Validate email
    if (config.validateEmailRequired && (!emailNorm || !emailNorm.includes('@'))) {
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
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
    const isDuplicateByEmail =
      config.deduplicationStrategy === 'by_email' &&
      emailNorm.length > 0 &&
      seenEmails.has(emailNorm);
    const isDuplicateBySubId =
      config.deduplicationStrategy === 'by_submission_id' &&
      seenSubmissionIds.has(evt.submissionId);

    const isDuplicateDetected =
      blockedByLock || isDuplicateByEmail || isDuplicateBySubId;

    if (isDuplicateDetected && config.sendConfirmationOnNewOnly) {
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
        studentName: evt.studentName,
        email: evt.email || '(empty)',
        actionLabel: evt.actionLabel,
        status: 'duplicate_blocked',
        confirmationsTotalAfter: totalConfirmations,
        detail: `Duplicate prevented (${blockedByLock ? 'Submit locked' : config.deduplicationStrategy.replace(/_/g, ' ')}). Returned: "${config.duplicateResponseMessage}".`,
      });
      continue;
    }

    // Otherwise, confirmation is sent
    if (emailNorm) seenEmails.add(emailNorm);
    seenSubmissionIds.add(evt.submissionId);
    totalConfirmations += 1;

    if (!emailNorm) {
      blankEmailConfirmations += 1;
      steps.push({
        id: evt.id,
        timeLabel: evt.timeLabel,
        studentName: evt.studentName,
        email: '(empty)',
        actionLabel: evt.actionLabel,
        status: 'duplicate_sent_bug',
        confirmationsTotalAfter: totalConfirmations,
        detail: 'Sent a confirmation even though the email field was blank!',
      });
      continue;
    }

    confirmationsByEmail[emailNorm] = (confirmationsByEmail[emailNorm] ?? 0) + 1;
    const isDuplicateBug = confirmationsByEmail[emailNorm] > 1;

    steps.push({
      id: evt.id,
      timeLabel: evt.timeLabel,
      studentName: evt.studentName,
      email: evt.email,
      actionLabel: evt.actionLabel,
      status: isDuplicateBug ? 'duplicate_sent_bug' : 'confirmed',
      confirmationsTotalAfter: totalConfirmations,
      detail: isDuplicateBug
        ? `Duplicate confirmation #${confirmationsByEmail[emailNorm]} sent to ${evt.email}!`
        : `Confirmation email sent to ${evt.email}.`,
    });
  }

  const mayaCount = confirmationsByEmail['maya@college.edu'] ?? 0;
  const devCount = confirmationsByEmail['dev@college.edu'] ?? 0;

  const tests: WorkflowTestResult[] = [
    {
      id: 'maya-single',
      name: 'Double-clicking Submit sends only 1 confirmation to Maya',
      passed: mayaCount === 1,
      expected: 'Confirmations sent to maya@college.edu: 1',
      actual: `Confirmations sent to maya@college.edu: ${mayaCount}`,
    },
    {
      id: 'dev-confirmed',
      name: 'A second unique student still receives 1 confirmation',
      passed: devCount === 1,
      expected: 'Confirmations sent to dev@college.edu: 1',
      actual: `Confirmations sent to dev@college.edu: ${devCount}`,
    },
    {
      id: 'blank-rejected',
      name: 'Blank email submission is rejected with 0 confirmations',
      passed: blankEmailConfirmations === 0,
      expected: 'Confirmations for blank email: 0',
      actual: `Confirmations for blank email: ${blankEmailConfirmations}`,
    },
    {
      id: 'total-two',
      name: 'Total confirmations sent across all 4 events equals 2',
      passed: totalConfirmations === 2,
      expected: 'Total confirmations sent: 2',
      actual: `Total confirmations sent: ${totalConfirmations}`,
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

  let deduplicationStrategy: DeduplicationStrategy = 'none';
  if (/every time|always send|send.+each click/.test(lower) && !/ignore|prevent|dedup|only once|one confirmation/.test(lower)) {
    deduplicationStrategy = 'none';
    specifiedByPlayer.push('Duplicate handling: send on every Submit click');
  } else if (/submission id|request id|idempotency key/.test(lower)) {
    deduplicationStrategy = 'by_submission_id';
    specifiedByPlayer.push('Duplicate handling: deduplicate by submission ID');
  } else if (/email|already registered|duplicate|only once|one confirmation|ignore repeat|prevent double|block repeat/.test(lower)) {
    deduplicationStrategy = 'by_email';
    specifiedByPlayer.push('Duplicate handling: check existing registrations by email');
  } else {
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
    : 'You are already registered — no duplicate email sent.';

  const understoodSummary = [
    deduplicationStrategy === 'none' && !lockSubmitButtonWhilePending
      ? 'Processes every Submit click without duplicate filtering'
      : `Blocks repeat confirmations (${deduplicationStrategy !== 'none' ? `dedup ${deduplicationStrategy.replace(/_/g, ' ')}` : 'submit lock'})`,
    validateEmailRequired
      ? 'validates that an email is provided'
      : 'does not validate email presence',
    sendConfirmationOnNewOnly
      ? 'sends confirmation only for brand-new registrations'
      : 'sends a confirmation email on every submission',
  ].join(', ') + '.';

  return {
    workflowName: 'Tech Fest Registration Flow',
    deduplicationStrategy,
    lockSubmitButtonWhilePending,
    validateEmailRequired,
    sendConfirmationOnNewOnly,
    duplicateResponseMessage,
    understoodSummary,
    assumptions,
    specifiedByPlayer,
  };
}
